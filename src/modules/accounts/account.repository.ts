import { ClientSession } from 'mongoose';
import { BaseRepository } from '../../common/repository/base.repository.js';
import { AccountModel, IAccount } from './account.model.js';

export class AccountRepository extends BaseRepository<IAccount> {
  constructor() {
    super(AccountModel);
  }

  /** Atomically adjust an account's running balance (signed paise). */
  async adjustBalance(firmId: string, id: string, deltaPaise: number, session?: ClientSession): Promise<void> {
    await this.model.findOneAndUpdate(this.scope(firmId, { _id: id }), { $inc: { currentBalance: deltaPaise } }, { session });
  }

  async getBalance(firmId: string, id: string, session?: ClientSession): Promise<number> {
    const doc = await this.model.findOne(this.scope(firmId, { _id: id }), { currentBalance: 1 }, { session });
    return doc?.currentBalance ?? 0;
  }
}

export const accountRepository = new AccountRepository();
