import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';
import { ImageMetaSchema } from '../../common/models/image.js';

export interface IProduct extends Document {
  firmId: string;
  name: string;
  code: string;
  categoryId: string | null;
  unit: string;
  quantity: number; // current stock (units)
  minStock: number;
  buyingPrice: number; // paise
  sellingPrice: number; // paise
  mrp: number; // paise
  status: 'active' | 'inactive';
  stockTracking: boolean;
  image?: any;
  description: string;
  notes: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const productSchema = new Schema<IProduct>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    categoryId: { type: String, default: null, index: true },
    unit: { type: String, default: 'pcs' },
    quantity: { type: Number, default: 0, min: 0 },
    minStock: { type: Number, default: 0, min: 0 },
    buyingPrice: { type: Number, default: 0 },
    sellingPrice: { type: Number, default: 0 },
    mrp: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    stockTracking: { type: Boolean, default: true },
    image: { type: ImageMetaSchema, default: null },
    description: { type: String, default: '' },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

productSchema.index({ firmId: 1, code: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
productSchema.index({ firmId: 1, name: 1 });
productSchema.index({ firmId: 1, status: 1 });
productSchema.index({ firmId: 1, categoryId: 1 });

export const ProductModel: Model<IProduct> =
  mongoose.models.Product || mongoose.model<IProduct>('Product', productSchema);
