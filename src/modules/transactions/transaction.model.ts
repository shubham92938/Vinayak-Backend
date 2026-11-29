import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface ITransaction extends Document {
  firmId: string;
  transactionNumber: string;
  type: string;
  date: Date;
  amount: number; // paise, signed (positive = inflow to firm)
  debit: number; // paise
  credit: number; // paise
  balance: number; // paise, account running balance after this entry
  accountId?: string | null;
  customerId?: string | null;
  vendorId?: string | null;
  productId?: string | null;
  referenceType?: string;
  referenceId?: string;
  description: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const transactionSchema = new Schema<ITransaction>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    transactionNumber: { type: String, required: true },
    type: { type: String, required: true, index: true },
    date: { type: Date, default: Date.now, index: true },
    amount: { type: Number, default: 0 },
    debit: { type: Number, default: 0 },
    credit: { type: Number, default: 0 },
    balance: { type: Number, default: 0 },
    accountId: { type: String, default: null, index: true },
    customerId: { type: String, default: null, index: true },
    vendorId: { type: String, default: null, index: true },
    productId: { type: String, default: null, index: true },
    referenceType: { type: String, default: null },
    referenceId: { type: String, default: null },
    description: { type: String, default: '' },
  },
  { timestamps: true },
);

transactionSchema.index({ firmId: 1, transactionNumber: 1 });
transactionSchema.index({ firmId: 1, date: -1 });
transactionSchema.index({ firmId: 1, accountId: 1, date: -1 });
transactionSchema.index({ firmId: 1, customerId: 1, date: -1 });
transactionSchema.index({ firmId: 1, vendorId: 1, date: -1 });

export const TransactionModel: Model<ITransaction> =
  mongoose.models.Transaction || mongoose.model<ITransaction>('Transaction', transactionSchema);
