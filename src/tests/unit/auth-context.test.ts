import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { UserModel } from '../../modules/users/user.model.js';
import { userRepository } from '../../modules/users/user.repository.js';
import { getUserAuthContext } from '../../modules/users/user.service.js';
import { userAuthCache } from '../../modules/users/auth-cache.js';

const makeDoc = (status = 'active') =>
  new UserModel({
    _id: 'user-x',
    name: 'X',
    email: 'x@example.com',
    passwordHash: 'h',
    role: 'manager',
    status,
    firmId: 'f1',
    firmAccessIds: ['f1'],
    permissions: ['Products:view:all'],
    firmPermissions: { f1: ['Sales:view:own'] },
  });

describe('getUserAuthContext', () => {
  let spy: any;
  beforeEach(() => {
    spy = vi.spyOn(userRepository, 'findByIdWithSecret').mockResolvedValue(makeDoc() as any);
  });
  afterEach(() => {
    spy.mockRestore();
    userAuthCache.setTtl(0);
  });

  it('returns a plain, independent copy (works with Mongoose arrays)', async () => {
    const a = await getUserAuthContext('user-x');
    expect(a.permissions).toEqual(['Products:view:all']);
    expect(a.firmPermissions).toEqual({ f1: ['Sales:view:own'] });
    a.permissions.push('mutated');
    const b = await getUserAuthContext('user-x');
    expect(b.permissions).toEqual(['Products:view:all']);
  });

  it('hits the database once while cached and still enforces status', async () => {
    userAuthCache.setTtl(30_000);
    await getUserAuthContext('user-x');
    await getUserAuthContext('user-x');
    expect(spy).toHaveBeenCalledTimes(1);

    userAuthCache.clear();
    spy.mockResolvedValue(makeDoc('suspended') as any);
    await expect(getUserAuthContext('user-x')).rejects.toMatchObject({ code: 'AUTHENTICATION_REQUIRED' });
  });
});
