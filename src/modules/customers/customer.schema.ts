import { z } from 'zod';
import { patchSchema } from '../../common/validation/patch.js';

export const customerCreateSchema = z.object({
  code: z.string().min(1).max(30),
  name: z.string().min(1).max(160),
  customerType: z.string().max(60).optional().default('Retail'),
  type: z.string().max(60).optional().default('customer'),
  contactPerson: z.string().max(120).optional().default(''),
  phone: z.string().max(30).optional().default(''),
  email: z.string().email().or(z.literal('')).optional().default(''),
  address: z.string().max(500).optional().default(''),
  city: z.string().max(80).optional().default(''),
  state: z.string().max(80).optional().default(''),
  pincode: z.string().max(20).optional().default(''),
  gstin: z.string().max(30).optional().default(''),
  openingBalance: z.number().min(0).optional().default(0),
  creditLimit: z.number().min(0).optional().default(0),
  status: z.enum(['active', 'inactive']).optional().default('active'),
  notes: z.string().max(2000).optional().default(''),
});

export const customerUpdateSchema = patchSchema(customerCreateSchema);

export const customerQuerySchema = z.object({
  city: z.string().optional(),
  customerType: z.string().optional(),
});
