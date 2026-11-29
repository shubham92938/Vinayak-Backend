import { ClientSession } from 'mongoose';
import { BaseRepository } from '../../common/repository/base.repository.js';
import { StockMovementModel, IStockMovement } from './inventory.model.js';
import { productRepository } from '../products/product.repository.js';

export class StockMovementRepository extends BaseRepository<IStockMovement> {
  constructor() {
    super(StockMovementModel);
  }

  async listByProduct(firmId: string, productId: string, limit = 50): Promise<IStockMovement[]> {
    return this.model
      .find(this.scope(firmId, { productId }))
      .sort({ createdAt: -1 })
      .limit(limit) as any;
  }
}

export const stockMovementRepository = new StockMovementRepository();

export { productRepository };
