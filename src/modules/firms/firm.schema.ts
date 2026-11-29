import { z } from 'zod';
import { patchSchema } from '../../common/validation/patch.js';

export const firmCreateSchema = z.object({
  name: z.string().min(1).max(160),
  code: z.string().min(1).max(20),
  legalName: z.string().max(200).optional().default(''),
  entity: z.string().max(80).optional().default('Proprietorship'),
  businessType: z.string().max(80).optional().default(''),
  address: z.string().max(500).optional().default(''),
  city: z.string().max(80).optional().default(''),
  state: z.string().max(80).optional().default(''),
  pincode: z.string().max(20).optional().default(''),
  gstin: z.string().max(30).optional().default(''),
  phone: z.string().max(30).optional().default(''),
  email: z.string().email().or(z.literal('')).optional().default(''),
  status: z.enum(['active', 'inactive']).optional().default('active'),
  financialYear: z.string().max(20).optional().default(''),
  settings: z.record(z.string(), z.any()).optional().default({}),
  numberingSettings: z.record(z.string(), z.any()).optional().default({}),
});

export const firmUpdateSchema = patchSchema(firmCreateSchema);
