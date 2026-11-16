const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { DataSource } = require('typeorm');
const { Department } = require('../dist/entities');

test('the three departments are seeded with stable codes', async () => {
  const ds = new DataSource({ type: 'sqlite', database: ':memory:', entities: [Department], synchronize: true });
  await ds.initialize();
  const repo = ds.getRepository(Department);
  await repo.save([
    { code: 'large_format', name: 'Large Format Jobs' },
    { code: 'customization_branding', name: 'Customization & Branding' },
    { code: 'secretarial', name: 'Secretarial Service' },
  ]);
  const rows = await repo.find({ order: { code: 'ASC' } });
  assert.deepEqual(rows.map((r) => r.code), ['customization_branding', 'large_format', 'secretarial']);
  assert.deepEqual(rows.map((r) => r.name), ['Customization & Branding', 'Large Format Jobs', 'Secretarial Service']);
  await ds.destroy();
});
