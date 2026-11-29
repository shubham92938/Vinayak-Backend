import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseFirmFields } from '../../common/models/base.js';

export type StockMovementType =
  | 'stock_in'
  | 'stock_out'
  | 'adjustment'
  | 'transfer_in'
  | 'transfer_out';

export interface IStockMovement extends Document {
  firmId: string;
  productId: string;
  type: StockMovementType;
  quantity: number;
  beforeQuantity: number;
  afterQuantity: number;
  referenceType?: string;
  referenceId?: string;
  sourceLocation?: string;
  destinationLocation?: string;
  notes?: string;
  performedBy: string;
  movementDate: Date;
  createdBy: string;
  updatedBy: string;
  isDeleted: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const stockMovementSchema = new Schema<IStockMovement>(
  {
    _id: { type: String, default: newId } as any,
    ...baseFirmFields,
    productId: { type: String, required: true, index: true },
    type: { type: String, required: true, index: true },
    quantity: { type: Number, required: true },
    beforeQuantity: { type: Number, default: 0 },
    afterQuantity: { type: Number, default: 0 },
    referenceType: { type: String, default: null },
    referenceId: { type: String, default: null },
    sourceLocation: { type: String, default: null },
    destinationLocation: { type: String, default: null },
    notes: { type: String, default: '' },
    performedBy: { type: String, required: true },
    movementDate: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

stockMovementSchema.index({ firmId: 1, productId: 1, createdAt: -1 });
stockMovementSchema.index({ firmId: 1, type: 1 });

export const StockMovementModel: Model<IStockMovement> =
  mongoose.models.StockMovement || mongoose.model<IStockMovement>('StockMovement', stockMovementSchema);
