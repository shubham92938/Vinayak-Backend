import { z } from 'zod';
import type { Request } from 'express';

export interface ListQuery {
  page: number;
  pageSize: number;
  search?: string;
  sortBy?: string;
  sortOrder: 1 | -1;
  status?: string;
  fromDate?: Date;
  toDate?: Date;
  categoryId?: string;
  customerId?: string;
  vendorId?: string;
  productId?: string;
  userId?: string;
}

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  search: z.string().trim().max(200).optional(),
  sortBy: z.string().trim().max(50).optional(),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  status: z.string().trim().max(50).optional(),
  fromDate: z.string().optional(),
  toDate: z.string().optional(),
  categoryId: z.string().optional(),
  customerId: z.string().optional(),
  vendorId: z.string().optional(),
  productId: z.string().optional(),
  userId: z.string().optional(),
});

/**
 * Parse and validate list query parameters. Only known keys are accepted,
 * preventing arbitrary filter injection.
 */
export function parseListQuery(req: Request): ListQuery {
  const result = querySchema.safeParse(req.query);
  if (!result.success) {
    // Fall back to defaults; invalid params are ignored rather than erroring.
    return {
      page: 1,
      pageSize: 20,
      sortOrder: -1,
      search: undefined,
      sortBy: undefined,
      status: undefined,
      fromDate: undefined,
      toDate: undefined,
      categoryId: undefined,
      customerId: undefined,
      vendorId: undefined,
      productId: undefined,
      userId: undefined,
    };
  }
  const data = result.data;
  return {
    page: data.page,
    pageSize: data.pageSize,
    search: data.search,
    sortBy: data.sortBy,
    sortOrder: data.sortOrder === 'asc' ? 1 : -1,
    status: data.status,
    fromDate: data.fromDate ? new Date(data.fromDate) : undefined,
    toDate: data.toDate ? new Date(data.toDate) : undefined,
    categoryId: data.categoryId,
    customerId: data.customerId,
    vendorId: data.vendorId,
    productId: data.productId,
    userId: data.userId,
  };
}

/**
 * Build a MongoDB sort object from user input against an allowlist of fields.
 * Any field not in the allowlist is ignored (defaults to createdAt desc).
 */
export function buildSort(
  sortBy: string | undefined,
  sortOrder: 1 | -1,
  allowlist: Record<string, 1>,
  defaultSort: Record<string, 1 | -1> = { createdAt: -1 },
): Record<string, 1 | -1> {
  if (sortBy && allowlist[sortBy]) {
    return { [sortBy]: sortOrder };
  }
  return defaultSort;
}

/** Build a case-insensitive search regex safely (no ReDoS / injection). */
export function searchRegex(search?: string): RegExp | undefined {
  if (!search) return undefined;
  const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(escaped, 'i');
}

export function paginationMeta(page: number, pageSize: number, total: number) {
  return {
    page,
    pageSize,
    total,
    totalPages: pageSize > 0 ? Math.ceil(total / pageSize) || 1 : 1,
  };
}

export interface DateRange {
  fromDate?: Date;
  toDate?: Date;
}

/** Build a date filter for a given field name. */
export function dateFilter(range: DateRange, field = 'createdAt'): Record<string, unknown> {
  const filter: Record<string, unknown> = {};
  const cond: Record<string, unknown> = {};
  if (range.fromDate) cond.$gte = range.fromDate;
  if (range.toDate) {
    const end = new Date(range.toDate);
    end.setHours(23, 59, 59, 999);
    cond.$lte = end;
  }
  if (Object.keys(cond).length) filter[field] = cond;
  return filter;
}
