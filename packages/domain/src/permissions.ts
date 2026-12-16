export const STAFF_ROLES = ['designer', 'office_assistant', 'secretary', 'production_operator'] as const;
export type StaffRole = typeof STAFF_ROLES[number];
export type Role = 'admin' | StaffRole;
export const PERMISSIONS = [
  'operations.read', 'orders.manage', 'payments.record',
  'jobs.design', 'jobs.review_internal', 'jobs.review_client',
  'jobs.produce', 'jobs.finish', 'jobs.deliver', 'jobs.assign', 'jobs.note',
  'jobs.release', 'jobs.release_unpaid', 'customers.read', 'customers.create', 'customers.edit', 'pricing.read',
  'quotes.read', 'quotes.manage', 'expenses.record', 'materials.read', 'jobs.block', 'overview.today', 'secretarial.power',
] as const;
export type Permission = typeof PERMISSIONS[number];

const rolePermissions: Record<Role, readonly Permission[]> = {
  admin: PERMISSIONS,
  designer: ['operations.read', 'jobs.design', 'jobs.review_internal', 'jobs.block', 'jobs.note', 'pricing.read', 'materials.read'],
  office_assistant: ['operations.read', 'orders.manage', 'jobs.deliver', 'jobs.release', 'jobs.note', 'customers.read', 'customers.create', 'pricing.read', 'quotes.read'],
  secretary: ['operations.read', 'orders.manage', 'payments.record', 'customers.read', 'customers.create', 'customers.edit', 'pricing.read', 'quotes.read', 'quotes.manage', 'expenses.record', 'overview.today', 'jobs.review_client', 'jobs.assign', 'jobs.block', 'jobs.release', 'jobs.deliver', 'jobs.note', 'secretarial.power'],
  production_operator: ['operations.read', 'jobs.produce', 'jobs.finish', 'jobs.deliver', 'jobs.block', 'jobs.note'],
};
export function isRole(role: string): role is Role {
  return Object.prototype.hasOwnProperty.call(rolePermissions, role);
}
export function permissionsForRole(role: string): readonly Permission[] {
  return isRole(role) ? [...rolePermissions[role]] : [];
}
export function hasPermission(role: string, permission: Permission): boolean {
  return permissionsForRole(role).includes(permission);
}
export function canActOnJob(user: {departmentId: string | null; strict: boolean}, job: {departmentId: string}): boolean {
  return !user.strict || user.departmentId === job.departmentId;
}
