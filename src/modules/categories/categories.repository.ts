import { BaseRepository } from '../../common/repository/base.repository.js';
import { CategoryModel, ICategory } from './categories.model.js';

export class CategoryRepository extends BaseRepository<ICategory> {
  constructor() {
    super(CategoryModel);
  }
  async codeExists(firmId: string, code: string, excludeId?: string): Promise<boolean> {
    const filter: any = { firmId, code: code.toUpperCase() };
    if (excludeId) filter._id = { $ne: excludeId };
    return this.exists(firmId, filter);
  }
}

export const categoryRepository = new CategoryRepository();
