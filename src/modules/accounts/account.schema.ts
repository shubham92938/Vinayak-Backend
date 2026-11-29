import { z } from 'zod';
import { patchSchema } from '../../common/validation/patch.js';

export const accountCreateSchema = z.object({
  name: z.string().min(1).max(120),
  type: z.string().max(60).optional().default('Cash'),
  openingBalance: z.number().min(0).optional().default(0),
  status: z.enum(['active', 'inactive']).optional().default('active'),
  accountNumber: z.string().max(60).optional().default(''),
  bankName: z.string().max(120).optional().default(''),
  notes: z.string().max(2000).optional().default(''),
});

export const accountUpdateSchema = patchSchema(accountCreateSchema);
