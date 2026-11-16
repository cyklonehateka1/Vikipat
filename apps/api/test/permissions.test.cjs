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
