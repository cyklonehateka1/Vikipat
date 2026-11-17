const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { OrderLineItemDto } = require('../dist/dto');

test('order lines accept the two new department kinds', () => {
  const errors = (body) => validateSync(plainToInstance(OrderLineItemDto, body)).map((e) => e.property);
  assert.ok(!errors({ type: 'customization', name: 'Mug printing', quantity: 1, unitPricePesewas: 5000 }).includes('type'));
  assert.ok(!errors({ type: 'secretarial', name: 'Binding job', quantity: 1, unitPricePesewas: 2000 }).includes('type'));
});

test('the job-departments migration remaps every pre-existing job onto the new stage names', async () => {
  const { JobDepartmentsAndApproval1720000025000 } = require('../dist/migrations/1720000025000-JobDepartmentsAndApproval');
  const calls = [];
  const queryRunner = { query: async (sql, params) => { calls.push({ sql, params }); } };
  await new JobDepartmentsAndApproval1720000025000().up(queryRunner);
  const renames = calls.filter((c) => c.sql.includes('SET "stage"')).map((c) => c.params);
  assert.deepEqual(renames, [
    ['design', 'artwork_review'], ['internal_review', 'proofing'], ['client_review', 'production_ready'],
    ['convert', 'in_production'], ['print', 'quality_check'], ['finishing', 'ready'], ['deliver', 'fulfilled'],
  ]);
});
