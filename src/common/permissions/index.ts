/**
 * Roles, permission modules, actions and scopes, plus helpers for
 * role-based and permission-based access control with per-firm overrides.
 *
 * A permission is encoded as a string: `${module}:${action}:${scope}`.
 *   module  – one of MODULES
 *   action  – one of ACTIONS (view/create/edit/delete/export/approve)
 *   scope   – 'own' | 'all'
 *
 * Scopes:
 *   - 'own' means only records the user created.
 *   - 'all' means every record in an accessible firm.
 * Having `${module}:${action}:all` implicitly grants the 'own' scope too.
 */

export const ROLES = [
  'super_admin',
  'firm_admin',
  'manager',
  'accountant',
  'sales_staff',
  'purchase_staff',
  'inventory_staff',
  'viewer',
] as const;
export type Role = (typeof ROLES)[number];

export const MODULES = [
  'Dashboard',
  'Firms',
  'Users & Permissions',
  'Products',
  'Categories',
  'Price List',
  'Customers',
  'Vendors',
  'Sales',
  'Sales Orders',
  'Purchases',
  'Purchase Orders',
  'Quotations',
  'Inventory',
  'Transactions',
  'Balance',
  'Expenses',
  'Payment In',
  'Payment Out',
  'Fund Transfers',
  'Profit & Loss',
  'Reports',
  'Notifications',
  'Settings',
] as const;
export type ModuleName = (typeof MODULES)[number];

export const ACTIONS = ['view', 'create', 'edit', 'delete', 'export', 'approve'] as const;
export type Action = (typeof ACTIONS)[number];

export const SCOPES = ['own', 'all'] as const;
export type Scope = (typeof SCOPES)[number];

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: 'active' | 'inactive' | 'suspended';
  firmId: string | null;
  firmAccessIds: string[];
  permissions: string[];
  firmPermissions: Record<string, string[]>;
  dataPermissions: Record<string, string[]>;
}

export function permissionString(module: string, action: Action, scope: Scope): string {
  return `${module}:${action}:${scope}`;
}

export function parsePermission(perm: string): { module: string; action: Action; scope: Scope } | null {
  const [module, action, scope] = perm.split(':');
  if (!module || !action || !scope) return null;
  return { module, action: action as Action, scope: scope as Scope };
}

/** Super-admin always bypasses module checks. */
export function isSuperAdmin(user: Pick<AuthUser, 'role'>): boolean {
  return user.role === 'super_admin';
}

/** Wildcard firm access means access to every firm. */
export function hasFirmAccess(user: AuthUser, firmId: string): boolean {
  if (isSuperAdmin(user)) return true;
  if (user.firmId === firmId) return true;
  if (user.firmAccessIds?.includes('*')) return true;
  if (user.firmAccessIds?.includes(firmId)) return true;
  return false;
}

function permsForFirm(user: AuthUser, firmId: string): Set<string> {
  const base = new Set<string>(user.permissions ?? []);
  const firm = user.firmPermissions?.[firmId];
  if (firm) firm.forEach((p) => base.add(p));
  return base;
}

export interface PermissionCheck {
  module: ModuleName | string;
  action: Action;
  scope?: Scope;
}

/**
 * Check whether a user is authorised for a (module, action, scope) pair,
 * considering per-firm overrides. Super-admin is always authorised.
 */
export function hasPermission(
  user: AuthUser,
  firmId: string,
  check: PermissionCheck,
): boolean {
  if (isSuperAdmin(user)) return true;
  const perms = permsForFirm(user, firmId);
  const exact = permissionString(check.module, check.action, check.scope ?? 'all');
  if (perms.has(exact)) return true;
  if (check.scope === 'own') {
    // 'all' scope implicitly grants 'own'.
    if (perms.has(permissionString(check.module, check.action, 'all'))) return true;
  }
  return false;
}

/**
 * Resolve the effective data scope for a module action.
 * Returns 'all', 'own', or null (no access).
 */
export function dataScopeFor(user: AuthUser, firmId: string, module: ModuleName | string, action: Action): Scope | null {
  if (isSuperAdmin(user)) return 'all';
  const perms = permsForFirm(user, firmId);
  if (perms.has(permissionString(module, action, 'all'))) return 'all';
  if (perms.has(permissionString(module, action, 'own'))) return 'own';
  return null;
}

/** Default permission set granted to each role (applied per accessible firm). */
const ROLE_DEFAULTS: Record<Role, string[]> = {
  super_admin: MODULES.flatMap((m) => ACTIONS.map((a) => permissionString(m, a, 'all'))),
  firm_admin: MODULES.flatMap((m) =>
    (m === 'Firms' ? ['view', 'edit'] : ACTIONS).map((a) => permissionString(m, a, 'all')),
  ),
  manager: MODULES.filter((m) => m !== 'Users & Permissions' && m !== 'Firms').flatMap((m) =>
    ACTIONS.map((a) => permissionString(m, a, 'all')),
  ),
  accountant: [
    'Dashboard:view:all',
    'Sales:view:all',
    'Purchases:view:all',
    'Transactions:view:all',
    'Transactions:create:all',
    'Balance:view:all',
    'Expenses:view:all',
    'Expenses:create:all',
    'Expenses:edit:all',
    'Expenses:delete:all',
    'Expenses:approve:all',
    'Payment In:view:all',
    'Payment In:create:all',
    'Payment Out:view:all',
    'Payment Out:create:all',
    'Fund Transfers:view:all',
    'Fund Transfers:create:all',
    'Profit & Loss:view:all',
    'Customers:view:all',
    'Vendors:view:all',
    'Reports:view:all',
    'Reports:export:all',
    'Notifications:view:all',
    'Inventory:view:all',
    'Quotations:view:all',
    'Quotations:approve:all',
    'Sales Orders:view:all',
    'Purchase Orders:view:all',
  ],
  sales_staff: [
    'Dashboard:view:all',
    'Products:view:all',
    'Categories:view:all',
    'Customers:view:all',
    'Customers:create:own',
    'Customers:edit:own',
    'Sales:view:all',
    'Sales:create:own',
    'Sales:edit:own',
    'Sales Orders:view:all',
    'Sales Orders:create:own',
    'Sales Orders:edit:own',
    'Quotations:view:all',
    'Quotations:create:own',
    'Quotations:edit:own',
    'Quotations:approve:own',
    'Payment In:view:all',
    'Payment In:create:own',
    'Inventory:view:all',
    'Notifications:view:all',
    'Reports:view:all',
  ],
  purchase_staff: [
    'Dashboard:view:all',
    'Products:view:all',
    'Categories:view:all',
    'Vendors:view:all',
    'Vendors:create:own',
    'Vendors:edit:own',
    'Purchases:view:all',
    'Purchases:create:own',
    'Purchases:edit:own',
    'Purchase Orders:view:all',
    'Purchase Orders:create:own',
    'Purchase Orders:edit:own',
    'Payment Out:view:all',
    'Payment Out:create:own',
    'Inventory:view:all',
    'Notifications:view:all',
    'Reports:view:all',
  ],
  inventory_staff: [
    'Dashboard:view:all',
    'Products:view:all',
    'Products:create:all',
    'Products:edit:all',
    'Categories:view:all',
    'Categories:create:all',
    'Categories:edit:all',
    'Inventory:view:all',
    'Inventory:create:all',
    'Inventory:edit:all',
    'Purchase Orders:view:all',
    'Sales Orders:view:all',
    'Notifications:view:all',
    'Reports:view:all',
  ],
  // Read-only business data; no access to the user directory or settings.
  viewer: MODULES.filter((m) => m !== 'Users & Permissions' && m !== 'Settings').map((m) => permissionString(m, 'view', 'all')),
};

export function defaultPermissionsForRole(role: Role): string[] {
  return [...(ROLE_DEFAULTS[role] ?? [])];
}

export const ALL_MODULES = MODULES;
export const ALL_ACTIONS = ACTIONS;
export const ALL_SCOPES = SCOPES;
