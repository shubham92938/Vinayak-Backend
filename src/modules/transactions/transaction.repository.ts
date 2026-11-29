import { ClientSession } from 'mongoose';
import { BaseRepository } from '../../common/repository/base.repository.js';
import { TransactionModel, ITransaction } from './transaction.model.js';

export interface TransactionCreateInput {
  firmId: string;
  transactionNumber: string;
  type: string;
  date?: Date;
  amount: number; // paise, signed
  accountId?: string | null;
  customerId?: string | null;
  vendorId?: string | null;
  productId?: string | null;
  referenceType?: string;
  referenceId?: string;
  description?: string;
  balance?: number; // running account balance
  createdBy: string;
  updatedBy: string;
}

export class TransactionRepository extends BaseRepository<ITransaction> {
  constructor() {
    super(TransactionModel);
  }

  async createEntry(input: TransactionCreateInput, session?: ClientSession): Promise<ITransaction> {
    return this.model.create(
      [
        {
          firmId: input.firmId,
          transactionNumber: input.transactionNumber,
          type: input.type,
          date: input.date ?? new Date(),
          amount: input.amount,
          debit: input.amount < 0 ? Math.abs(input.amount) : 0,
          credit: input.amount > 0 ? input.amount : 0,
          balance: input.balance ?? 0,
          accountId: input.accountId ?? null,
          customerId: input.customerId ?? null,
          vendorId: input.vendorId ?? null,
          productId: input.productId ?? null,
          referenceType: input.referenceType ?? null,
          referenceId: input.referenceId ?? null,
          description: input.description ?? '',
          createdBy: input.createdBy,
          updatedBy: input.updatedBy,
        },
      ],
      { session },
    ).then((docs) => docs[0]) as any;
  }
}

export const transactionRepository = new TransactionRepository();
