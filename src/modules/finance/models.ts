import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface IPaymentIn extends Document {
  firmId: string;
  number: string;
  invoiceId: string | null;
  customerId: string | null;
  accountId: string;
  amount: number; // paise
  paymentDate: Date;
  mode: string;
  notes: string;
  status: 'active' | 'cancelled';
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const paymentInSchema = new Schema<IPaymentIn>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    number: { type: String, required: true },
    invoiceId: { type: String, default: null, index: true },
    customerId: { type: String, default: null, index: true },
    accountId: { type: String, required: true, index: true },
    amount: { type: Number, default: 0 },
    paymentDate: { type: Date, default: Date.now },
    mode: { type: String, default: 'Cash' },
    notes: { type: String, default: '' },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
  },
  { timestamps: true },
);
paymentInSchema.index({ firmId: 1, number: 1 }, { unique: true });
paymentInSchema.index({ firmId: 1, paymentDate: -1 });

export const PaymentInModel: Model<IPaymentIn> =
  mongoose.models.PaymentIn || mongoose.model<IPaymentIn>('PaymentIn', paymentInSchema);

export interface IPaymentOut extends Document {
  firmId: string;
  number: string;
  purchaseId: string | null;
  vendorId: string | null;
  expenseId: string | null;
  accountId: string;
  amount: number; // paise
  paymentDate: Date;
  mode: string;
  notes: string;
  status: 'active' | 'cancelled';
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const paymentOutSchema = new Schema<IPaymentOut>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    number: { type: String, required: true },
    purchaseId: { type: String, default: null, index: true },
    vendorId: { type: String, default: null, index: true },
    expenseId: { type: String, default: null, index: true },
    accountId: { type: String, required: true, index: true },
    amount: { type: Number, default: 0 },
    paymentDate: { type: Date, default: Date.now },
    mode: { type: String, default: 'Cash' },
    notes: { type: String, default: '' },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
  },
  { timestamps: true },
);
paymentOutSchema.index({ firmId: 1, number: 1 }, { unique: true });
paymentOutSchema.index({ firmId: 1, paymentDate: -1 });

export const PaymentOutModel: Model<IPaymentOut> =
  mongoose.models.PaymentOut || mongoose.model<IPaymentOut>('PaymentOut', paymentOutSchema);

export interface IExpense extends Document {
  firmId: string;
  number: string;
  type: string;
  category: string;
  description: string;
  amount: number; // paise
  mode: string;
  accountId: string;
  status: 'active' | 'cancelled';
  expenseDate: Date;
  notes: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<IExpense>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    number: { type: String, required: true },
    type: { type: String, default: 'General' },
    category: { type: String, default: '' },
    description: { type: String, default: '' },
    amount: { type: Number, default: 0 },
    mode: { type: String, default: 'Cash' },
    accountId: { type: String, required: true, index: true },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
    expenseDate: { type: Date, default: Date.now },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);
expenseSchema.index({ firmId: 1, number: 1 }, { unique: true });
expenseSchema.index({ firmId: 1, expenseDate: -1 });
expenseSchema.index({ firmId: 1, status: 1 });

export const ExpenseModel: Model<IExpense> =
  mongoose.models.Expense || mongoose.model<IExpense>('Expense', expenseSchema);

export interface IFundTransfer extends Document {
  firmId: string;
  number: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number; // paise
  transferDate: Date;
  notes: string;
  performedBy: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const fundTransferSchema = new Schema<IFundTransfer>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    number: { type: String, required: true },
    fromAccountId: { type: String, required: true, index: true },
    toAccountId: { type: String, required: true, index: true },
    amount: { type: Number, default: 0 },
    transferDate: { type: Date, default: Date.now },
    notes: { type: String, default: '' },
    performedBy: { type: String, required: true },
  },
  { timestamps: true },
);
fundTransferSchema.index({ firmId: 1, number: 1 }, { unique: true });
fundTransferSchema.index({ firmId: 1, transferDate: -1 });

export const FundTransferModel: Model<IFundTransfer> =
  mongoose.models.FundTransfer || mongoose.model<IFundTransfer>('FundTransfer', fundTransferSchema);
