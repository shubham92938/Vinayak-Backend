import { BaseRepository } from '../../common/repository/base.repository.js';
import { FirmModel, IFirm } from './firm.model.js';

export class FirmRepository extends BaseRepository<IFirm> {
  constructor() {
    super(FirmModel);
  }
  async codeExists(code: string, excludeId?: string): Promise<boolean> {
    const filter: any = { code: code.toUpperCase(), isDeleted: false };
    if (excludeId) filter._id = { $ne: excludeId };
    const doc = await this.model.findOne(filter, { _id: 1 });
    return !!doc;
  }
}

export const firmRepository = new FirmRepository();
