import { BaseRepository } from '../../common/repository/base.repository.js';
import { FirmModel, IFirm } from './firm.model.js';

export class FirmRepository extends BaseRepository<IFirm> {
  constructor() {
    super(FirmModel);
  }

  /**
   * Firms are the tenant root and have no `firmId` field, so the base
   * firm-scoped filter would never match. Callers pass the firm's own id as
   * both `firmId` and `id`; only `_id` (plus soft-delete) is used.
   */
  protected override scope(_firmId: string, extra: Record<string, any> = {}, includeDeleted = false) {
    const filter: Record<string, any> = { ...extra };
    if (!includeDeleted) filter.isDeleted = false;
    return filter;
  }
  async codeExists(code: string, excludeId?: string): Promise<boolean> {
    const filter: any = { code: code.toUpperCase(), isDeleted: false };
    if (excludeId) filter._id = { $ne: excludeId };
    const doc = await this.model.findOne(filter, { _id: 1 });
    return !!doc;
  }
}

export const firmRepository = new FirmRepository();
