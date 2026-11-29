import { ClientSession } from 'mongoose';
import { BaseRepository } from '../../common/repository/base.repository.js';
import { ProductModel, IProduct } from './product.model.js';

export class ProductRepository extends BaseRepository<IProduct> {
  constructor() {
    super(ProductModel);
  }

  async codeExists(firmId: string, code: string, excludeId?: string): Promise<boolean> {
    const filter: any = { firmId, code: code.toUpperCase() };
    if (excludeId) filter._id = { $ne: excludeId };
    return this.exists(firmId, filter);
  }

  /**
   * Atomically change stock by `delta`. When `guardNegative` is set the update
   * only matches if enough stock exists, so concurrent sales can never
   * oversell. Returns the product *after* the change, or null when the guard
   * fails (or the product is not in this firm).
   */
  async incrementStock(firmId: string, id: string, delta: number, session?: ClientSession, guardNegative = true): Promise<IProduct | null> {
    const filter: Record<string, any> = this.scope(firmId, { _id: id });
    if (guardNegative && delta < 0) filter.quantity = { $gte: -delta };
    return this.model.findOneAndUpdate(filter, { $inc: { quantity: delta }, $set: { updatedAt: new Date() } }, { new: true, session }) as any;
  }

  /** Atomically set a product's stock to a known value (adjustments only). */
  async setStock(firmId: string, id: string, quantity: number, session?: ClientSession): Promise<void> {
    await this.model.findOneAndUpdate(
      this.scope(firmId, { _id: id }),
      { $set: { quantity, updatedAt: new Date() } },
      { session },
    );
  }
}

export const productRepository = new ProductRepository();
