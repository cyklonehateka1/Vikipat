export const STAFF_ROLES = ['manager', 'designer', 'office_assistant', 'secretary', 'production_operator'] as const;
export type StaffRole = typeof STAFF_ROLES[number];
export type Role = 'admin' | StaffRole;
export const PERMISSIONS = [
  'operations.read', 'orders.manage', 'payments.record',
  'jobs.design', 'jobs.review_internal', 'jobs.review_client',
  'jobs.produce', 'jobs.finish', 'jobs.deliver', 'jobs.assign', 'jobs.note',
  'jobs.release', 'customers.read', 'customers.create', 'customers.edit', 'pricing.read',
  'quotes.read', 'quotes.manage', 'expenses.record', 'materials.read', 'jobs.block', 'overview.today', 'secretarial.power',
] as const;
export type Permission = typeof PERMISSIONS[number];

// Menus a person can be given access to. Staff access and Controls stay admin only.
export const MENUS = ['today', 'overview', 'analytics', 'orders', 'operations', 'finance', 'expenses', 'pricing', 'products', 'materials', 'quotes', 'customers', 'people', 'activity', 'settings', 'communications'] as const;
export type Menu = typeof MENUS[number];
export const LEVELS = ['none', 'view', 'create', 'edit'] as const;
export type Level = typeof LEVELS[number];
export type Access = Partial<Record<Menu, Level>>;

export const levelRank = (level: Level | undefined): number => (level ? LEVELS.indexOf(level) : 0);
export const atLeast = (have: Level | undefined, need: Level): boolean => levelRank(have) >= levelRank(need);

const menuDefaults: Record<StaffRole, Access> = {
  manager: {orders: 'edit', operations: 'edit', customers: 'edit', materials: 'edit'},
  designer: {operations: 'edit', pricing: 'view', materials: 'view'},
  office_assistant: {operations: 'edit', orders: 'create', customers: 'create', pricing: 'view', quotes: 'view'},
  secretary: {today: 'view', operations: 'edit', orders: 'edit', finance: 'view', expenses: 'create', customers: 'edit', pricing: 'view', quotes: 'edit'},
  production_operator: {operations: 'edit'},
};

// What each role does on a job. Only usable while the person can at least create in Operations.
const jobAbilities: Record<StaffRole, readonly Permission[]> = {
  manager: ['jobs.review_client', 'jobs.assign', 'jobs.block', 'jobs.release', 'jobs.deliver', 'jobs.note'],
  designer: ['jobs.design', 'jobs.review_internal', 'jobs.block', 'jobs.note'],
  office_assistant: ['jobs.deliver', 'jobs.release', 'jobs.note'],
  secretary: ['jobs.review_client', 'jobs.assign', 'jobs.block', 'jobs.release', 'jobs.deliver', 'jobs.note', 'secretarial.power'],
  production_operator: ['jobs.produce', 'jobs.finish', 'jobs.deliver', 'jobs.block', 'jobs.note'],
};

const menuPermissions: readonly (readonly [Permission, Menu, Level])[] = [
  ['operations.read', 'operations', 'view'], ['orders.manage', 'orders', 'create'], ['payments.record', 'orders', 'edit'],
  ['customers.read', 'customers', 'view'], ['customers.create', 'customers', 'create'], ['customers.edit', 'customers', 'edit'],
  ['pricing.read', 'pricing', 'view'], ['quotes.read', 'quotes', 'view'], ['quotes.manage', 'quotes', 'edit'],
  ['expenses.record', 'expenses', 'create'], ['materials.read', 'materials', 'view'], ['overview.today', 'today', 'view'],
];

const everything = Object.fromEntries(MENUS.map(menu => [menu, 'edit'])) as Record<Menu, Level>;

export function isRole(role: string): role is Role {
  return role === 'admin' || (STAFF_ROLES as readonly string[]).includes(role);
}
export function defaultAccess(role: string): Access {
  if (role === 'admin') return {...everything};
  return isRole(role) ? {...menuDefaults[role as StaffRole]} : {};
}
// Keeps only known menus and levels, so stored or submitted values can never grant anything unexpected.
export function cleanAccess(raw: unknown): Access {
  const out: Access = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const menu of MENUS) {
    const level = (raw as Record<string, unknown>)[menu];
    if (typeof level === 'string' && (LEVELS as readonly string[]).includes(level)) out[menu] = level as Level;
  }
  return out;
}
export function effectiveAccess(role: string, overrides?: unknown): Record<Menu, Level> {
  if (role === 'admin') return {...everything};
  const merged = {...defaultAccess(role), ...cleanAccess(overrides)};
  return Object.fromEntries(MENUS.map(menu => [menu, merged[menu] ?? 'none'])) as Record<Menu, Level>;
}
export function permissionsFor(role: string, overrides?: unknown): readonly Permission[] {
  if (role === 'admin') return PERMISSIONS;
  if (!isRole(role)) return [];
  const access = effectiveAccess(role, overrides);
  const granted = new Set<Permission>();
  for (const [permission, menu, level] of menuPermissions) if (atLeast(access[menu], level)) granted.add(permission);
  if (atLeast(access.operations, 'create')) for (const permission of jobAbilities[role as StaffRole]) granted.add(permission);
  return PERMISSIONS.filter(permission => granted.has(permission));
}
export function permissionsForRole(role: string): readonly Permission[] {
  return [...permissionsFor(role)];
}
export function hasPermission(role: string, permission: Permission): boolean {
  return permissionsForRole(role).includes(permission);
}
export function canActOnJob(user: {departmentId: string | null; strict: boolean}, job: {departmentId: string}): boolean {
  return !user.strict || user.departmentId === job.departmentId;
}
