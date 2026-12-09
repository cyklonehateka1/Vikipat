const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { MaterialService } = require('../dist/material.service');
const { MaterialItem, MaterialRoll, MaterialStockActivity, MaterialPhysicalCount, MaterialConsumption, ProductionJob, MaterialPurchase, Expense } = require('../dist/entities');

function fixture({ rolls = [], stock = 0 } = {}) {
  const state = {
    item: { id: 'l1', name: 'Sticker 3 ft', unit: 'm', kind: 'roll', serviceCode: 'sav-sticker', rollWidthMetres: 42 * 0.0254, stockQuantity: stock, lowStockThreshold: 20, tolerancePercent: 90, version: 1 },
    rolls: rolls.map((r) => ({ materialItemId: 'l1', serviceCode: 'sav-sticker', widthInches: 42, initialMetres: 50, version: 1, ...r })),
    activity: [], counts: [], consumption: [],
  };
  const repos = new Map([
    [MaterialItem, { findOne: async () => state.item, save: async (m) => { state.item = m; return m; } }],
    [MaterialRoll, {
      find: async ({ where }) => state.rolls.filter((r) => !where || !where.materialItemId || r.materialItemId === where.materialItemId),
      findOne: async ({ where }) => state.rolls.find((r) => r.id === where.id) ?? null,
      countBy: async ({ materialItemId }) => state.rolls.filter((r) => r.materialItemId === materialItemId).length,
      create: (d) => ({ ...d }),
      save: async (r) => { const i = state.rolls.findIndex((x) => x.id === r.id); if (i >= 0) state.rolls[i] = r; else state.rolls.push({ id: `r${state.rolls.length + 1}`, ...r }); return r; },
    }],
    [MaterialStockActivity, { create: (d) => ({ ...d }), save: async (d) => { state.activity.push(d); } }],
    [MaterialPhysicalCount, { create: (d) => ({ ...d }), save: async (d) => { state.counts.push(d); return d; } }],
    [MaterialConsumption, { create: (d) => ({ ...d }), save: async (d) => { state.consumption.push(d); return d; } }],
    [MaterialPurchase, { create: (d) => ({ ...d }), save: async (d) => ({ id: 'p1', ...d }) }],
    [Expense, { create: (d) => ({ ...d }), save: async (d) => d }],
    [ProductionJob, { findOne: async () => ({ id: 'job', jobNumber: 'VP-1', departmentId: null }) }],
  ]);
  const manager = { connection: { options: { type: 'sqlite' } }, transaction: async (fn) => fn({ connection: { options: { type: 'sqlite' } }, getRepository: (e) => repos.get(e) }) };
  const materials = { manager, findOneBy: async () => state.item, find: async () => [state.item], create: (d) => ({ ...d }) };
  const rollRepo = repos.get(MaterialRoll);
  rollRepo.manager = manager;
  const service = new MaterialService(materials, null, { audit: async () => {} }, null, null, null, null, rollRepo, repos.get(MaterialPurchase));
  return { service, state };
}

test('receiving rolls adds each as its own roll and raises the stock by their length', async () => {
  const { service, state } = fixture();
  const view = await service.addRolls('l1', { count: 3, lengthMetres: 50, costPesewas: 150000 }, 'owner@vikipat.com');
  assert.deepEqual(state.rolls.map((r) => [r.label, r.remainingMetres, r.widthInches]), [['Roll 1', 50, 42], ['Roll 2', 50, 42], ['Roll 3', 50, 42]]);
  assert.equal(state.item.stockQuantity, 150);
  assert.equal(state.activity[0].reason, 'Received 3 rolls of 50 m');
  assert.equal(view.rolls.length, 3);
});

test('new rolls carry on numbering after the ones already received', async () => {
  const { service, state } = fixture({ rolls: [{ id: 'r1', label: 'Roll 1', remainingMetres: 0 }, { id: 'r2', label: 'Roll 2', remainingMetres: 10 }], stock: 10 });
  await service.addRolls('l1', { count: 1, lengthMetres: 30, costPesewas: 90000 }, 'owner@vikipat.com');
  assert.equal(state.rolls[2].label, 'Roll 3');
  assert.equal(state.item.stockQuantity, 40);
});

test('a used-up roll is counted but not listed as in use', async () => {
  const { service } = fixture({ rolls: [{ id: 'r1', label: 'Roll 1', remainingMetres: 0 }, { id: 'r2', label: 'Roll 2', remainingMetres: 10 }], stock: 10 });
  const [item] = await service.list();
  assert.equal(item.rolls.length, 1);
  assert.equal(item.usedUpRolls, 1);
  assert.equal(item.rollWidthInches, 42);
});

test('counting one roll updates it and the stock line, and records the count against the line', async () => {
  const { service, state } = fixture({ rolls: [{ id: 'r1', label: 'Roll 1', remainingMetres: 40 }, { id: 'r2', label: 'Roll 2', remainingMetres: 50 }], stock: 90 });
  await service.countRoll('r1', { remainingMetres: 30, note: 'Offcut taken' }, 'owner@vikipat.com');
  assert.equal(state.rolls[0].remainingMetres, 30);
  assert.equal(state.item.stockQuantity, 80);
  assert.equal(state.counts[0].expectedQuantity, 90);
  assert.equal(state.counts[0].measuredQuantity, 80);
  assert.equal(state.counts[0].accountedForPercent, 88.89);
  assert.equal(state.activity[0].reason, 'Physical count (Roll 1)');
});

test('a roll cannot be counted as having more than it started with', async () => {
  const { service } = fixture({ rolls: [{ id: 'r1', label: 'Roll 1', remainingMetres: 40 }], stock: 40 });
  await assert.rejects(service.countRoll('r1', { remainingMetres: 51 }, 'owner@vikipat.com'), /started at 50 m/);
});

test('roll stock is counted per roll, so a whole-line adjustment or count is refused', async () => {
  const { service } = fixture({ rolls: [{ id: 'r1', label: 'Roll 1', remainingMetres: 40 }], stock: 40 });
  await assert.rejects(service.adjust('l1', { stockQuantity: 10, reason: 'Fix' }, 'owner@vikipat.com'), /counted roll by roll/);
  await assert.rejects(service.recordPhysicalCount('material_item', 'l1', 10, 'owner@vikipat.com'), /counted roll by roll/);
});

test('logging material use against a job draws from the roll with the least left that fits', async () => {
  const { service, state } = fixture({ rolls: [{ id: 'r1', label: 'Roll 1', remainingMetres: 50 }, { id: 'r2', label: 'Roll 2', remainingMetres: 6 }], stock: 56 });
  const actor = { email: 'a@vikipat.com', role: 'admin', departmentId: null, strict: true };
  await service.logConsumption('job', { materialItemId: 'l1', quantity: 5, unit: 'm' }, actor);
  assert.equal(state.rolls[1].remainingMetres, 1);
  assert.equal(state.rolls[0].remainingMetres, 50);
  assert.equal(state.consumption[0].rollId, 'r2');
});

test('logging more than any one roll has left is refused with the longest length', async () => {
  const { service } = fixture({ rolls: [{ id: 'r1', label: 'Roll 1', remainingMetres: 6 }, { id: 'r2', label: 'Roll 2', remainingMetres: 6 }], stock: 12 });
  const actor = { email: 'a@vikipat.com', role: 'admin', departmentId: null, strict: true };
  await assert.rejects(service.logConsumption('job', { materialItemId: 'l1', quantity: 8, unit: 'm' }, actor), /longest has 6 m/);
});
