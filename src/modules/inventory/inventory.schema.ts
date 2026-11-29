import { z } from 'zod';

const productRef = z.object({
  productId: z.string().min(1),
  quantity: z.number().positive(),
  notes: z.string().max(500).optional(),
  referenceType: z.string().optional(),
  referenceId: z.string().optional(),
  movementDate: z.string().datetime().optional().or(z.string().optional()),
});

export const stockInSchema = productRef;
export const stockOutSchema = productRef;

export const adjustmentSchema = z.object({
  productId: z.string().min(1),
  newQuantity: z.number().min(0),
  reason: z.string().max(500).optional(),
  movementDate: z.string().datetime().optional().or(z.string().optional()),
});

export const transferSchema = z.object({
  fromProductId: z.string().min(1),
  toProductId: z.string().min(1),
  quantity: z.number().positive(),
  notes: z.string().max(500).optional(),
  movementDate: z.string().datetime().optional().or(z.string().optional()),
});

export const stockMovementQuerySchema = z.object({
  productId: z.string().optional(),
  type: z.enum(['stock_in', 'stock_out', 'adjustment', 'transfer_in', 'transfer_out']).optional(),
});
