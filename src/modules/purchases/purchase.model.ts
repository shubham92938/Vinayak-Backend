import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface IPurchaseItem {
  productId: string;
  name: string;
  code: string;
  quantity: number;
  price: number; // paise (buying price)
  taxPct: number;
  lineTotal: number; // paise
  image?: string | null;
}

export type PurchaseStatus = 'Draft' | 'Pending' | 'Partially Paid' | 'Paid' | 'Cancelled' | 'Received';

export interface IPurchase extends Document {
  firmId: string;
  number: string;
  vendorId: string;
  vendorSnapshot: Record<string, any>;
  vendorInvoiceNumber: string;
  items: IPurchaseItem[];
  subtotal: number;
  discount: number;
  taxTotal: number;
  total: number;
  advance: number;
  paid: number;
  due: number;
  paymentMode: string;
  status: PurchaseStatus;
  purchaseDate: Date;
  notes: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const purchaseItemSchema = new Schema<IPurchaseItem>(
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

const purchaseSchema = new Schema<IPurchase>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    number: { type: String, required: true },
    vendorId: { type: String, required: true, index: true },
    vendorSnapshot: { type: Schema.Types.Mixed, default: {} },
    vendorInvoiceNumber: { type: String, default: '' },
    items: { type: [purchaseItemSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    advance: { type: Number, default: 0 },
    paid: { type: Number, default: 0 },
    due: { type: Number, default: 0 },
    paymentMode: { type: String, default: 'Cash' },
    status: {
      type: String,
      enum: ['Draft', 'Pending', 'Partially Paid', 'Paid', 'Cancelled', 'Received'],
      default: 'Pending',
    },
    purchaseDate: { type: Date, default: Date.now },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

purchaseSchema.index({ firmId: 1, number: 1 }, { unique: true });
purchaseSchema.index({ firmId: 1, vendorId: 1 });
purchaseSchema.index({ firmId: 1, status: 1 });
purchaseSchema.index({ firmId: 1, purchaseDate: -1 });

export const PurchaseModel: Model<IPurchase> =
  mongoose.models.Purchase || mongoose.model<IPurchase>('Purchase', purchaseSchema);
