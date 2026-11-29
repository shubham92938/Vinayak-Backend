import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface IQuotationItem {
  productId: string;
  name: string;
  code: string;
  quantity: number;
  price: number; // paise
  taxPct: number;
  lineTotal: number; // paise
  image?: string | null;
}

export type QuotationStatus = 'Draft' | 'Sent' | 'Accepted' | 'Rejected' | 'Cancelled' | 'Expired';

export interface IQuotation extends Document {
  firmId: string;
  number: string;
  customerId: string;
  customerSnapshot: Record<string, any>;
  items: IQuotationItem[];
  subtotal: number;
  discount: number;
  taxTotal: number;
  total: number;
  status: QuotationStatus;
  quotationDate: Date;
  expiryDate?: Date | null;
  notes: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<IQuotationItem>(
  {
    productId: { type: String, required: true },
    name: { type: String, required: true },
    code: { type: String, default: '' },
    quantity: { type: Number, required: true },
    price: { type: Number, default: 0 },
    taxPct: { type: Number, default: 0 },
    lineTotal: { type: Number, default: 0 },
    image: { type: String, default: null },
  },
  { _id: true },
);

const quotationSchema = new Schema<IQuotation>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    number: { type: String, required: true },
    customerId: { type: String, required: true, index: true },
    customerSnapshot: { type: Schema.Types.Mixed, default: {} },
    items: { type: [itemSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Draft', 'Sent', 'Accepted', 'Rejected', 'Cancelled', 'Expired'],
      default: 'Draft',
    },
    quotationDate: { type: Date, default: Date.now },
    expiryDate: { type: Date, default: null },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

quotationSchema.index({ firmId: 1, number: 1 }, { unique: true });
quotationSchema.index({ firmId: 1, customerId: 1 });
quotationSchema.index({ firmId: 1, status: 1 });

export const QuotationModel: Model<IQuotation> =
  mongoose.models.Quotation || mongoose.model<IQuotation>('Quotation', quotationSchema);

export const QUOTATION_SER_OPT = {
  money: ['subtotal', 'discount', 'taxTotal', 'total'],
  moneyArrays: [{ path: 'items', fields: ['price', 'lineTotal'] }],
};
