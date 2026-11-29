import { ClientSession } from 'mongoose';
import { BaseRepository } from '../../common/repository/base.repository.js';
import { CustomerModel, ICustomer } from './customer.model.js';

export class CustomerRepository extends BaseRepository<ICustomer> {
  constructor() {
    super(CustomerModel);
  }
  async codeExists(firmId: string, code: string, excludeId?: string): Promise<boolean> {
    const filter: any = { firmId, code: code.toUpperCase() };
    if (excludeId) filter._id = { $ne: excludeId };
    return this.exists(firmId, filter);
  }
  /** Atomically adjust a customer's running balance (paise). */
  async adjustBalance(firmId: string, id: string, deltaPaise: number, session?: ClientSession): Promise<void> {
    await this.model.findOneAndUpdate(this.scope(firmId, { _id: id }), { $inc: { currentBalance: deltaPaise } }, { session });
  }
}

export const customerRepository = new CustomerRepository();
