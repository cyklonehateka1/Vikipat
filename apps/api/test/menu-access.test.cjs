const test = require('node:test');
const assert = require('node:assert/strict');
const { effectiveAccess, permissionsFor, cleanAccess, STAFF_ROLES } = require('@vikipat/domain');
const { AccessGuard, Needs } = require('../dist/security');
const { StaffService } = require('../dist/staff.service');

test('manager is a staff role with orders, operations, customers and materials only', () => {
  assert.ok(STAFF_ROLES.includes('manager'));
  const access = effectiveAccess('manager');
  assert.deepEqual(Object.entries(access).filter(([, l]) => l !== 'none').map(([m]) => m).sort(), ['customers', 'materials', 'operations', 'orders']);
  assert.equal(access.finance, 'none');
  assert.equal(access.pricing, 'none');
});

test('an override raises or lowers one menu and leaves the role defaults for the rest', () => {
  const access = effectiveAccess('office_assistant', { orders: 'view', finance: 'view', bogus: 'edit', customers: 'sudo' });
  assert.equal(access.orders, 'view');
  assert.equal(access.finance, 'view');
  assert.equal(access.customers, 'create');
  assert.equal(access.bogus, undefined);
  assert.deepEqual(cleanAccess({ orders: 'edit', nope: 'edit', pricing: 'x' }), { orders: 'edit' });
});

test('permissions follow the menu level', () => {
  const view = permissionsFor('office_assistant', { orders: 'view' });
  assert.ok(!view.includes('orders.manage'));
  const edit = permissionsFor('office_assistant', { orders: 'edit' });
  assert.ok(edit.includes('orders.manage') && edit.includes('payments.record'));
  const none = permissionsFor('secretary', { operations: 'none' });
  assert.ok(!none.includes('operations.read') && !none.includes('jobs.release'));
  assert.ok(permissionsFor('secretary', { operations: 'view' }).includes('operations.read'));
  assert.ok(!permissionsFor('secretary', { operations: 'view' }).includes('jobs.release'));
  assert.equal(effectiveAccess('admin').finance, 'edit');
});

function route(method, user, menu, level) {
  class Handler { run() {} }
  Needs(menu, level)(Handler.prototype, 'run', Object.getOwnPropertyDescriptor(Handler.prototype, 'run'));
  const reflector = { getAllAndOverride: (key, targets) => Reflect.getMetadata(key, targets[0]) };
  const context = { getHandler: () => Handler.prototype.run, getClass: () => Handler, switchToHttp: () => ({ getRequest: () => ({ method, user }) }) };
  return () => new AccessGuard(reflector).canActivate(context);
}
require('reflect-metadata');

test('reading needs view, creating needs create, changing needs edit', () => {
  const user = (level) => ({ access: { materials: level } });
  assert.throws(route('GET', user('none'), 'materials'));
  assert.equal(route('GET', user('view'), 'materials')(), true);
  assert.throws(route('POST', user('view'), 'materials'));
  assert.equal(route('POST', user('create'), 'materials')(), true);
  assert.throws(route('PATCH', user('create'), 'materials'));
  assert.equal(route('PATCH', user('edit'), 'materials')(), true);
  assert.throws(route('POST', user('create'), 'materials', 'edit'));
});

test('staff access stores only what differs from the role defaults', async () => {
  const saved = {};
  const user = { id: 'u', role: 'secretary', isActive: true, departmentId: 'd', strict: true, financeWindowDays: null, access: '{}', tokenVersion: 0, email: 'a@b.com', name: 'A', mustChangePassword: false };
  const manager = { connection: { options: { type: 'sqlite' } }, getRepository: () => ({ findOne: async () => user, findOneBy: async () => user, save: async (u) => Object.assign(saved, u), create: (d) => d }), query: async () => {} };
  const users = { manager: { transaction: async (fn) => fn(manager) } };
  const service = new StaffService(users);
  const out = await service.update('u', { role: 'secretary', isActive: true, departmentId: 'd', strict: true, access: { orders: 'edit', finance: 'edit', pricing: 'none' } }, 'admin', 'admin@x.com');
  assert.deepEqual(JSON.parse(saved.access), { finance: 'edit', pricing: 'none' });
  assert.equal(out.access.finance, 'edit');
  assert.equal(out.access.pricing, 'none');
  assert.equal(out.roleAccess.pricing, 'view');
});
