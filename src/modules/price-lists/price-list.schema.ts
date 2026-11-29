import { z } from 'zod';
import { patchSchema } from '../../common/validation/patch.js';
import { toPaise } from '../../common/money/index.js';

const itemSchema = z.object({
  productId: z.string().min(1),
  price: z.number().min(0).optional().default(0),
  discount: z.number().min(0).optional().default(0),
  tax: z.number().min(0).max(100).optional().default(0),
});

export const priceListCreateSchema = z.object({
  name: z.string().min(1).max(160),
  status: z.enum(['active', 'inactive']).optional().default('active'),
  effectiveFrom: z.string().datetime().optional().or(z.string().optional()),
  effectiveTo: z.string().datetime().optional().or(z.string().optional()),
  items: z.array(itemSchema).optional().default([]),
});

export const priceListUpdateSchema = patchSchema(priceListCreateSchema);

/** Convert a price-list body's item money fields to paise for storage. */
export function normalizePriceList(body: any) {
  if (Array.isArray(body.items)) {
    body.items = body.items.map((it: any) => ({
      ...it,
      price: toPaise(it.price),
      discount: toPaise(it.discount),
    }));
  }
  if (body.effectiveFrom) body.effectiveFrom = new Date(body.effectiveFrom);
  if (body.effectiveTo) body.effectiveTo = new Date(body.effectiveTo);
  return body;
}
