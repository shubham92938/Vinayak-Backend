import { z } from 'zod';
import { patchSchema } from '../../common/validation/patch.js';

export const vendorCreateSchema = z.object({
  code: z.string().min(1).max(30),
  name: z.string().min(1).max(160),
  contactPerson: z.string().max(120).optional().default(''),
  phone: z.string().max(30).optional().default(''),
  email: z.string().email().or(z.literal('')).optional().default(''),
  address: z.string().max(500).optional().default(''),
  gstin: z.string().max(30).optional().default(''),
  openingBalance: z.number().min(0).optional().default(0),
  status: z.enum(['active', 'inactive']).optional().default('active'),
  notes: z.string().max(2000).optional().default(''),
});

export const vendorUpdateSchema = patchSchema(vendorCreateSchema);
