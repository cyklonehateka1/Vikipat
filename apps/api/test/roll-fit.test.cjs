const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { rollFit, stockServiceCode } = require('../dist/roll-fit');
const { MaterialService } = require('../dist/material.service');
const { MaterialItem, ProductionJob, MaterialStockActivity, MaterialConsumption, MaterialPurchase, MaterialRoll } = require('../dist/entities');

const widths = [39, 51, 63];

test('millimetres and centimetres are read as such, not as feet', () => {
  assert.equal(rollFit({ width: 900, unit: 'mm' }, 39, widths), '');
  assert.equal(rollFit({ width: 90, unit: 'cm' }, 39, widths), '');
  assert.equal(rollFit({ width: 1500, unit: 'mm' }, 39, widths), 'too_small');
});

test('a job wider than the roll does not fit', () => {
  assert.equal(rollFit({ width: 5, unit: 'ft' }, 51, widths), 'too_small');
});

test('a roll much wider than needed, when a narrower one would fit, is too big', () => {
  assert.equal(rollFit({ width: 3, unit: 'ft' }, 63, widths), 'too_big');
});

test('the narrowest roll that fits is the right one', () => {
  assert.equal(rollFit({ width: 3, unit: 'ft' }, 39, widths), '');
  assert.equal(rollFit({ width: 4, unit: 'ft' }, 51, widths), '');
});

test('widths in inches and centimetres are worked out the same way', () => {
  assert.equal(rollFit({ width: 40, unit: 'in' }, 39, widths), 'too_small');
  assert.equal(rollFit({ width: 100, unit: 'cm' }, 39, widths), '');
});

test('a job with no width gives no warning', () => {
  assert.equal(rollFit({}, 63, widths), '');
});

test('die-cut services draw on their base material', () => {
  assert.equal(stockServiceCode('cutting-sav'), 'sav-sticker');
  assert.equal(stockServiceCode('cutting-tsav'), 'transparent-sav');
  assert.equal(stockServiceCode('flexy-banner'), 'flexy-banner');
});

const admin = { email: 'worker@v.com', role: 'admin', departmentId: null, strict: true };
function fixture(width, unit = 'ft') {
  const state = { item: { id: 'm1', name: 'Flexy 5 ft', unit: 'm', kind: 'roll', serviceCode: 'flexy-banner', rollWidthMetres: 63 * 0.0254, stockQuantity: 50, version: 1 }, roll: { id: 'r1', materialItemId: 'm1', label: 'Roll 1', remainingMetres: 50, widthInches: 63, unitCostPesewas: 1000, version: 1 }, consumption: [] };
  const lines = [{ serviceCode: 'flexy-banner', kind: 'roll', rollWidthMetres: 39 * 0.0254 }, { serviceCode: 'flexy-banner', kind: 'roll', rollWidthMetres: 51 * 0.0254 }, state.item];
  const repos = new Map([
    [MaterialItem, { findOne: async () => state.item, save: async (m) => m, find: async () => lines }],
    [ProductionJob, { findOne: async () => ({ id: 'j', jobNumber: 'J1', serviceCode: 'flexy-banner', departmentId: null, specification: JSON.stringify({ width, unit }) }) }],
    [MaterialRoll, { find: async () => [state.roll], save: async (r) => r }],
    [MaterialStockActivity, { create: (d) => d, save: async (d) => d }],
    [MaterialPurchase, { findOne: async () => null }],
    [MaterialConsumption, { create: (d) => d, save: async (d) => { state.consumption.push(d); return d; } }],
  ]);
  const manager = { connection: { options: { type: 'sqlite' } }, getRepository: (e) => repos.get(e) };
  return { service: new MaterialService({ manager: { transaction: async (fn) => fn(manager) } }, null, null), state };
}

test('using a roll that is too wide is refused with a warning until it is bypassed, and the bypass is recorded', async () => {
  const { service, state } = fixture(3);
  const attempt = { materialItemId: 'm1', rollId: 'r1', quantity: 2, unit: 'm' };
  await assert.rejects(service.logConsumption('j', attempt, admin), (e) => e.getResponse().fitWarning === 'too_big');
  assert.equal(state.consumption.length, 0);
  await service.logConsumption('j', { ...attempt, bypassFit: true }, admin);
  assert.equal(state.consumption[0].fitWarning, 'too_big');
  assert.equal(state.consumption[0].fitBypassed, true);
  assert.equal(state.consumption[0].recordedBy, 'worker@v.com');
});

test('a roll that fits records no warning', async () => {
  const { service, state } = fixture(5);
  await service.logConsumption('j', { materialItemId: 'm1', rollId: 'r1', quantity: 2, unit: 'm' }, admin);
  assert.equal(state.consumption[0].fitWarning, '');
  assert.equal(state.consumption[0].fitBypassed, false);
});

test('a roll of a different material than the job was sold on is refused', async () => {
  const { service, state } = fixture(5);
  state.item.serviceCode = 'sav-sticker';
  await assert.rejects(service.logConsumption('j', { materialItemId: 'm1', rollId: 'r1', quantity: 2, unit: 'm', bypassFit: true }, admin), /material/i);
});
