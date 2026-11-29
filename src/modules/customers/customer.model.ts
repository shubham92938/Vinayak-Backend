import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface ICustomer extends Document {
  firmId: string;
  code: string;
  name: string;
  customerType: string;
  type: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstin: string;
  openingBalance: number; // paise
  currentBalance: number; // paise (positive = receivable)
  creditLimit: number; // paise
  status: 'active' | 'inactive';
  notes: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<ICustomer>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    code: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    customerType: { type: String, default: 'Retail' },
    type: { type: String, default: 'customer' },
    contactPerson: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    address: { type: String, default: '' },
    city: { type: String, default: '' },
    state: { type: String, default: '' },
    pincode: { type: String, default: '' },
    gstin: { type: String, default: '' },
    openingBalance: { type: Number, default: 0 },
    currentBalance: { type: Number, default: 0 },
    creditLimit: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

customerSchema.index({ firmId: 1, code: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
customerSchema.index({ firmId: 1, phone: 1 });
customerSchema.index({ firmId: 1, email: 1 });
customerSchema.index({ firmId: 1, name: 1 });
customerSchema.index({ firmId: 1, status: 1 });

export const CustomerModel: Model<ICustomer> =
  mongoose.models.Customer || mongoose.model<ICustomer>('Customer', customerSchema);
