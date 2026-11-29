import { z } from 'zod';
import { patchSchema } from '../../common/validation/patch.js';

export const productCreateSchema = z.object({
  name: z.string().min(1).max(160),
  code: z.string().min(1).max(30),
  categoryId: z.string().nullable().optional(),
  unit: z.string().max(20).optional().default('pcs'),
  quantity: z.number().min(0).optional().default(0),
  minStock: z.number().min(0).optional().default(0),
  buyingPrice: z.number().min(0).optional().default(0),
  sellingPrice: z.number().min(0).optional().default(0),
  mrp: z.number().min(0).optional().default(0),
  status: z.enum(['active', 'inactive']).optional().default('active'),
  stockTracking: z.boolean().optional().default(true),
  description: z.string().max(2000).optional().default(''),
  notes: z.string().max(2000).optional().default(''),
});

export const productUpdateSchema = patchSchema(productCreateSchema, ['quantity']);

export const productQuerySchema = z.object({
  categoryId: z.string().optional(),
  stockTracking: z.enum(['true', 'false']).optional(),
  lowStock: z.enum(['true', 'false']).optional(),
});
