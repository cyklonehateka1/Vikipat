const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { MaterialService } = require('../dist/material.service');
const { MaterialItem, MaterialRoll, MaterialStockActivity, MaterialPurchase, Expense } = require('../dist/entities');

function fixture(item) {
  const state = { item, rolls: [], activity: [], purchases: [], expenses: [] };
  const repos = new Map([
    [MaterialItem, { findOne: async () => state.item, save: async (m) => { state.item = m; return m; } }],
    [MaterialRoll, {
      countBy: async () => state.rolls.length, create: (d) => ({ ...d }),
      save: async (r) => { state.rolls.push({ id: `r${state.rolls.length + 1}`, ...r }); return r; },
      find: async () => state.rolls,
    }],
    [MaterialStockActivity, { create: (d) => ({ ...d }), save: async (d) => { state.activity.push(d); } }],
    [MaterialPurchase, { create: (d) => ({ ...d }), save: async (d) => { const row = { id: 'p1', ...d }; state.purchases.push(row); return row; } }],
    [Expense, { create: (d) => ({ ...d }), save: async (d) => { state.expenses.push(d); return d; } }],
  ]);
  const manager = { connection: { options: { type: 'sqlite' } }, transaction: async (fn) => fn({ connection: { options: { type: 'sqlite' } }, getRepository: (e) => repos.get(e) }) };
  const materials = { manager, findOneBy: async () => state.item, find: async () => [state.item], create: (d) => ({ id: state.item.id, version: 1, ...d }), save: async (m) => { state.item = m; return m; } };
  const service = new MaterialService(materials, null, { audit: async () => {} }, null, null, null, null, repos.get(MaterialRoll), repos.get(MaterialPurchase));
  return { service, state };
}

const roll = () => ({ id: 'l1', name: 'Sticker 3 ft', unit: 'm', kind: 'roll', serviceCode: 'sav-sticker', rollWidthMetres: 42 * 0.0254, stockQuantity: 0, lowStockThreshold: 20, tolerancePercent: 90, version: 1 });
const count = () => ({ id: 'c1', name: 'Heat tape', unit: 'roll', kind: 'count', serviceCode: null, rollWidthMetres: null, stockQuantity: 2, lowStockThreshold: 1, tolerancePercent: 90, version: 1 });

test('rolls cannot be received without the price paid', async () => {
  const { service } = fixture(roll());
  await assert.rejects(service.addRolls('l1', { count: 1, lengthMetres: 50 }, 'o@v.com'), /price/i);
});

test('receiving rolls records the purchase, an expense, and the cost of each metre', async () => {
  const { service, state } = fixture(roll());
  await service.addRolls('l1', { count: 3, lengthMetres: 50, costPesewas: 150000, purchasedOn: '2026-12-01', supplier: 'Acme' }, 'o@v.com');
  assert.equal(state.purchases.length, 1);
  assert.equal(state.expenses.length, 1);
  assert.equal(state.expenses[0].amountPesewas, 150000);
  assert.equal(state.expenses[0].expenseDate, '2026-12-01');
  assert.equal(state.expenses[0].materialPurchaseId, 'p1');
  assert.deepEqual(state.rolls.map((r) => r.unitCostPesewas), [1000, 1000, 1000]);
});

test('restocking a counted material adds the stock, the purchase and the expense', async () => {
  const { service, state } = fixture(count());
  await service.recordPurchase('c1', { quantity: 4, costPesewas: 8000, purchasedOn: '2026-12-02', supplier: '' }, 'o@v.com');
  assert.equal(state.item.stockQuantity, 6);
  assert.equal(state.purchases[0].costPesewas, 8000);
  assert.equal(state.expenses[0].amountPesewas, 8000);
});

test('a roll material cannot be restocked through the plain purchase route', async () => {
  const { service } = fixture(roll());
  await assert.rejects(service.recordPurchase('l1', { quantity: 4, costPesewas: 8000, purchasedOn: '2026-12-02' }, 'o@v.com'), /roll/i);
});

test('a purchase without a price is refused', async () => {
  const { service } = fixture(count());
  await assert.rejects(service.recordPurchase('c1', { quantity: 4, costPesewas: 0, purchasedOn: '2026-12-02' }, 'o@v.com'), /price/i);
});

const fresh = () => ({ id: 'l1', name: 'x', unit: 'm', kind: 'count', stockQuantity: 0, lowStockThreshold: 0, version: 1 });

test('a new material with starting stock needs the price paid', async () => {
  const { service } = fixture(fresh());
  await assert.rejects(service.create({ name: 'Tape', unit: 'roll', stockQuantity: 10, lowStockThreshold: 2 }, 'o@v.com'), /price/i);
  await assert.rejects(service.create({ name: 'Flexy', unit: 'm', stockQuantity: 0, lowStockThreshold: 2, kind: 'roll', rollWidthValue: 4, rollWidthUnit: 'ft', serviceCode: 'flexy-banner', rollCount: 2, rollLengthMetres: 50 }, 'o@v.com'), /price/i);
});

test('a new material with no starting stock needs no price', async () => {
  const { service, state } = fixture(fresh());
  await service.create({ name: 'Tape', unit: 'roll', stockQuantity: 0, lowStockThreshold: 2 }, 'o@v.com');
  assert.equal(state.expenses.length, 0);
});

test('starting stock of a new counted material is a purchase and an expense', async () => {
  const { service, state } = fixture(fresh());
  await service.create({ name: 'Tape', unit: 'roll', stockQuantity: 10, lowStockThreshold: 2, costPesewas: 5000 }, 'o@v.com');
  assert.equal(state.item.stockQuantity, 10);
  assert.equal(state.expenses[0].amountPesewas, 5000);
  assert.equal(state.purchases[0].quantity, 10);
});

test('starting rolls of a new roll material are a purchase and an expense', async () => {
  const { service, state } = fixture(fresh());
  await service.create({ name: 'Flexy', unit: 'm', stockQuantity: 0, lowStockThreshold: 2, kind: 'roll', rollWidthValue: 4, rollWidthUnit: 'ft', serviceCode: 'flexy-banner', rollCount: 2, rollLengthMetres: 50, costPesewas: 200000 }, 'o@v.com');
  assert.equal(state.rolls.length, 2);
  assert.equal(state.expenses[0].amountPesewas, 200000);
});

test('adjusting stock upwards needs the price paid and records it as a purchase and expense', async () => {
  const { service, state } = fixture(count());
  await assert.rejects(service.adjust('c1', { stockQuantity: 5, reason: 'Found more' }, 'o@v.com'), /price/i);
  assert.equal(state.item.stockQuantity, 2);
  await service.adjust('c1', { stockQuantity: 5, reason: 'Bought extra', costPesewas: 3000 }, 'o@v.com');
  assert.equal(state.item.stockQuantity, 5);
  assert.equal(state.purchases[0].quantity, 3);
  assert.equal(state.expenses[0].amountPesewas, 3000);
});

test('adjusting stock downwards or by zero needs no price and makes no expense', async () => {
  const { service, state } = fixture(count());
  await service.adjust('c1', { stockQuantity: 1, reason: 'Damaged' }, 'o@v.com');
  assert.equal(state.item.stockQuantity, 1);
  assert.equal(state.expenses.length, 0);
});

test('a delta adjustment that adds stock also needs the price', async () => {
  const { service } = fixture(count());
  await assert.rejects(service.adjust('c1', { stockQuantity: 2, delta: true, reason: 'Delivery' }, 'o@v.com'), /price/i);
});
