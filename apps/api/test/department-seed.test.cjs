const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { OrderService } = require('../dist/order.service');

function fixture(existingCodes = []) {
  const saved = [];
  const departments = {
    findOneBy: async ({ code }) => (existingCodes.includes(code) ? { code } : null),
    create: (d) => ({ ...d }),
    save: async (d) => { saved.push(d); return d; },
  };
  const rules = { findOneBy: async () => ({ code: 'seeded' }) }; // already seeded, skip the rate-rule half of seed()
  const service = new OrderService(rules, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, departments);
  return { service, saved };
}

test('bootstrap seeds the three departments when the table is empty (sqlite dev has no Postgres migration)', async () => {
  const { service, saved } = fixture([]);
  await service.seed();
  assert.deepEqual(saved.map((d) => d.code).sort(), ['customization_branding', 'large_format', 'secretarial']);
});

test('bootstrap does not re-insert a department that already exists', async () => {
  const { service, saved } = fixture(['large_format', 'customization_branding', 'secretarial']);
  await service.seed();
  assert.deepEqual(saved, []);
});
