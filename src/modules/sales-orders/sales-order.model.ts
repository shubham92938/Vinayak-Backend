import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export interface IOrderItem {
  productId: string;
  name: string;
  code: string;
  quantity: number;
  price: number; // paise
  taxPct: number;
  lineTotal: number; // paise
  image?: string | null;
}

export type SalesOrderStatus = 'Draft' | 'Confirmed' | 'Partially Fulfilled' | 'Fulfilled' | 'Cancelled';

export interface ISalesOrder extends Document {
  firmId: string;
  number: string;
  customerId: string;
  customerSnapshot: Record<string, any>;
  items: IOrderItem[];
  subtotal: number;
  discount: number;
  taxTotal: number;
  grossTotal: number; // paise, before farmer subsidy
  farmerType: string | null;
  subsidyRate: number;
  subsidyAmount: number; // paise
  total: number;
  advance: number;
  paymentMode: string;
  status: SalesOrderStatus;
  expectedDelivery?: Date | null;
  fulfilledQty: number;
  fulfilledItems: { productId: string; quantity: number }[];
  convertedSaleId: string | null;
  convertedAt: Date | null;
  notes: string;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<IOrderItem>(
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

const salesOrderSchema = new Schema<ISalesOrder>(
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
    grossTotal: { type: Number, default: 0 },
    farmerType: { type: String, default: null },
    subsidyRate: { type: Number, default: 0 },
    subsidyAmount: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    advance: { type: Number, default: 0 },
    paymentMode: { type: String, default: 'Cash' },
    status: {
      type: String,
      enum: ['Draft', 'Confirmed', 'Partially Fulfilled', 'Fulfilled', 'Cancelled'],
      default: 'Draft',
    },
    expectedDelivery: { type: Date, default: null },
    fulfilledQty: { type: Number, default: 0 },
    convertedSaleId: { type: String, default: null },
    convertedAt: { type: Date, default: null },
    fulfilledItems: { type: [{ productId: String, quantity: Number }], default: [] },
    notes: { type: String, default: '' },
  },
  { timestamps: true },
);

salesOrderSchema.index({ firmId: 1, number: 1 }, { unique: true });
salesOrderSchema.index({ firmId: 1, customerId: 1 });
salesOrderSchema.index({ firmId: 1, status: 1 });

export const SalesOrderModel: Model<ISalesOrder> =
  mongoose.models.SalesOrder || mongoose.model<ISalesOrder>('SalesOrder', salesOrderSchema);

export const SALES_ORDER_SER_OPT = {
  money: ['subtotal', 'discount', 'taxTotal', 'grossTotal', 'subsidyAmount', 'total', 'advance'],
  moneyArrays: [{ path: 'items', fields: ['price', 'lineTotal'] }],
};
