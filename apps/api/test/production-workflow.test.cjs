const { test } = require('node:test');
const assert = require('node:assert/strict');
const { allowedProductionStages, permittedProductionStages, canLeaveProduceStage } = require('../dist/production-workflow');

test('large format moves intake -> design -> internal_review -> client_review -> convert -> print -> finishing -> deliver', () => {
  assert.deepEqual(allowedProductionStages('large_format', 'intake'), ['intake', 'design', 'blocked', 'cancelled']);
  assert.ok(allowedProductionStages('large_format', 'print').includes('deliver'), 'finishing is skippable');
});

test('customization and secretarial have their own shorter machines', () => {
  assert.deepEqual(allowedProductionStages('customization_branding', 'client_review'), ['client_review', 'produce', 'design', 'blocked', 'cancelled']);
  assert.deepEqual(allowedProductionStages('secretarial', 'intake'), ['intake', 'in_progress', 'cancelled']);
  assert.ok(!allowedProductionStages('secretarial', 'intake').includes('blocked'), 'secretarial jobs have no blocked state');
});

test('a designer may move design into internal_review', () => {
  assert.ok(permittedProductionStages('large_format', 'design', 'designer').includes('internal_review'));
});

test('a secretary may resolve client_review but not internal_review', () => {
  assert.ok(permittedProductionStages('large_format', 'client_review', 'secretary').includes('convert'));
  assert.ok(!permittedProductionStages('large_format', 'design', 'secretary').includes('internal_review'));
});

test('a secretary cannot push a job out of internal_review into client_review, bypassing the designer\'s own review', () => {
  assert.ok(!permittedProductionStages('large_format', 'internal_review', 'secretary').includes('client_review'));
});

test('a designer may resolve internal_review forward into client_review themselves', () => {
  assert.ok(permittedProductionStages('large_format', 'internal_review', 'designer').includes('client_review'));
});

test('admin may always move to any next stage', () => {
  assert.deepEqual(permittedProductionStages('large_format', 'design', 'admin'), allowedProductionStages('large_format', 'design'));
});

test('produce cannot be left with an empty checklist, or no recognized technique', () => {
  assert.equal(canLeaveProduceStage('', {}), false);
  assert.equal(canLeaveProduceStage('not-a-real-technique', { print: true, dieCut: true, applyDomeGel: true }), false);
  assert.equal(canLeaveProduceStage('dome', {}), false);
  assert.equal(canLeaveProduceStage('dome', { print: true, dieCut: true }), false);
  assert.equal(canLeaveProduceStage('dome', { print: true, dieCut: true, applyDomeGel: false }), false);
  assert.equal(canLeaveProduceStage('dome', { print: true, dieCut: true, applyDomeGel: true }), true);
});
