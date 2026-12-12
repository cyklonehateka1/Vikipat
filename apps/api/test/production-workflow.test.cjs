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

test('any role can move a job through the stages and resolve both reviews', () => {
  for (const role of ['designer', 'secretary', 'production_operator', 'office_assistant']) {
    assert.ok(permittedProductionStages('large_format', 'design', role).includes('internal_review'), role);
    assert.ok(permittedProductionStages('large_format', 'internal_review', role).includes('client_review'), role);
    assert.ok(permittedProductionStages('large_format', 'client_review', role).includes('convert'), role);
    assert.ok(permittedProductionStages('large_format', 'blocked', role).includes('design'), role);
  }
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

const { buildStagePlan } = require('../dist/production-workflow');

test('artwork supplied and no finishing: large format starts at convert and skips finishing', () => {
  const plan = buildStagePlan('large_format', {});
  assert.deepEqual(plan, ['convert', 'print', 'deliver']);
  assert.deepEqual(allowedProductionStages('large_format', 'print', plan), ['print', 'deliver', 'blocked', 'cancelled']);
});

test('design service adds the design and review stages; finishing adds finishing', () => {
  const plan = buildStagePlan('large_format', { needsDesign: true, finishing: { lamination: { pesewas: 100 } } });
  assert.deepEqual(plan, ['design', 'internal_review', 'client_review', 'convert', 'print', 'finishing', 'deliver']);
});

test('customization and secretarial plans', () => {
  assert.deepEqual(buildStagePlan('customization_branding', {}), ['produce', 'deliver']);
  assert.deepEqual(buildStagePlan('customization_branding', { needsDesign: true }), ['design', 'internal_review', 'client_review', 'produce', 'deliver']);
  assert.deepEqual(buildStagePlan('secretarial', {}), ['in_progress', 'deliver']);
});

test('a blocked job returns to the first stage of its own plan', () => {
  const plan = buildStagePlan('large_format', {});
  assert.deepEqual(allowedProductionStages('large_format', 'blocked', plan), ['blocked', 'convert', 'cancelled']);
});

test('only admin and job managers can cancel a job', () => {
  assert.ok(permittedProductionStages('large_format', 'print', 'production_operator').includes('blocked'));
  assert.ok(!permittedProductionStages('large_format', 'print', 'production_operator').includes('cancelled'));
  assert.ok(permittedProductionStages('large_format', 'print', 'secretary').includes('cancelled'));
});
