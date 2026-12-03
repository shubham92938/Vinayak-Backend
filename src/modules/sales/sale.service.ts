import { moveStock } from '../inventory/inventory.service.js';
import mongoose from 'mongoose';
import { AppError } from '../../common/http/errors.js';
import { withTransaction, runInTransaction } from '../../config/database.js';
import type { ClientSession } from 'mongoose';
import { getFinancialYear } from '../../common/utils/financial-year.js';
import { generateDocumentNumber } from '../../common/services/numbering.js';
import { computeLineTotalPaise, computeDocumentTotalsPaise, toPaise } from '../../common/money/index.js';
import { productRepository } from '../products/product.repository.js';
import { stockMovementRepository } from '../inventory/inventory.repository.js';
import { customerRepository } from '../customers/customer.repository.js';
import { accountRepository } from '../accounts/account.repository.js';
import { transactionRepository } from '../transactions/transaction.repository.js';
import { saleRepository } from './sale.repository.js';
import { SALE_SER_OPT } from './sale.repository.js';
import { serialize } from '../../common/utils/serialize.js';
import { AuthUser } from '../../common/permissions/index.js';

export interface CreateSaleInput {
  firmId: string;
  user: AuthUser;
  customerId: string;
  type?: 'Invoice' | 'Challan';
  items: {
    productId: string;
    quantity: number;
    price?: number;
    taxPct?: number;
    discount?: number;
  }[];
  discount?: number;
  advance?: number;
  advanceAccountId?: string;
  paymentMode?: string;
  buyerType?: string;
  saleType?: string;
  notes?: string;
  saleDate?: string | Date;
  documentNumber?: string;
  skipStock?: boolean;
  farmerType?: 'Small Farmer' | 'Big Farmer';
  subsidyRate?: number;
  subsidyAmount?: number;
}

/**
 * Farmer subsidy (paise). An explicit amount wins; otherwise the rate is applied
 * to the pre-tax subtotal (after discount). Always clamped to [0, grossTotal].
 */
export function computeSubsidyPaise(opts: { subtotal: number; discount: number; grossTotal: number; subsidyRate?: number; subsidyAmount?: number }): { rate: number; amount: number } {
  const rate = Math.min(100, Math.max(0, Number(opts.subsidyRate ?? 0)));
  let amount: number;
  if (opts.subsidyAmount !== undefined && opts.subsidyAmount !== null) amount = toPaise(opts.subsidyAmount);
  else amount = Math.round((Math.max(0, opts.subtotal - opts.discount) * rate) / 100);
  amount = Math.min(opts.grossTotal, Math.max(0, amount));
  return { rate, amount };
}

export async function createSale(input: CreateSaleInput, outerSession?: ClientSession) {
  const { firmId, user } = input;
  // Validate customer ownership.
  const customer = await customerRepository.findById(firmId, input.customerId, outerSession);
  if (!customer) throw AppError.notFound('Customer does not belong to this firm');

  // Build & validate line items, snapshot product data.
  const lineItems: any[] = [];
  const stockUpdates: { productId: string; quantity: number }[] = [];
  const lineResults: any[] = [];

  for (const it of input.items) {
    if (!(Number(it.quantity) > 0)) throw AppError.validation('Item quantity must be greater than zero');
    const product = await productRepository.findById(firmId, it.productId, outerSession);
    if (!product) throw AppError.notFound(`Product ${it.productId} does not belong to this firm`);
    const price = it.price ?? product.sellingPrice / 100;
    const buyingPrice = product.buyingPrice / 100; // cost snapshot always from the product master
    const calc = computeLineTotalPaise({
      price,
      quantity: it.quantity,
      discount: it.discount ?? 0,
      taxPct: it.taxPct ?? 0,
    });
    lineResults.push(calc);
    lineItems.push({
      productId: product.id,
      name: product.name,
      code: product.code,
      quantity: it.quantity,
      price: toPaise(price),
      buyingPrice: toPaise(buyingPrice),
      taxPct: it.taxPct ?? 0,
      lineTotal: calc.lineTotal,
      image: product.image?.storagePath ?? null, // storage reference; signed URLs expire, so never persist them
    });
    stockUpdates.push({ productId: product.id, quantity: it.quantity });
  }

  const totals = computeDocumentTotalsPaise({ items: lineResults, discount: input.discount ?? 0 });
  const grossTotal = totals.total;
  const hasSubsidy = input.subsidyRate !== undefined || input.subsidyAmount !== undefined;
  const subsidy = hasSubsidy
    ? computeSubsidyPaise({ subtotal: totals.subtotal, discount: totals.discount, grossTotal, subsidyRate: input.subsidyRate, subsidyAmount: input.subsidyAmount })
    : { rate: 0, amount: 0 };
  const total = grossTotal - subsidy.amount;
  let advancePaise = toPaise(input.advance ?? 0);
  if (advancePaise > total) advancePaise = total; // clamp
  const paid = advancePaise;
  const due = total - paid;
  const status: any = total === 0 ? 'Paid' : paid >= total ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Pending';

  const isInvoice = (input.type ?? 'Invoice') === 'Invoice';
  const skipStock = input.skipStock === true;
  const fy = getFinancialYear(new Date(input.saleDate ?? new Date()));
  const result = await runInTransaction(outerSession, async (session) => {
    // Numbering inside the transaction: an aborted write rolls the counter back.
    const number = await generateDocumentNumber({ firmId, type: 'sale', prefix: 'INV', financialYear: fy, session });
    const sale = await saleRepository.modelRef.create(
      [
        {
          firmId,
          number,
          documentNumber: input.documentNumber ?? number,
          type: input.type ?? 'Invoice',
          customerId: customer.id,
          customerSnapshot: {
            id: customer.id,
            name: customer.name,
            code: customer.code,
            phone: customer.phone,
            email: customer.email,
            gstin: customer.gstin,
          },
          items: lineItems,
          subtotal: totals.subtotal,
          discount: totals.discount,
          taxTotal: totals.taxTotal,
          grossTotal,
          farmerType: input.farmerType ?? null,
          subsidyRate: subsidy.rate,
          subsidyAmount: subsidy.amount,
          total,
          advance: paid,
          paid,
          due,
          paymentMode: input.paymentMode ?? 'Cash',
          buyerType: input.buyerType ?? 'Customer',
          saleType: input.saleType ?? 'Retail',
          status,
          notes: input.notes ?? '',
          saleDate: new Date(input.saleDate ?? new Date()),
          createdBy: user.id,
          updatedBy: user.id,
        },
      ],
      { session },
    ).then((d) => d[0]);

    // Stock reduction for invoices.
    if (isInvoice && !skipStock) {
      for (const su of stockUpdates) {
        await moveStock(firmId, user.id, {
          productId: su.productId,
          delta: -su.quantity,
          type: 'stock_out',
          referenceType: 'sale',
          referenceId: String(sale._id),
          notes: `Sale ${number}`,
          movementDate: new Date(input.saleDate ?? new Date()),
          respectTracking: true,
        }, session);
      }
    }

    // Customer receivable increases by due.
    await customerRepository.adjustBalance(firmId, customer.id, due, session);

    // Transactions.
    const custBalance = (await customerRepository.findById(firmId, customer.id, session))!.currentBalance;
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: number,
        type: 'sale',
        date: new Date(input.saleDate ?? new Date()),
        amount: total,
        customerId: customer.id,
        referenceType: 'sale',
        referenceId: String(sale._id),
        description: `Sale invoice ${number}`,
        balance: custBalance,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );

    if (advancePaise > 0) {
      if (!input.advanceAccountId) {
        throw AppError.validation('advanceAccountId is required when an advance payment is provided');
      }
      const account = await accountRepository.findById(firmId, input.advanceAccountId, session);
      if (!account) throw AppError.notFound('Advance account does not belong to this firm');
      await accountRepository.adjustBalance(firmId, input.advanceAccountId, advancePaise, session);
      const accBalance = (await accountRepository.findById(firmId, input.advanceAccountId, session))!.currentBalance;
      await transactionRepository.createEntry(
        {
          firmId,
          transactionNumber: number,
          type: 'sale_advance',
          date: new Date(input.saleDate ?? new Date()),
          amount: advancePaise,
          accountId: input.advanceAccountId,
          customerId: customer.id,
          referenceType: 'sale',
          referenceId: String(sale._id),
          description: `Advance for invoice ${number}`,
          balance: accBalance,
          createdBy: user.id,
          updatedBy: user.id,
        },
        session,
      );
    }

    return sale;
  });

  const data = serialize(result, SALE_SER_OPT);
  return data;
}

/** Cancel a sale, reversing stock and financial effects. */
export async function cancelSale(firmId: string, saleId: string, user: AuthUser) {
  return withTransaction(async (session) => {
    const sale = await saleRepository.findById(firmId, saleId, session);
    if (!sale) throw AppError.notFound('Sale not found');
    if (sale.status === 'Cancelled') throw AppError.invalidStatusTransition('Sale is already cancelled');
    if (sale.paid > 0 && sale.type === 'Invoice') {
      throw AppError.validation('Cannot cancel a sale that has received payments; refund first');
    }

    // Reverse stock.
    if (sale.type === 'Invoice') {
      for (const item of sale.items) {
        await moveStock(firmId, user.id, {
          productId: item.productId,
          delta: item.quantity,
          type: 'stock_in',
          referenceType: 'sale_cancel',
          referenceId: String(sale._id),
          notes: `Cancelled sale ${sale.number}`,
          respectTracking: true,
        }, session);
      }
    }

    // Reverse customer receivable (due).
    if (sale.due > 0) {
      await customerRepository.adjustBalance(firmId, sale.customerId, -sale.due, session);
      const custBalance = (await customerRepository.findById(firmId, sale.customerId, session))!.currentBalance;
      await transactionRepository.createEntry(
        {
          firmId,
          transactionNumber: `CN-${sale.number}`,
          type: 'sale_cancel',
          date: new Date(),
          amount: -sale.due,
          customerId: sale.customerId,
          referenceType: 'sale',
          referenceId: String(sale._id),
          description: `Cancelled sale ${sale.number}`,
          balance: custBalance,
          createdBy: user.id,
          updatedBy: user.id,
        },
        session,
      );
    }

    const updated = await saleRepository.modelRef.findOneAndUpdate(
      { _id: sale._id, firmId },
      { $set: { status: 'Cancelled', updatedAt: new Date() } },
      { new: true, session },
    );
    return serialize(updated, SALE_SER_OPT);
  });
}
