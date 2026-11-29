import { moveStock } from '../inventory/inventory.service.js';
import { AppError } from '../../common/http/errors.js';
import { withTransaction } from '../../config/database.js';
import { getFinancialYear } from '../../common/utils/financial-year.js';
import { generateDocumentNumber } from '../../common/services/numbering.js';
import { computeLineTotalPaise, computeDocumentTotalsPaise, toPaise } from '../../common/money/index.js';
import { productRepository } from '../products/product.repository.js';
import { stockMovementRepository } from '../inventory/inventory.repository.js';
import { vendorRepository } from '../vendors/vendor.repository.js';
import { accountRepository } from '../accounts/account.repository.js';
import { transactionRepository } from '../transactions/transaction.repository.js';
import { purchaseRepository, PURCHASE_SER_OPT } from './purchase.repository.js';
import { resolveImageUrl } from '../uploads/upload.service.js';
import { serialize } from '../../common/utils/serialize.js';
import { AuthUser } from '../../common/permissions/index.js';

export interface CreatePurchaseInput {
  firmId: string;
  user: AuthUser;
  vendorId: string;
  vendorInvoiceNumber?: string;
  items: { productId: string; quantity: number; price?: number; taxPct?: number; discount?: number }[];
  discount?: number;
  advance?: number;
  advanceAccountId?: string;
  paymentMode?: string;
  purchaseDate?: string | Date;
  notes?: string;
}

export async function createPurchase(input: CreatePurchaseInput) {
  const { firmId, user } = input;
  const vendor = await vendorRepository.findById(firmId, input.vendorId);
  if (!vendor) throw AppError.notFound('Vendor does not belong to this firm');

  const lineItems: any[] = [];
  const stockUpdates: { productId: string; before: number; after: number }[] = [];
  const lineResults: any[] = [];

  for (const it of input.items) {
    if (!(Number(it.quantity) > 0)) throw AppError.validation('Item quantity must be greater than zero');
    const product = await productRepository.findById(firmId, it.productId);
    if (!product) throw AppError.notFound(`Product ${it.productId} does not belong to this firm`);
    const price = it.price ?? product.buyingPrice / 100;
    const calc = computeLineTotalPaise({ price, quantity: it.quantity, discount: it.discount ?? 0, taxPct: it.taxPct ?? 0 });
    lineResults.push(calc);
    lineItems.push({
      productId: product.id,
      name: product.name,
      code: product.code,
      quantity: it.quantity,
      price: toPaise(price),
      taxPct: it.taxPct ?? 0,
      lineTotal: calc.lineTotal,
      image: product.image ? await resolveImageUrl(product.image) : null,
    });
    stockUpdates.push({ productId: product.id, before: product.quantity, after: product.quantity + it.quantity });
  }

  const totals = computeDocumentTotalsPaise({ items: lineResults, discount: input.discount ?? 0 });
  const total = totals.total;
  let advancePaise = toPaise(input.advance ?? 0);
  if (advancePaise > total) advancePaise = total;
  const paid = advancePaise;
  const due = total - paid;
  const status: any = total === 0 ? 'Paid' : paid >= total ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Pending';

  const fy = getFinancialYear(new Date(input.purchaseDate ?? new Date()));
  const result = await withTransaction(async (session) => {
    // Numbering inside the transaction: an aborted write rolls the counter back.
    const number = await generateDocumentNumber({ firmId, type: 'purchase', prefix: 'PUR', financialYear: fy, session });
    const purchase = await purchaseRepository.modelRef.create(
      [
        {
          firmId,
          number,
          vendorId: vendor.id,
          vendorSnapshot: { id: vendor.id, name: vendor.name, code: vendor.code, gstin: vendor.gstin, phone: vendor.phone },
          vendorInvoiceNumber: input.vendorInvoiceNumber ?? '',
          items: lineItems,
          subtotal: totals.subtotal,
          discount: totals.discount,
          taxTotal: totals.taxTotal,
          total,
          advance: paid,
          paid,
          due,
          paymentMode: input.paymentMode ?? 'Cash',
          status,
          purchaseDate: new Date(input.purchaseDate ?? new Date()),
          notes: input.notes ?? '',
          createdBy: user.id,
          updatedBy: user.id,
        },
      ],
      { session },
    ).then((d) => d[0]);

    // Increase stock.
    for (const su of stockUpdates) {
      await moveStock(firmId, user.id, {
        productId: su.productId,
        delta: su.after - su.before,
        type: 'stock_in',
        referenceType: 'purchase',
        referenceId: String(purchase._id),
        notes: `Purchase ${number}`,
        movementDate: new Date(input.purchaseDate ?? new Date()),
        respectTracking: true,
      }, session);
    }

    // Vendor payable increases by due.
    await vendorRepository.adjustBalance(firmId, vendor.id, due, session);

    const vBalance = (await vendorRepository.findById(firmId, vendor.id, session))!.currentBalance;
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: number,
        type: 'purchase',
        date: new Date(input.purchaseDate ?? new Date()),
        amount: total,
        vendorId: vendor.id,
        referenceType: 'purchase',
        referenceId: String(purchase._id),
        description: `Purchase bill ${number}`,
        balance: vBalance,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );

    if (advancePaise > 0) {
      if (!input.advanceAccountId) throw AppError.validation('advanceAccountId is required when an advance payment is provided');
      const account = await accountRepository.findById(firmId, input.advanceAccountId, session);
      if (!account) throw AppError.notFound('Advance account does not belong to this firm');
      if (account.currentBalance < advancePaise) throw AppError.insufficientFunds('Advance account has insufficient funds');
      await accountRepository.adjustBalance(firmId, input.advanceAccountId, -advancePaise, session);
      await vendorRepository.adjustBalance(firmId, vendor.id, -advancePaise, session);
      const accBalance = (await accountRepository.findById(firmId, input.advanceAccountId, session))!.currentBalance;
      await transactionRepository.createEntry(
        {
          firmId,
          transactionNumber: number,
          type: 'purchase_advance',
          date: new Date(input.purchaseDate ?? new Date()),
          amount: -advancePaise,
          accountId: input.advanceAccountId,
          vendorId: vendor.id,
          referenceType: 'purchase',
          referenceId: String(purchase._id),
          description: `Advance for bill ${number}`,
          balance: accBalance,
          createdBy: user.id,
          updatedBy: user.id,
        },
        session,
      );
    }

    return purchase;
  });

  return serialize(result, PURCHASE_SER_OPT);
}

export async function cancelPurchase(firmId: string, purchaseId: string, user: AuthUser) {
  return withTransaction(async (session) => {
    const purchase = await purchaseRepository.findById(firmId, purchaseId, session);
    if (!purchase) throw AppError.notFound('Purchase not found');
    if (purchase.status === 'Cancelled') throw AppError.invalidStatusTransition('Purchase is already cancelled');
    if (purchase.paid > 0) throw AppError.validation('Cannot cancel a purchase that has payments; reverse payments first');

    // Reverse stock.
    for (const item of purchase.items) {
      await moveStock(firmId, user.id, {
        productId: item.productId,
        delta: -item.quantity,
        type: 'stock_out',
        referenceType: 'purchase_cancel',
        referenceId: String(purchase._id),
        notes: `Cancelled purchase ${purchase.number}`,
        respectTracking: true,
      }, session);
    }

    // Reverse vendor payable.
    if (purchase.due > 0) {
      await vendorRepository.adjustBalance(firmId, purchase.vendorId, -purchase.due, session);
      const vBalance = (await vendorRepository.findById(firmId, purchase.vendorId, session))!.currentBalance;
      await transactionRepository.createEntry(
        {
          firmId,
          transactionNumber: `CN-${purchase.number}`,
          type: 'purchase_cancel',
          date: new Date(),
          amount: -purchase.due,
          vendorId: purchase.vendorId,
          referenceType: 'purchase',
          referenceId: String(purchase._id),
          description: `Cancelled purchase ${purchase.number}`,
          balance: vBalance,
          createdBy: user.id,
          updatedBy: user.id,
        },
        session,
      );
    }

    const updated = await purchaseRepository.modelRef.findOneAndUpdate(
      { _id: purchase._id, firmId },
      { $set: { status: 'Cancelled', updatedAt: new Date() } },
      { new: true, session },
    );
    return serialize(updated, PURCHASE_SER_OPT);
  });
}
