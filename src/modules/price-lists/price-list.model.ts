import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface IPriceListItem {
  productId: string;
  price: number; // paise
  discount: number; // paise
  tax: number; // percent
}

export interface IPriceList extends Document {
  firmId: string;
  name: string;
  status: 'active' | 'inactive';
  effectiveFrom?: Date | null;
  effectiveTo?: Date | null;
  items: IPriceListItem[];
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<IPriceListItem>(
  {
    productId: { type: String, required: true },
    price: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    tax: { type: Number, default: 0 },
  },
  { _id: true },
);

const priceListSchema = new Schema<IPriceList>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    name: { type: String, required: true, trim: true },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    effectiveFrom: { type: Date, default: null },
    effectiveTo: { type: Date, default: null },
    items: { type: [itemSchema], default: [] },
  },
  { timestamps: true },
);

priceListSchema.index({ firmId: 1, name: 1 });
priceListSchema.index({ firmId: 1, status: 1 });

export const PriceListModel: Model<IPriceList> =
  mongoose.models.PriceList || mongoose.model<IPriceList>('PriceList', priceListSchema);
