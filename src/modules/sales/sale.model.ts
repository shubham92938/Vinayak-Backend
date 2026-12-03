import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface ISaleItem {
  productId: string;
  name: string;
  code: string;
  quantity: number;
  price: number; // paise
  buyingPrice: number; // paise
  taxPct: number; // percent
  lineTotal: number; // paise
  image?: string | null;
}

export type SaleType = 'Invoice' | 'Challan';
export type SaleStatus = 'Draft' | 'Pending' | 'Partially Paid' | 'Paid' | 'Cancelled';

export interface ISale extends Document {
  firmId: string;
  number: string;
  documentNumber: string;
  type: SaleType;
  customerId: string;
  customerSnapshot: Record<string, any>;
  items: ISaleItem[];
  subtotal: number; // paise
  discount: number; // paise
  taxTotal: number; // paise
  grossTotal: number; // paise — subtotal - discount + tax, before subsidy
  farmerType: string | null;
  subsidyRate: number; // percent
  subsidyAmount: number; // paise — receivable from the subsidy scheme, not the customer
  total: number; // paise — payable by the customer (grossTotal - subsidyAmount)
  advance: number; // paise
  paid: number; // paise
  due: number; // paise
  paymentMode: string;
  buyerType: string;
  saleType: string;
  status: SaleStatus;
  notes: string;
  saleDate: Date;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const saleItemSchema = new Schema<ISaleItem>(
  {
    productId: { type: String, required: true },
    name: { type: String, required: true },
    code: { type: String, default: '' },
    quantity: { type: Number, required: true },
    price: { type: Number, default: 0 },
    buyingPrice: { type: Number, default: 0 },
    taxPct: { type: Number, default: 0 },
    lineTotal: { type: Number, default: 0 },
    image: { type: String, default: null },
  },
  { _id: true },
);

const saleSchema = new Schema<ISale>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    number: { type: String, required: true },
    documentNumber: { type: String, required: true },
    type: { type: String, enum: ['Invoice', 'Challan'], default: 'Invoice' },
    customerId: { type: String, required: true, index: true },
    customerSnapshot: { type: Schema.Types.Mixed, default: {} },
    items: { type: [saleItemSchema], default: [] },
    subtotal: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    taxTotal: { type: Number, default: 0 },
    grossTotal: { type: Number, default: 0 },
    farmerType: { type: String, default: null },
    subsidyRate: { type: Number, default: 0 },
    subsidyAmount: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    advance: { type: Number, default: 0 },
    paid: { type: Number, default: 0 },
    due: { type: Number, default: 0 },
    paymentMode: { type: String, default: 'Cash' },
    buyerType: { type: String, default: 'Customer' },
    saleType: { type: String, default: 'Retail' },
    status: {
      type: String,
      enum: ['Draft', 'Pending', 'Partially Paid', 'Paid', 'Cancelled'],
      default: 'Pending',
    },
    notes: { type: String, default: '' },
    saleDate: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

saleSchema.index({ firmId: 1, number: 1 }, { unique: true });
saleSchema.index({ firmId: 1, documentNumber: 1 });
saleSchema.index({ firmId: 1, customerId: 1 });
saleSchema.index({ firmId: 1, status: 1 });
saleSchema.index({ firmId: 1, saleDate: -1 });

export const SaleModel: Model<ISale> =
  mongoose.models.Sale || mongoose.model<ISale>('Sale', saleSchema);
