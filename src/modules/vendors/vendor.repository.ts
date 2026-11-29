import { ClientSession } from 'mongoose';
import { BaseRepository } from '../../common/repository/base.repository.js';
import { VendorModel, IVendor } from './vendor.model.js';

export class VendorRepository extends BaseRepository<IVendor> {
  constructor() {
    super(VendorModel);
  }
  async codeExists(firmId: string, code: string, excludeId?: string): Promise<boolean> {
    const filter: any = { firmId, code: code.toUpperCase() };
    if (excludeId) filter._id = { $ne: excludeId };
    return this.exists(firmId, filter);
  }
  async adjustBalance(firmId: string, id: string, deltaPaise: number, session?: ClientSession): Promise<void> {
    await this.model.findOneAndUpdate(this.scope(firmId, { _id: id }), { $inc: { currentBalance: deltaPaise } }, { session });
  }
}

export const vendorRepository = new VendorRepository();
