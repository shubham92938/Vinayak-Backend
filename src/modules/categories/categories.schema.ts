import { z } from 'zod';
import { patchSchema } from '../../common/validation/patch.js';

export const categoryCreateSchema = z.object({
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(30),
  description: z.string().max(500).optional().default(''),
  status: z.enum(['active', 'inactive']).optional().default('active'),
});

export const categoryUpdateSchema = patchSchema(categoryCreateSchema);

export const categoryQuerySchema = z.object({
  code: z.string().optional(),
});
