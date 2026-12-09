const { test } = require('node:test');
const assert = require('node:assert/strict');
const { hasPermission, canActOnJob, STAFF_ROLES } = require('@vikipat/domain');

test('designer can self-review their own design, secretary records client approval', () => {
  assert.equal(hasPermission('designer', 'jobs.review_internal'), true);
  assert.equal(hasPermission('secretary', 'jobs.review_client'), true);
  assert.equal(hasPermission('designer', 'jobs.review_client'), false);
  assert.equal(hasPermission('production_operator', 'jobs.review_internal'), false);
});

test('a strict staff member cannot act on another department\'s job', () => {
  assert.equal(canActOnJob({ departmentId: 'dept-a', strict: true }, { departmentId: 'dept-b' }), false);
  assert.equal(canActOnJob({ departmentId: 'dept-a', strict: true }, { departmentId: 'dept-a' }), true);
});

test('a non-strict staff member can act on any department\'s job', () => {
  assert.equal(canActOnJob({ departmentId: 'dept-a', strict: false }, { departmentId: 'dept-b' }), true);
});

test('old role names are gone', () => {
  for (const removed of ['operations_supervisor', 'quality_control', 'dispatch']) assert.ok(!STAFF_ROLES.includes(removed));
});

test('secretary and office_assistant can release orders to production, but only admin can release unpaid orders', () => {
  assert.equal(hasPermission('secretary', 'jobs.release'), true);
  assert.equal(hasPermission('office_assistant', 'jobs.release'), true);
  assert.equal(hasPermission('admin', 'jobs.release'), true);
  assert.equal(hasPermission('secretary', 'jobs.release_unpaid'), false);
  assert.equal(hasPermission('admin', 'jobs.release_unpaid'), true);
});

test('secretary runs the desk: customers, quotes, expenses, pricing view, assigning', () => {
  for (const permission of ['customers.read', 'customers.create', 'customers.edit', 'pricing.read', 'quotes.read', 'quotes.manage', 'expenses.record', 'jobs.assign', 'overview.today']) {
    assert.equal(hasPermission('secretary', permission), true, permission);
  }
});

test('other staff get only the extra access meant for their role', () => {
  const extras = {
    designer: ['pricing.read', 'materials.read', 'jobs.block'],
    office_assistant: ['customers.read', 'customers.create', 'pricing.read', 'quotes.read'],
    production_operator: ['jobs.block'],
  };
  const all = ['customers.read', 'customers.create', 'customers.edit', 'pricing.read', 'quotes.read', 'quotes.manage', 'expenses.record', 'materials.read', 'jobs.block', 'jobs.assign', 'overview.today'];
  for (const [role, allowed] of Object.entries(extras)) {
    for (const permission of all) assert.equal(hasPermission(role, permission), allowed.includes(permission), role + ' ' + permission);
  }
});
