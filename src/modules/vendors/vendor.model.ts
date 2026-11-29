import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface IVendor extends Document {
  firmId: string;
  code: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  openingBalance: number;
  currentBalance: number; // paise (positive = payable)
  status: 'active' | 'inactive';
  notes: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const vendorSchema = new Schema<IVendor>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    code: { type: String, required: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    contactPerson: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    address: { type: String, default: '' },
    gstin: { type: String, default: '' },
    openingBalance: { type: Number, default: 0 },
    currentBalance: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

vendorSchema.index({ firmId: 1, code: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
vendorSchema.index({ firmId: 1, name: 1 });
vendorSchema.index({ firmId: 1, status: 1 });

export const VendorModel: Model<IVendor> =
  mongoose.models.Vendor || mongoose.model<IVendor>('Vendor', vendorSchema);
