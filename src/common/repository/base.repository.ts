import mongoose, { ClientSession, Model, Document } from 'mongoose';
import { ListQuery, buildSort, searchRegex, dateFilter } from '../pagination/index.js';
import { toId } from '../utils/id.js';

export interface ListParams {
  firmId: string;
  query: ListQuery;
  extraFilter?: Record<string, any>;
  searchFields?: string[];
  sortAllowlist?: Record<string, 1>;
  defaultSort?: Record<string, 1 | -1>;
  session?: ClientSession;
  includeDeleted?: boolean;
  /** document date field used for fromDate/toDate (default createdAt) */
  dateField?: string;
}

/**
 * Generic, firm-scoped CRUD repository. Every query is automatically
 * scoped by `firmId` and excludes soft-deleted documents unless requested.
 * Designed to prevent accidental cross-firm data leakage.
 */
export class BaseRepository<T extends Document> {
  constructor(protected model: Model<T>) {}

  protected scope(firmId: string, extra: Record<string, any> = {}, includeDeleted = false) {
    const filter: Record<string, any> = { firmId, ...extra };
    if (!includeDeleted) filter.isDeleted = false;
    return filter;
  }

  async list(p: ListParams): Promise<{ items: T[]; total: number }> {
    const filter: Record<string, any> = this.scope(p.firmId, p.extraFilter || {}, p.includeDeleted);
    const q = p.query;

    if (q.status) filter.status = q.status;
    if (q.categoryId) filter.categoryId = q.categoryId;
    if (q.customerId) filter.customerId = q.customerId;
    if (q.vendorId) filter.vendorId = q.vendorId;
    if (q.productId) filter.productId = q.productId;
    if (q.userId) filter.userId = q.userId;

    const search = searchRegex(q.search);
    if (search && p.searchFields?.length) {
      filter.$or = p.searchFields.map((f) => ({ [f]: search }));
    }

    const dateField = p.dateField ?? 'createdAt';
    if (!(dateField in filter)) Object.assign(filter, dateFilter({ fromDate: q.fromDate, toDate: q.toDate }, dateField));

    const total = await this.model.countDocuments(filter, { session: p.session });
    const sort = buildSort(q.sortBy, q.sortOrder, p.sortAllowlist || {}, p.defaultSort);
    const items = await this.model
      .find(filter, null, { session: p.session })
      .sort(sort)
      .skip((q.page - 1) * q.pageSize)
      .limit(q.pageSize);
    return { items, total };
  }

  async findById(firmId: string, id: string, session?: ClientSession, includeDeleted = false): Promise<T | null> {
    return this.model.findOne(this.scope(firmId, { _id: id }, includeDeleted), null, { session }) as any;
  }

  async findOne(firmId: string, filter: Record<string, any>, session?: ClientSession): Promise<T | null> {
    return this.model.findOne(this.scope(firmId, filter), null, { session }) as any;
  }

  async exists(firmId: string, filter: Record<string, any>, session?: ClientSession): Promise<boolean> {
    const doc = await this.model.findOne(this.scope(firmId, filter), { _id: 1 }, { session });
    return !!doc;
  }

  async createFirm(data: Record<string, any>, session?: ClientSession): Promise<T> {
    const doc = new this.model(data);
    await doc.save({ session });
    return doc;
  }

  async update(firmId: string, id: string, update: Record<string, any>, session?: ClientSession): Promise<T | null> {
    return this.model.findOneAndUpdate(
      this.scope(firmId, { _id: id }),
      { $set: { ...update, updatedAt: new Date() } },
      { new: true, session },
    ) as any;
  }

  async softDelete(firmId: string, id: string, session?: ClientSession): Promise<boolean> {
    const res = await this.model.findOneAndUpdate(
      this.scope(firmId, { _id: id }),
      { $set: { isDeleted: true, deletedAt: new Date(), updatedAt: new Date() } },
      { session },
    );
    return !!res;
  }

  async hardDelete(firmId: string, id: string, session?: ClientSession): Promise<boolean> {
    const res = await this.model.findOneAndDelete(this.scope(firmId, { _id: id }), { session });
    return !!res;
  }

  async count(firmId: string, filter: Record<string, any> = {}, session?: ClientSession): Promise<number> {
    return this.model.countDocuments(this.scope(firmId, filter), { session });
  }

  get modelRef() {
    return this.model;
  }
}

export function asId(doc: { _id: any } | null | undefined): string {
  return doc ? toId(doc._id) : '';
}

export type { ClientSession };
export { mongoose };
