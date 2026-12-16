const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { SecretarialPricingService } = require('../dist/secretarial.service');

function fixture({ power = 'light', services = [{ code: 'bw-copy-a4-front', name: 'Photocopy A4 (front)', unit: 'copy', lightPesewas: 100, generatorPesewas: 150, active: true, version: 1 }] } = {}) {
  let policy = power === 'light' ? null : { id: 'secretarial_settings', value: JSON.stringify({ power }) };
  const audit = [];
  const repo = { findOneBy: async ({ code, active }) => services.find((s) => s.code === code && (active === undefined || s.active === active)) || null, find: async () => services, save: async (s) => s };
  const policies = { findOneBy: async () => policy, save: async (p) => { policy = p; return p; } };
  const auditLog = { create: (d) => d, save: async (d) => { audit.push(d); return d; } };
  return { service: new SecretarialPricingService(repo, policies, auditLog), audit, services };
}

test('a quote uses the light price and the 20 or more discount', async () => {
  const { service } = fixture();
  assert.equal((await service.quote('bw-copy-a4-front', 5)).totalPesewas, 500);
  const bulk = await service.quote('bw-copy-a4-front', 20);
  assert.equal(bulk.totalPesewas, 1800);
  assert.equal(bulk.power, 'light');
});

test('changing the power source changes the price and records who and when', async () => {
  const { service, audit } = fixture();
  const next = await service.setPower('generator', 'sec@vikipat.com');
  assert.equal(next.history[0].changedBy, 'sec@vikipat.com');
  assert.ok(next.history[0].changedAt);
  assert.equal((await service.quote('bw-copy-a4-front', 1)).unitPricePesewas, 150);
  assert.equal(audit[0].action, 'power_change');
});

test('setting the same power source again records nothing', async () => {
  const { service, audit } = fixture();
  await service.setPower('light', 'sec@vikipat.com');
  assert.equal(audit.length, 0);
});

test('an unknown or switched off service is refused', async () => {
  const { service } = fixture({ services: [{ code: 'x', name: 'X', unit: 'copy', lightPesewas: 1, generatorPesewas: null, active: false, version: 1 }] });
  await assert.rejects(service.quote('x', 1), /not available/);
  await assert.rejects(service.quote('missing', 1), /not available/);
});

test('the discount can be changed to a different quantity and type', async () => {
  const { service } = fixture();
  await service.saveDiscount({ active: true, minQuantity: 10, type: 'amount_per_unit', value: 25 }, 'admin@vikipat.com');
  assert.equal((await service.quote('bw-copy-a4-front', 10)).totalPesewas, 800);
  assert.equal((await service.quote('bw-copy-a4-front', 9)).totalPesewas, 900);
  await assert.rejects(service.saveDiscount({ active: true, minQuantity: 10, type: 'percent', value: 150 }, 'a'), /100/);
});
