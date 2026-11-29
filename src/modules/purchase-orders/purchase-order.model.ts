import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface IPOItem {
  productId: string;
  name: string;
  code: string;
  quantity: number;
  price: number; // paise
  taxPct: number;
  lineTotal: number; // paise
  image?: string | null;
}

export type PurchaseOrderStatus = 'Draft' | 'Confirmed' | 'Partially Received' | 'Received' | 'Cancelled';

export interface IPurchaseOrder extends Document {
  firmId: string;
  number: string;
  vendorId: string;
  vendorSnapshot: Record<string, any>;
  items: IPOItem[];
  subtotal: number;
  discount: number;
  taxTotal: number;
  total: number;
  status: PurchaseOrderStatus;
  expectedDelivery?: Date | null;
  receivedQty: number;
  receivedItems: { productId: string; quantity: number }[];
  notes: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<IPOItem>(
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

const purchaseOrderSchema = new Schema<IPurchaseOrder>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    number: { type: String, required: true },
    vendorId: { type: String, required: true, index: true },
    vendorSnapshot: { type: Schema.Types.Mixed, default: {} },
    items: { type: [itemSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Draft', 'Confirmed', 'Partially Received', 'Received', 'Cancelled'],
      default: 'Draft',
    },
    expectedDelivery: { type: Date, default: null },
    receivedQty: { type: Number, default: 0 },
    receivedItems: { type: [{ productId: String, quantity: Number }], default: [] },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

purchaseOrderSchema.index({ firmId: 1, number: 1 }, { unique: true });
purchaseOrderSchema.index({ firmId: 1, vendorId: 1 });
purchaseOrderSchema.index({ firmId: 1, status: 1 });

export const PurchaseOrderModel: Model<IPurchaseOrder> =
  mongoose.models.PurchaseOrder || mongoose.model<IPurchaseOrder>('PurchaseOrder', purchaseOrderSchema);

export const PO_SER_OPT = {
  money: ['subtotal', 'discount', 'taxTotal', 'total'],
  moneyArrays: [{ path: 'items', fields: ['price', 'lineTotal'] }],
};
