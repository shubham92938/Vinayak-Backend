import { ClientSession } from 'mongoose';
import { BaseRepository } from '../../common/repository/base.repository.js';
import { UserModel, IUser } from './user.model.js';

export class UserRepository extends BaseRepository<IUser> {
  constructor() {
    super(UserModel);
  }

  async findByEmail(email: string): Promise<IUser | null> {
    return this.model.findOne({ email: email.toLowerCase(), isDeleted: false }).select('+passwordHash') as any;
  }

  async findByIdWithSecret(id: string): Promise<IUser | null> {
    return this.model.findOne({ _id: id, isDeleted: false }).select('+passwordHash') as any;
  }

  async emailExists(email: string): Promise<boolean> {
    const doc = await this.model.findOne({ email: email.toLowerCase(), isDeleted: false }, { _id: 1 });
    return !!doc;
  }

  /** Users that can operate within a given firm (owner, granted, or super-admin). */
  async listByFirm(firmId: string): Promise<IUser[]> {
    return this.model
      .find({
        isDeleted: false,
        $or: [{ firmId }, { firmAccessIds: firmId }, { firmAccessIds: '*' }, { role: 'super_admin' }],
      })
      .select('-passwordHash')
      .sort({ createdAt: -1 }) as any;
  }

  async countByFirm(firmId: string): Promise<number> {
    return this.model.countDocuments({
      isDeleted: false,
      $or: [{ firmId }, { firmAccessIds: firmId }, { firmAccessIds: '*' }, { role: 'super_admin' }],
    });
  }
}

export const userRepository = new UserRepository();
