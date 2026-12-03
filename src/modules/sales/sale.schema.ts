import { z } from 'zod';

export const saleItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().positive(),
  price: z.number().min(0).optional(),
  taxPct: z.number().min(0).max(100).optional().default(0),
  discount: z.number().min(0).optional().default(0),
});

export const createSaleSchema = z.object({
  customerId: z.string().min(1),
  type: z.enum(['Invoice', 'Challan']).optional().default('Invoice'),
  items: z.array(saleItemSchema).min(1, 'A sale must contain at least one item'),
  discount: z.number().min(0).optional().default(0),
  advance: z.number().min(0).optional().default(0),
  advanceAccountId: z.string().optional(),
  paymentMode: z.string().max(40).optional().default('Cash'),
  buyerType: z.string().max(40).optional().default('Customer'),
  saleType: z.string().max(40).optional().default('Retail'),
  notes: z.string().max(2000).optional().default(''),
  saleDate: z.string().datetime().optional().or(z.string().optional()),
  documentNumber: z.string().max(60).optional(),
  // Farmer subsidy (official fields). The server computes the amount from the
  // rate unless an explicit amount is supplied; it is clamped to the gross bill.
  farmerType: z.enum(['Small Farmer', 'Big Farmer']).optional(),
  subsidyRate: z.number().min(0).max(100).optional(),
  subsidyAmount: z.number().min(0).optional(),
});

export const updateSaleSchema = z.object({
  notes: z.string().max(2000).optional(),
  paymentMode: z.string().max(40).optional(),
  buyerType: z.string().max(40).optional(),
  saleType: z.string().max(40).optional(),
  // status is derived server-side (payments / cancel endpoint) and is not patchable.
});

export const salePaymentSchema = z.object({
  accountId: z.string().min(1),
  amount: z.number().positive(),
  paymentDate: z.string().datetime().optional().or(z.string().optional()),
  mode: z.string().max(40).optional().default('Cash'),
  notes: z.string().max(2000).optional().default(''),
});
