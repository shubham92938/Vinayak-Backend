import mongoose from 'mongoose';
import { AppError } from '../../common/http/errors.js';
import { withTransaction } from '../../config/database.js';
import { getFinancialYear } from '../../common/utils/financial-year.js';
import { generateDocumentNumber } from '../../common/services/numbering.js';
import { accountRepository } from '../accounts/account.repository.js';
import { customerRepository } from '../customers/customer.repository.js';
import { vendorRepository } from '../vendors/vendor.repository.js';
import { saleRepository } from '../sales/sale.repository.js';
import { purchaseRepository } from '../purchases/purchase.repository.js';
import { transactionRepository } from '../transactions/transaction.repository.js';
import { PaymentInModel, PaymentOutModel, ExpenseModel, FundTransferModel } from './models.js';
import { toPaise, toRupees } from '../../common/money/index.js';
import { AuthUser } from '../../common/permissions/index.js';

interface BalanceUser {
  id: string;
}

async function assertAccount(firmId: string, accountId: string, session: mongoose.ClientSession) {
  const acc = await accountRepository.findById(firmId, accountId, session);
  if (!acc) throw AppError.notFound('Account does not belong to this firm');
  return acc;
}

export async function createPaymentIn(firmId: string, user: BalanceUser, input: {
  customerId?: string | null;
  accountId: string;
  amount: number; // rupees
  paymentDate?: string | Date;
  mode?: string;
  notes?: string;
  invoiceId?: string | null;
}) {
  const amountPaise = toPaise(input.amount);
  if (amountPaise <= 0) throw AppError.validation('Payment amount must be greater than zero');
  const fy = getFinancialYear(new Date(input.paymentDate ?? new Date()));
  return withTransaction(async (session) => {
    const account = await assertAccount(firmId, input.accountId, session);
    if (input.customerId) {
      const cust = await customerRepository.findById(firmId, input.customerId, session);
      if (!cust) throw AppError.notFound('Customer does not belong to this firm');
    }
    const number = await generateDocumentNumber({ firmId, type: 'payment_in', prefix: 'RCPT', financialYear: fy, session });
    await accountRepository.adjustBalance(firmId, input.accountId, amountPaise, session);
    if (input.customerId) {
      await customerRepository.adjustBalance(firmId, input.customerId, -amountPaise, session);
    }
    const payment = await PaymentInModel.create(
      [
        {
          firmId,
          number,
          invoiceId: input.invoiceId ?? null,
          customerId: input.customerId ?? null,
          accountId: input.accountId,
          amount: amountPaise,
          paymentDate: new Date(input.paymentDate ?? new Date()),
          mode: input.mode ?? 'Cash',
          notes: input.notes ?? '',
          status: 'active',
          createdBy: user.id,
          updatedBy: user.id,
        },
      ],
      { session },
    ).then((d) => d[0]);

    const accBalance = (await accountRepository.findById(firmId, input.accountId, session))!.currentBalance;
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: number,
        type: 'payment_in',
        date: new Date(input.paymentDate ?? new Date()),
        amount: amountPaise,
        accountId: input.accountId,
        customerId: input.customerId ?? null,
        referenceType: 'payment_in',
        referenceId: String(payment._id),
        description: input.notes || 'Payment received',
        balance: accBalance,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );
    if (input.customerId) {
      const custBalance = (await customerRepository.findById(firmId, input.customerId, session))!.currentBalance;
      await transactionRepository.createEntry(
        {
          firmId,
          transactionNumber: number,
          type: 'payment_in',
          date: new Date(input.paymentDate ?? new Date()),
          amount: -amountPaise,
          customerId: input.customerId,
          referenceType: 'payment_in',
          referenceId: String(payment._id),
          description: `Payment received from customer`,
          balance: custBalance,
          createdBy: user.id,
          updatedBy: user.id,
        },
        session,
      );
    }
    return payment;
  });
}

export async function recordSalePayment(firmId: string, user: BalanceUser, saleId: string, input: {
  accountId: string;
  amount: number;
  paymentDate?: string | Date;
  mode?: string;
  notes?: string;
}) {
  const amountPaise = toPaise(input.amount);
  if (amountPaise <= 0) throw AppError.validation('Payment amount must be greater than zero');
  return withTransaction(async (session) => {
    const sale = await saleRepository.findById(firmId, saleId, session);
    if (!sale) throw AppError.notFound('Sale not found');
    if (sale.status === 'Cancelled') throw AppError.invalidStatusTransition('Cannot pay a cancelled sale');
    if (amountPaise > sale.due) throw AppError.paymentExceedsDue('Payment exceeds the due amount');
    const account = await assertAccount(firmId, input.accountId, session);

    const paid = sale.paid + amountPaise;
    const due = sale.total - paid;
    const status = due <= 0 ? 'Paid' : 'Partially Paid';
    await saleRepository.modelRef.findOneAndUpdate(
      { _id: sale._id, firmId },
      { $set: { paid, due, status, updatedAt: new Date() } },
      { session },
    );
    await accountRepository.adjustBalance(firmId, input.accountId, amountPaise, session);
    const cust = await customerRepository.findById(firmId, sale.customerId, session);
    if (cust) await customerRepository.adjustBalance(firmId, sale.customerId, -amountPaise, session);

    const fy = getFinancialYear(new Date(input.paymentDate ?? new Date()));
    const number = await generateDocumentNumber({ firmId, type: 'payment_in', prefix: 'RCPT', financialYear: fy, session });
    const payment = await PaymentInModel.create(
      [
        {
          firmId,
          number,
          invoiceId: saleId,
          customerId: sale.customerId,
          accountId: input.accountId,
          amount: amountPaise,
          paymentDate: new Date(input.paymentDate ?? new Date()),
          mode: input.mode ?? 'Cash',
          notes: input.notes ?? '',
          status: 'active',
          createdBy: user.id,
          updatedBy: user.id,
        },
      ],
      { session },
    ).then((d) => d[0]);

    const accBalance = (await accountRepository.findById(firmId, input.accountId, session))!.currentBalance;
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: number,
        type: 'payment_in',
        date: new Date(input.paymentDate ?? new Date()),
        amount: amountPaise,
        accountId: input.accountId,
        customerId: sale.customerId,
        referenceType: 'sale_payment',
        referenceId: saleId,
        description: input.notes || `Payment for invoice ${sale.number}`,
        balance: accBalance,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );
    if (cust) {
      const custBalance = (await customerRepository.findById(firmId, sale.customerId, session))!.currentBalance;
      await transactionRepository.createEntry(
        {
          firmId,
          transactionNumber: number,
          type: 'payment_in',
          date: new Date(input.paymentDate ?? new Date()),
          amount: -amountPaise,
          customerId: sale.customerId,
          referenceType: 'sale_payment',
          referenceId: saleId,
          description: `Payment for invoice ${sale.number}`,
          balance: custBalance,
          createdBy: user.id,
          updatedBy: user.id,
        },
        session,
      );
    }
    return { payment, saleId, amount: amountPaise };
  });
}

export async function createPaymentOut(firmId: string, user: BalanceUser, input: {
  vendorId?: string | null;
  accountId: string;
  amount: number;
  paymentDate?: string | Date;
  mode?: string;
  notes?: string;
  purchaseId?: string | null;
  expenseId?: string | null;
}) {
  const amountPaise = toPaise(input.amount);
  if (amountPaise <= 0) throw AppError.validation('Payment amount must be greater than zero');
  const fy = getFinancialYear(new Date(input.paymentDate ?? new Date()));
  return withTransaction(async (session) => {
    const account = await assertAccount(firmId, input.accountId, session);
    if (input.vendorId) {
      const v = await vendorRepository.findById(firmId, input.vendorId, session);
      if (!v) throw AppError.notFound('Vendor does not belong to this firm');
    }
    const number = await generateDocumentNumber({ firmId, type: 'payment_out', prefix: 'PMT', financialYear: fy, session });
    await accountRepository.adjustBalance(firmId, input.accountId, -amountPaise, session);
    if (input.vendorId) {
      await vendorRepository.adjustBalance(firmId, input.vendorId, -amountPaise, session);
    }
    const payment = await PaymentOutModel.create(
      [
        {
          firmId,
          number,
          purchaseId: input.purchaseId ?? null,
          vendorId: input.vendorId ?? null,
          expenseId: input.expenseId ?? null,
          accountId: input.accountId,
          amount: amountPaise,
          paymentDate: new Date(input.paymentDate ?? new Date()),
          mode: input.mode ?? 'Cash',
          notes: input.notes ?? '',
          status: 'active',
          createdBy: user.id,
          updatedBy: user.id,
        },
      ],
      { session },
    ).then((d) => d[0]);

    const accBalance = (await accountRepository.findById(firmId, input.accountId, session))!.currentBalance;
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: number,
        type: 'payment_out',
        date: new Date(input.paymentDate ?? new Date()),
        amount: -amountPaise,
        accountId: input.accountId,
        vendorId: input.vendorId ?? null,
        referenceType: 'payment_out',
        referenceId: String(payment._id),
        description: input.notes || 'Payment made',
        balance: accBalance,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );
    if (input.vendorId) {
      const vBalance = (await vendorRepository.findById(firmId, input.vendorId, session))!.currentBalance;
      await transactionRepository.createEntry(
        {
          firmId,
          transactionNumber: number,
          type: 'payment_out',
          date: new Date(input.paymentDate ?? new Date()),
          amount: -amountPaise,
          vendorId: input.vendorId,
          referenceType: 'payment_out',
          referenceId: String(payment._id),
          description: 'Payment to vendor',
          balance: vBalance,
          createdBy: user.id,
          updatedBy: user.id,
        },
        session,
      );
    }
    return payment;
  });
}

export async function recordPurchasePayment(firmId: string, user: BalanceUser, purchaseId: string, input: {
  accountId: string;
  amount: number;
  paymentDate?: string | Date;
  mode?: string;
  notes?: string;
}) {
  const amountPaise = toPaise(input.amount);
  if (amountPaise <= 0) throw AppError.validation('Payment amount must be greater than zero');
  return withTransaction(async (session) => {
    const purchase = await purchaseRepository.findById(firmId, purchaseId, session);
    if (!purchase) throw AppError.notFound('Purchase not found');
    if (purchase.status === 'Cancelled') throw AppError.invalidStatusTransition('Cannot pay a cancelled purchase');
    if (amountPaise > purchase.due) throw AppError.paymentExceedsDue('Payment exceeds the due amount');
    const account = await assertAccount(firmId, input.accountId, session);

    const paid = purchase.paid + amountPaise;
    const due = purchase.total - paid;
    const status = due <= 0 ? 'Paid' : 'Partially Paid';
    await purchaseRepository.modelRef.findOneAndUpdate(
      { _id: purchase._id, firmId },
      { $set: { paid, due, status, updatedAt: new Date() } },
      { session },
    );
    await accountRepository.adjustBalance(firmId, input.accountId, -amountPaise, session);
    const vendor = await vendorRepository.findById(firmId, purchase.vendorId, session);
    if (vendor) await vendorRepository.adjustBalance(firmId, purchase.vendorId, -amountPaise, session);

    const fy = getFinancialYear(new Date(input.paymentDate ?? new Date()));
    const number = await generateDocumentNumber({ firmId, type: 'payment_out', prefix: 'PMT', financialYear: fy, session });
    const payment = await PaymentOutModel.create(
      [
        {
          firmId,
          number,
          purchaseId,
          vendorId: purchase.vendorId,
          accountId: input.accountId,
          amount: amountPaise,
          paymentDate: new Date(input.paymentDate ?? new Date()),
          mode: input.mode ?? 'Cash',
          notes: input.notes ?? '',
          status: 'active',
          createdBy: user.id,
          updatedBy: user.id,
        },
      ],
      { session },
    ).then((d) => d[0]);

    const accBalance = (await accountRepository.findById(firmId, input.accountId, session))!.currentBalance;
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: number,
        type: 'payment_out',
        date: new Date(input.paymentDate ?? new Date()),
        amount: -amountPaise,
        accountId: input.accountId,
        vendorId: purchase.vendorId,
        referenceType: 'purchase_payment',
        referenceId: purchaseId,
        description: input.notes || `Payment for bill ${purchase.number}`,
        balance: accBalance,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );
    if (vendor) {
      const vBalance = (await vendorRepository.findById(firmId, purchase.vendorId, session))!.currentBalance;
      await transactionRepository.createEntry(
        {
          firmId,
          transactionNumber: number,
          type: 'payment_out',
          date: new Date(input.paymentDate ?? new Date()),
          amount: -amountPaise,
          vendorId: purchase.vendorId,
          referenceType: 'purchase_payment',
          referenceId: purchaseId,
          description: `Payment for bill ${purchase.number}`,
          balance: vBalance,
          createdBy: user.id,
          updatedBy: user.id,
        },
        session,
      );
    }
    return { payment, purchaseId, amount: amountPaise };
  });
}

export async function createExpense(firmId: string, user: BalanceUser, input: {
  type: string;
  category?: string;
  description?: string;
  amount: number;
  mode?: string;
  accountId: string;
  expenseDate?: string | Date;
  notes?: string;
}) {
  const amountPaise = toPaise(input.amount);
  if (amountPaise <= 0) throw AppError.validation('Expense amount must be greater than zero');
  const fy = getFinancialYear(new Date(input.expenseDate ?? new Date()));
  return withTransaction(async (session) => {
    const account = await assertAccount(firmId, input.accountId, session);
    if (account.currentBalance < amountPaise) throw AppError.insufficientFunds('Account has insufficient funds for this expense');
    const number = await generateDocumentNumber({ firmId, type: 'expense', prefix: 'EXP', financialYear: fy, session });
    await accountRepository.adjustBalance(firmId, input.accountId, -amountPaise, session);
    const expense = await ExpenseModel.create(
      [
        {
          firmId,
          number,
          type: input.type,
          category: input.category ?? '',
          description: input.description ?? '',
          amount: amountPaise,
          mode: input.mode ?? 'Cash',
          accountId: input.accountId,
          status: 'active',
          expenseDate: new Date(input.expenseDate ?? new Date()),
          notes: input.notes ?? '',
          createdBy: user.id,
          updatedBy: user.id,
        },
      ],
      { session },
    ).then((d) => d[0]);
    const accBalance = (await accountRepository.findById(firmId, input.accountId, session))!.currentBalance;
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: number,
        type: 'expense',
        date: new Date(input.expenseDate ?? new Date()),
        amount: -amountPaise,
        accountId: input.accountId,
        referenceType: 'expense',
        referenceId: String(expense._id),
        description: input.description || 'Expense',
        balance: accBalance,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );
    return expense;
  });
}

export async function createFundTransfer(firmId: string, user: BalanceUser, input: {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  transferDate?: string | Date;
  notes?: string;
}) {
  const amountPaise = toPaise(input.amount);
  if (amountPaise <= 0) throw AppError.validation('Transfer amount must be greater than zero');
  if (input.fromAccountId === input.toAccountId) {
    throw AppError.validation('Source and destination accounts must differ');
  }
  const fy = getFinancialYear(new Date(input.transferDate ?? new Date()));
  return withTransaction(async (session) => {
    const from = await assertAccount(firmId, input.fromAccountId, session);
    const to = await assertAccount(firmId, input.toAccountId, session);
    if (from.currentBalance < amountPaise) throw AppError.insufficientFunds('Source account has insufficient funds');
    const number = await generateDocumentNumber({ firmId, type: 'fund_transfer', prefix: 'TRF', financialYear: fy, session });
    await accountRepository.adjustBalance(firmId, input.fromAccountId, -amountPaise, session);
    await accountRepository.adjustBalance(firmId, input.toAccountId, amountPaise, session);
    const transfer = await FundTransferModel.create(
      [
        {
          firmId,
          number,
          fromAccountId: input.fromAccountId,
          toAccountId: input.toAccountId,
          amount: amountPaise,
          transferDate: new Date(input.transferDate ?? new Date()),
          notes: input.notes ?? '',
          performedBy: user.id,
          createdBy: user.id,
          updatedBy: user.id,
        },
      ],
      { session },
    ).then((d) => d[0]);
    const fromBal = (await accountRepository.findById(firmId, input.fromAccountId, session))!.currentBalance;
    const toBal = (await accountRepository.findById(firmId, input.toAccountId, session))!.currentBalance;
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: number,
        type: 'fund_transfer',
        date: new Date(input.transferDate ?? new Date()),
        amount: -amountPaise,
        accountId: input.fromAccountId,
        referenceType: 'fund_transfer',
        referenceId: String(transfer._id),
        description: input.notes || 'Fund transfer out',
        balance: fromBal,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: number,
        type: 'fund_transfer',
        date: new Date(input.transferDate ?? new Date()),
        amount: amountPaise,
        accountId: input.toAccountId,
        referenceType: 'fund_transfer',
        referenceId: String(transfer._id),
        description: input.notes || 'Fund transfer in',
        balance: toBal,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );
    return transfer;
  });
}

/**
 * Cancel (soft-delete) an expense. Atomic and race-safe: the expense is claimed
 * with a conditional update so concurrent deletes cannot refund twice, and a
 * reversing ledger entry keeps the account history explainable.
 */
export async function cancelExpense(firmId: string, user: BalanceUser, expenseId: string) {
  return withTransaction(async (session) => {
    const doc = await ExpenseModel.findOneAndUpdate(
      { _id: expenseId, firmId, isDeleted: false, status: { $ne: 'cancelled' } },
      { $set: { isDeleted: true, deletedAt: new Date(), status: 'cancelled', updatedBy: user.id } },
      { new: true, session },
    );
    if (!doc) throw AppError.notFound('Expense not found');
    await assertAccount(firmId, doc.accountId, session);
    await accountRepository.adjustBalance(firmId, doc.accountId, doc.amount, session);
    const accBalance = (await accountRepository.findById(firmId, doc.accountId, session))!.currentBalance;
    await transactionRepository.createEntry(
      {
        firmId,
        transactionNumber: doc.number,
        type: 'expense_reversal',
        date: new Date(),
        amount: doc.amount,
        accountId: doc.accountId,
        referenceType: 'expense_cancel',
        referenceId: String(doc._id),
        description: `Reversal of expense ${doc.number}`,
        balance: accBalance,
        createdBy: user.id,
        updatedBy: user.id,
      },
      session,
    );
    return doc;
  });
}
