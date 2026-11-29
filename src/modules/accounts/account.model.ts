import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface IAccount extends Document {
  firmId: string;
  name: string;
  type: string;
  openingBalance: number; // paise
  currentBalance: number; // paise
  status: 'active' | 'inactive';
  accountNumber: string;
  bankName: string;
  notes: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const accountSchema = new Schema<IAccount>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    name: { type: String, required: true, trim: true },
    type: { type: String, default: 'Cash' },
    openingBalance: { type: Number, default: 0 },
    currentBalance: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    accountNumber: { type: String, default: '' },
    bankName: { type: String, default: '' },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

accountSchema.index({ firmId: 1, name: 1 });
accountSchema.index({ firmId: 1, type: 1 });
accountSchema.index({ firmId: 1, status: 1 });

export const AccountModel: Model<IAccount> =
  mongoose.models.Account || mongoose.model<IAccount>('Account', accountSchema);
