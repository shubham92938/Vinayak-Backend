import { z } from 'zod';

export const purchaseItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().positive(),
  price: z.number().min(0).optional(),
  taxPct: z.number().min(0).max(100).optional().default(0),
  discount: z.number().min(0).optional().default(0),
  image: z.string().nullable().optional(),
});

export const createPurchaseSchema = z.object({
  vendorId: z.string().min(1),
  vendorInvoiceNumber: z.string().max(80).optional().default(''),
  items: z.array(purchaseItemSchema).min(1, 'A purchase must contain at least one item'),
  discount: z.number().min(0).optional().default(0),
  advance: z.number().min(0).optional().default(0),
  advanceAccountId: z.string().optional(),
  paymentMode: z.string().max(40).optional().default('Cash'),
  purchaseDate: z.string().datetime().optional().or(z.string().optional()),
  notes: z.string().max(2000).optional().default(''),
});

export const updatePurchaseSchema = z.object({
  notes: z.string().max(2000).optional(),
  paymentMode: z.string().max(40).optional(),
  vendorInvoiceNumber: z.string().max(80).optional(),
});

export const purchasePaymentSchema = z.object({
  accountId: z.string().min(1),
  amount: z.number().positive(),
  paymentDate: z.string().datetime().optional().or(z.string().optional()),
  mode: z.string().max(40).optional().default('Cash'),
  notes: z.string().max(2000).optional().default(''),
});
