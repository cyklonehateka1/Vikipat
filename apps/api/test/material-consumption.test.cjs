const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { MaterialService } = require('../dist/material.service');
const { MaterialItem, ProductionJob, MaterialStockActivity, MaterialConsumption, MaterialPurchase } = require('../dist/entities');

const admin = { email: 'operator@vikipat.com', role: 'admin', departmentId: null, strict: true };

function fixture({ materialStock }) {
  const state = {
    material: { id: 'm1', name: 'Flexy banner roll', unit: 'sq ft', stockQuantity: materialStock, lowStockThreshold: 10 },
    job: { id: 'job1', jobNumber: 'VP-TEST-J01', departmentId: 'dept-lf' },
    stockActivity: [],
    consumption: [], lastPurchase: { quantity: 100, costPesewas: 20000 },
  };
  const repos = new Map([
    [MaterialItem, { findOne: async () => state.material, save: async (m) => { state.material = { ...state.material, ...m }; return state.material; } }],
    [ProductionJob, { findOne: async () => state.job }],
    [MaterialStockActivity, { create: (data) => ({ ...data }), save: async (data) => { state.stockActivity.push(data); return data; } }],
    [MaterialPurchase, { findOne: async () => state.lastPurchase ?? null }],
    [MaterialConsumption, { create: (data) => ({ ...data }), save: async (data) => { state.consumption.push(data); return data; } }],
  ]);
  const manager = { connection: { options: { type: 'sqlite' } }, getRepository: (entity) => repos.get(entity) };
  const materials = { manager: { transaction: async (fn) => fn(manager) } };
  const service = new MaterialService(materials, null, null);
  return { service, state };
}

test('logging consumption decrements material stock and records why', async () => {
  const { service, state } = fixture({ materialStock: 50 });
  await service.logConsumption('job1', { materialItemId: 'm1', quantity: 12, unit: 'sq ft' }, admin);
  assert.equal(state.material.stockQuantity, 38);
  assert.equal(state.consumption[0].quantity, 12);
  assert.equal(state.stockActivity[0].reason.includes(state.job.jobNumber), true);
});

test('logging more than the material has in stock is rejected, nothing written', async () => {
  const { service, state } = fixture({ materialStock: 5 });
  await assert.rejects(service.logConsumption('job1', { materialItemId: 'm1', quantity: 12, unit: 'sq ft' }, admin), /stock/i);
  assert.equal(state.material.stockQuantity, 5);
  assert.equal(state.consumption.length, 0);
});

test('a strict staff member from another department cannot log consumption on this job', async () => {
  const { service, state } = fixture({ materialStock: 50 });
  const outsider = { email: 'outsider@vikipat.com', role: 'production_operator', departmentId: 'dept-other', strict: true };
  await assert.rejects(service.logConsumption('job1', { materialItemId: 'm1', quantity: 12, unit: 'sq ft' }, outsider), /department/);
  assert.equal(state.material.stockQuantity, 50);
  assert.equal(state.consumption.length, 0);
});

test('used and wasted quantities both leave stock, with the reason and the cost of both', async () => {
  const { service, state } = fixture({ materialStock: 50 });
  await service.logConsumption('job1', { materialItemId: 'm1', quantity: 10, wastedQuantity: 2, wasteReason: 'misprint', wasteNote: 'colour off', unit: 'sq ft' }, admin);
  assert.equal(state.material.stockQuantity, 38);
  const row = state.consumption[0];
  assert.equal(row.wastedQuantity, 2);
  assert.equal(row.wasteReason, 'misprint');
  assert.equal(row.unitCostPesewas, 200);
  assert.equal(row.costPesewas, 2400);
});

test('wastage needs one of the listed reasons', async () => {
  const { service, state } = fixture({ materialStock: 50 });
  await assert.rejects(service.logConsumption('job1', { materialItemId: 'm1', quantity: 10, wastedQuantity: 2, unit: 'sq ft' }, admin), /reason/i);
  await assert.rejects(service.logConsumption('job1', { materialItemId: 'm1', quantity: 10, wastedQuantity: 2, wasteReason: 'boredom', unit: 'sq ft' }, admin), /reason/i);
  assert.equal(state.consumption.length, 0);
});

test('used plus wasted cannot exceed what is in stock', async () => {
  const { service, state } = fixture({ materialStock: 11 });
  await assert.rejects(service.logConsumption('job1', { materialItemId: 'm1', quantity: 10, wastedQuantity: 2, wasteReason: 'misprint', unit: 'sq ft' }, admin), /stock/i);
  assert.equal(state.material.stockQuantity, 11);
});

test('reading a job\'s materials follows the same department rule, and hides costs from non-admins', async () => {
  const { service, state } = fixture({ materialStock: 50 });
  state.consumption.push({ jobId: 'job1', quantity: 1, costPesewas: 500, unitCostPesewas: 500 });
  service.consumption = { find: async () => state.consumption };
  service.jobs = { findOne: async () => state.job };
  const outsider = { email: 'o@v.com', role: 'production_operator', departmentId: 'dept-other', strict: true };
  await assert.rejects(service.forJob('job1', outsider), /department/);
  const insider = { email: 'i@v.com', role: 'production_operator', departmentId: 'dept-lf', strict: true };
  const rows = await service.forJob('job1', insider);
  assert.equal(rows[0].costPesewas, undefined);
  assert.equal((await service.forJob('job1', admin))[0].costPesewas, 500);
});
