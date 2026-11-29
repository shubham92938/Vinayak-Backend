import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { ok, noContent } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { AppError } from '../../common/http/errors.js';
import { AuthUser, isSuperAdmin, parsePermission, MODULES, defaultPermissionsForRole, Role } from '../../common/permissions/index.js';
import { userRepository } from './user.repository.js';
import { accessibleFirmIds, createUser } from './user.service.js';
import { UserModel, IUser } from './user.model.js';
import { resolveImageUrl } from '../uploads/upload.service.js';
import { recordAudit } from '../audit/audit.service.js';
import { createUserSchema, updateUserSchema, userStatusSchema, userPermissionsSchema } from './user.schema.js';

async function shapeUser(u: any) {
  const data = serialize(u, { nestedDocuments: ['avatar'] });
  delete data.passwordHash;
  delete data.resetPasswordToken;
  delete data.resetPasswordExpires;
  delete data.emailVerificationToken;
  data.avatar = data.avatar ? { ...data.avatar, url: await resolveImageUrl(data.avatar) } : null;
  return data;
}

/** Firms the target user can access. */
function targetFirms(u: IUser): string[] {
  if (u.role === 'super_admin' || u.firmAccessIds?.includes('*')) return ['*'];
  return [...new Set([u.firmId, ...(u.firmAccessIds ?? [])].filter(Boolean) as string[])];
}

/** True when the target user is a member of the firm in context. */
function isMember(u: IUser, firmId: string): boolean {
  const firms = targetFirms(u);
  return firms.includes('*') || firms.includes(firmId);
}

/**
 * Validate a requested firm-access list. Non-super-admins can only grant
 * access to firms they themselves can access, and can never grant '*'.
 */
function assertGrantableFirms(actor: AuthUser, firmIds: string[]) {
  if (isSuperAdmin(actor)) return;
  const mine = accessibleFirmIds(actor);
  if (mine.includes('*')) return;
  for (const id of firmIds) {
    if (id === '*' || !mine.includes(id)) throw AppError.forbidden('You cannot grant access to that firm');
  }
}

function assertGrantableRole(actor: AuthUser, role?: string) {
  if (role === 'super_admin' && !isSuperAdmin(actor)) throw AppError.forbidden('Only a super admin can assign the super_admin role');
}

function assertValidPermissions(perms: string[]) {
  for (const p of perms) {
    const parsed = parsePermission(p);
    if (!parsed || !(MODULES as readonly string[]).includes(parsed.module) || !['own', 'all'].includes(parsed.scope)) {
      throw AppError.validation(`Invalid permission: ${p}`);
    }
  }
}

/**
 * Load a user that the actor may manage within the current firm.
 * Users outside the firm are reported as not found (no existence leak);
 * super admins can only be managed by super admins.
 */
async function loadManagedUser(req: Request, opts: { allowSelf?: boolean } = {}): Promise<IUser> {
  const user = await UserModel.findOne({ _id: req.params.userId, isDeleted: false });
  if (!user || !isMember(user, req.firmId!)) throw AppError.notFound('User not found');
  if (user.role === 'super_admin' && !isSuperAdmin(req.user!)) throw AppError.forbidden('Only a super admin can manage a super admin');
  if (!opts.allowSelf && String(user._id) === req.user!.id) throw AppError.forbidden('You cannot perform this action on your own account');
  // Changing a user's global settings must not affect firms the actor cannot manage.
  if (!isSuperAdmin(req.user!)) {
    const firms = targetFirms(user);
    const mine = accessibleFirmIds(req.user!);
    if (!mine.includes('*') && firms.some((f) => f === '*' || !mine.includes(f))) {
      throw AppError.forbidden('This user also belongs to firms you cannot manage');
    }
  }
  return user;
}

const router = Router({ mergeParams: true });

router.get(
  '/',
  requireModulePermission('Users & Permissions', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const users = await userRepository.listByFirm(req.firmId!);
    ok(res, await Promise.all(users.map(shapeUser)));
  }),
);

router.post(
  '/',
  requireModulePermission('Users & Permissions', 'create'),
  validateRequest({ body: createUserSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    assertGrantableRole(actor, req.body.role);
    const firmAccessIds: string[] =
      req.body.role === 'super_admin' ? ['*'] : [...new Set([req.firmId!, ...(req.body.firmAccessIds ?? [])])];
    assertGrantableFirms(actor, firmAccessIds);
    if (req.body.permissions) assertValidPermissions(req.body.permissions);
    const user = await createUser({
      name: req.body.name,
      email: req.body.email,
      password: req.body.password,
      role: req.body.role,
      status: req.body.status,
      permissions: req.body.permissions,
      firmId: req.body.role === 'super_admin' ? null : req.firmId!,
      firmAccessIds,
      createdBy: actor.id,
    });
    await recordAudit({ firmId: req.firmId!, user: actor, action: 'create', module: 'Users & Permissions', entityType: 'user', entityId: String(user._id), after: { email: user.email, role: user.role }, req });
    ok(res, await shapeUser(user), 201);
  }),
);

router.get(
  '/:userId',
  requireModulePermission('Users & Permissions', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const user = await UserModel.findOne({ _id: req.params.userId, isDeleted: false });
    if (!user || !isMember(user, req.firmId!)) throw AppError.notFound('User not found');
    ok(res, await shapeUser(user));
  }),
);

router.patch(
  '/:userId',
  requireModulePermission('Users & Permissions', 'edit'),
  validateRequest({ body: updateUserSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    const user = await loadManagedUser(req, { allowSelf: true });
    const isSelf = String(user._id) === actor.id;
    const patch: Record<string, any> = {};
    if (req.body.name !== undefined) patch.name = req.body.name;
    if (req.body.email !== undefined) patch.email = req.body.email.toLowerCase();
    if (req.body.role !== undefined && req.body.role !== user.role) {
      if (isSelf) throw AppError.forbidden('You cannot change your own role');
      if (user.role === 'super_admin') throw AppError.forbidden('Cannot downgrade a super admin');
      assertGrantableRole(actor, req.body.role);
      patch.role = req.body.role;
      if (req.body.permissions === undefined) patch.permissions = defaultPermissionsForRole(req.body.role as Role);
      if (req.body.role === 'super_admin') {
        patch.firmAccessIds = ['*'];
        patch.firmId = null;
      }
    }
    if (req.body.firmAccessIds !== undefined && patch.role !== 'super_admin') {
      if (isSelf && !isSuperAdmin(actor)) throw AppError.forbidden('You cannot change your own firm access');
      assertGrantableFirms(actor, req.body.firmAccessIds);
      patch.firmAccessIds = [...new Set(req.body.firmAccessIds as string[])];
    }
    if (req.body.permissions !== undefined) {
      if (isSelf && !isSuperAdmin(actor)) throw AppError.forbidden('You cannot change your own permissions');
      assertValidPermissions(req.body.permissions);
      patch.permissions = req.body.permissions;
    }
    if (req.body.status !== undefined) {
      if (isSelf) throw AppError.forbidden('You cannot change your own status');
      patch.status = req.body.status;
    }
    patch.updatedBy = actor.id;
    const updated = await UserModel.findOneAndUpdate({ _id: user._id }, { $set: patch }, { new: true });
    await recordAudit({ firmId: req.firmId!, user: actor, action: 'update', module: 'Users & Permissions', entityType: 'user', entityId: String(user._id), before: { role: user.role, status: user.status, firmAccessIds: user.firmAccessIds }, after: { role: updated?.role, status: updated?.status, firmAccessIds: updated?.firmAccessIds }, req });
    ok(res, await shapeUser(updated));
  }),
);

router.patch(
  '/:userId/status',
  requireModulePermission('Users & Permissions', 'edit'),
  validateRequest({ body: userStatusSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const user = await loadManagedUser(req);
    const updated = await UserModel.findOneAndUpdate(
      { _id: user._id },
      { $set: { status: req.body.status, updatedBy: req.user!.id } },
      { new: true },
    );
    await recordAudit({ firmId: req.firmId!, user: req.user!, action: 'status_change', module: 'Users & Permissions', entityType: 'user', entityId: String(user._id), before: { status: user.status }, after: { status: req.body.status }, req });
    ok(res, await shapeUser(updated));
  }),
);

router.patch(
  '/:userId/permissions',
  requireModulePermission('Users & Permissions', 'edit'),
  validateRequest({ body: userPermissionsSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const actor = req.user!;
    const user = await loadManagedUser(req);
    assertValidPermissions(req.body.permissions);
    const firmPermissions: Record<string, string[]> = { ...(user.firmPermissions ?? {}) };
    for (const [firmId, perms] of Object.entries((req.body.firmPermissions ?? {}) as Record<string, string[]>)) {
      // Non-super-admins may only set per-firm overrides for the current firm.
      if (!isSuperAdmin(actor) && firmId !== req.firmId) throw AppError.forbidden('You cannot set permissions for another firm');
      assertValidPermissions(perms);
      firmPermissions[firmId] = perms;
    }
    const updated = await UserModel.findOneAndUpdate(
      { _id: user._id },
      { $set: { permissions: req.body.permissions, firmPermissions, updatedBy: actor.id } },
      { new: true },
    );
    await recordAudit({ firmId: req.firmId!, user: actor, action: 'permissions_change', module: 'Users & Permissions', entityType: 'user', entityId: String(user._id), before: { permissions: user.permissions }, after: { permissions: req.body.permissions }, req });
    ok(res, await shapeUser(updated));
  }),
);

router.delete(
  '/:userId',
  requireModulePermission('Users & Permissions', 'delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const user = await loadManagedUser(req);
    if (user.role === 'super_admin') throw AppError.forbidden('Cannot delete a super admin');
    await UserModel.updateOne({ _id: user._id }, { $set: { isDeleted: true, deletedAt: new Date(), status: 'inactive', updatedBy: req.user!.id } });
    await recordAudit({ firmId: req.firmId!, user: req.user!, action: 'delete', module: 'Users & Permissions', entityType: 'user', entityId: String(user._id), before: { email: user.email, role: user.role }, req });
    noContent(res);
  }),
);

export { loadManagedUser, isMember };
export const usersRouter: Router = router;
