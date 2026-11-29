import { describe, it, expect } from 'vitest';
import { hasPermission, hasFirmAccess, dataScopeFor, defaultPermissionsForRole, AuthUser, ROLES } from '../../common/permissions/index.js';

const user = (over: Partial<AuthUser>): AuthUser => ({
  id: 'u', name: 'U', email: 'u@x', role: 'viewer', status: 'active', firmId: 'f1', firmAccessIds: ['f1'],
  permissions: [], firmPermissions: {}, dataPermissions: {}, ...over,
});

describe('permissions', () => {
  it('super admin can do everything in any firm', () => {
    const sa = user({ role: 'super_admin', firmId: null, firmAccessIds: ['*'] });
    expect(hasFirmAccess(sa, 'anything')).toBe(true);
    expect(hasPermission(sa, 'x', { module: 'Sales', action: 'delete' })).toBe(true);
  });

  it('firm access is limited to assigned firms', () => {
    const u = user({ firmId: 'f1', firmAccessIds: ['f1', 'f2'] });
    expect(hasFirmAccess(u, 'f1')).toBe(true);
    expect(hasFirmAccess(u, 'f2')).toBe(true);
    expect(hasFirmAccess(u, 'f3')).toBe(false);
  });

  it('viewer can view but not create', () => {
    const v = user({ permissions: defaultPermissionsForRole('viewer') });
    expect(hasPermission(v, 'f1', { module: 'Sales', action: 'view' })).toBe(true);
    expect(hasPermission(v, 'f1', { module: 'Sales', action: 'create' })).toBe(false);
  });

  it("'all' scope implies 'own'; 'own' does not imply 'all'", () => {
    const u = user({ permissions: ['Sales:create:own', 'Sales:view:all'] });
    expect(dataScopeFor(u, 'f1', 'Sales', 'view')).toBe('all');
    expect(dataScopeFor(u, 'f1', 'Sales', 'create')).toBe('own');
    expect(hasPermission(u, 'f1', { module: 'Sales', action: 'view', scope: 'own' })).toBe(true);
    expect(hasPermission(u, 'f1', { module: 'Sales', action: 'create', scope: 'all' })).toBe(false);
  });

  it('per-firm overrides only apply to that firm', () => {
    const u = user({ firmAccessIds: ['f1', 'f2'], firmPermissions: { f2: ['Expenses:create:all'] } });
    expect(hasPermission(u, 'f2', { module: 'Expenses', action: 'create' })).toBe(true);
    expect(hasPermission(u, 'f1', { module: 'Expenses', action: 'create' })).toBe(false);
  });

  it('every role has a default permission set; manager cannot manage users', () => {
    for (const r of ROLES) expect(Array.isArray(defaultPermissionsForRole(r))).toBe(true);
    const m = user({ role: 'manager', permissions: defaultPermissionsForRole('manager') });
    expect(hasPermission(m, 'f1', { module: 'Users & Permissions', action: 'view' })).toBe(false);
    expect(hasPermission(m, 'f1', { module: 'Vendors', action: 'create' })).toBe(true);
  });
});

describe('viewer defaults', () => {
  it('cannot see the user directory', () => {
    const v: AuthUser = {
      id: 'v', name: 'V', email: 'v@x', role: 'viewer', status: 'active', firmId: 'f1', firmAccessIds: ['f1'],
      permissions: defaultPermissionsForRole('viewer'), firmPermissions: {}, dataPermissions: {},
    };
    expect(hasPermission(v, 'f1', { module: 'Users & Permissions', action: 'view' })).toBe(false);
    expect(hasPermission(v, 'f1', { module: 'Reports', action: 'view' })).toBe(true);
  });
});
