import { z } from 'zod';
import { ROLES } from '../../common/permissions/index.js';

export const createUserSchema = z.object({
  name: z.string().min(1).max(160),
  email: z.string().email(),
  password: z.string().min(6).max(200),
  role: z.enum(ROLES as unknown as [string, ...string[]]),
  firmAccessIds: z.array(z.string()).optional(),
  permissions: z.array(z.string()).optional(),
  status: z.enum(['active', 'inactive', 'suspended']).optional().default('active'),
});

export const updateUserSchema = z.object({
  name: z.string().min(1).max(160).optional(),
  email: z.string().email().optional(),
  role: z.enum(ROLES as unknown as [string, ...string[]]).optional(),
  firmAccessIds: z.array(z.string()).optional(),
  permissions: z.array(z.string()).optional(),
  status: z.enum(['active', 'inactive', 'suspended']).optional(),
});

export const userStatusSchema = z.object({
  status: z.enum(['active', 'inactive', 'suspended']),
});

export const userPermissionsSchema = z.object({
  permissions: z.array(z.string()),
  firmPermissions: z.record(z.string(), z.array(z.string())).optional(),
});
