import { AppError } from '../../common/http/errors.js';
import { AuthUser, defaultPermissionsForRole, Role } from '../../common/permissions/index.js';
import { toId } from '../../common/utils/id.js';
import { IUser } from './user.model.js';
import { userRepository } from './user.repository.js';
import { hashPassword } from '../auth/services/password.service.js';
import { ROLES } from '../../common/permissions/index.js';
import { userAuthCache } from './auth-cache.js';

/** Map a User document into the security context attached to requests. */
export function toAuthUser(doc: IUser): AuthUser {
  const basePermissions = doc.permissions && doc.permissions.length
    ? doc.permissions
    : defaultPermissionsForRole(doc.role as any);

  return {
    id: toId(doc._id),
    name: doc.name,
    email: doc.email,
    role: doc.role as AuthUser['role'],
    status: doc.status,
    firmId: doc.firmId,
    firmAccessIds: doc.firmAccessIds ?? [],
    permissions: basePermissions,
    firmPermissions: doc.firmPermissions ?? {},
    dataPermissions: doc.dataPermissions ?? {},
  };
}

/** Load a user by id and build the auth context, enforcing account status. */
export async function getUserAuthContext(userId: string, tokenIssuedAtSec?: number): Promise<AuthUser> {
  let ctx = userAuthCache.get(userId);
  if (!ctx) {
    const doc = await userRepository.findByIdWithSecret(userId);
    if (!doc) {
      throw AppError.authentication('Account not found');
    }
    // JSON round trip turns Mongoose arrays/Mixed values into plain data (cloneable, detached from the doc).
    ctx = { user: JSON.parse(JSON.stringify(toAuthUser(doc))) as AuthUser, status: doc.status, passwordChangedAt: doc.passwordChangedAt ? doc.passwordChangedAt.getTime() : null };
    userAuthCache.set(userId, ctx);
  }
  if (ctx.status !== 'active') {
    throw AppError.authentication('Account is inactive or suspended');
  }
  // Access tokens issued before the last password change are no longer valid.
  if (tokenIssuedAtSec && ctx.passwordChangedAt && tokenIssuedAtSec * 1000 < ctx.passwordChangedAt - 1000) {
    throw AppError.authentication('Session expired, please sign in again');
  }
  // Each request gets its own copy, so nothing can modify the cached entry.
  return structuredClone(ctx.user);
}

/** Compute the firm ids a user can access. */
export function accessibleFirmIds(user: AuthUser): string[] {
  if (user.role === 'super_admin' || user.firmAccessIds.includes('*')) return ['*'];
  const set = new Set<string>();
  if (user.firmId) set.add(user.firmId);
  user.firmAccessIds.forEach((f) => set.add(f));
  return [...set];
}

export interface CreateUserInput {
  name: string;
  email: string;
  password: string;
  role: string;
  firmId: string | null;
  firmAccessIds?: string[];
  permissions?: string[];
  status?: 'active' | 'inactive' | 'suspended';
  createdBy: string;
}

/** Create a user with hashed password and role-default permissions. */
export async function createUser(input: CreateUserInput): Promise<IUser> {
  if (!ROLES.includes(input.role as Role)) {
    throw AppError.validation('Invalid role');
  }
  if (await userRepository.emailExists(input.email)) {
    throw AppError.duplicate('A user with this email already exists');
  }
  const passwordHash = await hashPassword(input.password);
  const permissions = input.permissions && input.permissions.length ? input.permissions : defaultPermissionsForRole(input.role as Role);
  const user = await userRepository['model'].create({
    name: input.name,
    email: input.email.toLowerCase(),
    passwordHash,
    role: input.role,
    status: input.status ?? 'active',
    firmId: input.firmId,
    firmAccessIds: input.firmAccessIds ?? (input.role === 'super_admin' ? ['*'] : input.firmId ? [input.firmId] : []),
    permissions,
    firmPermissions: {},
    dataPermissions: {},
    createdBy: input.createdBy,
    updatedBy: input.createdBy,
  });
  return user as IUser;
}

