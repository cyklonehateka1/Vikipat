const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { stockLineSeeds } = require('../dist/material-stock-seed');
const { MaterialService } = require('../dist/material.service');
const { ServicePriceRule } = require('../dist/entities');

const rules = [
  { code: 'flexy-banner', name: 'Flexy / Banner' },
  { code: 'sav-sticker', name: 'SAV' },
  { code: 'ash-back-pvc', name: 'Ash Back PVC' },
  { code: 'cutting-sav', name: 'Die-Cut SAV' },
  { code: 'cutting-only', name: 'Cutting only' },
];

test('flexy comes in seven widths, in the owner\'s real inches', () => {
  const flexy = stockLineSeeds(rules).filter((s) => s.serviceCode === 'flexy-banner');
  assert.deepEqual(flexy.map((s) => [s.feet, s.widthInches]), [[3, 39], [4, 51], [5, 63], [6, 73], [7, 90], [8, 102], [10, 126]]);
  assert.ok(flexy.every((s) => s.lengthMetres === 50));
});

test('stickers and vinyl come in 42, 50 and 60 inches, and PVC rolls are 30 metres', () => {
  const sav = stockLineSeeds(rules).filter((s) => s.serviceCode === 'sav-sticker');
  assert.deepEqual(sav.map((s) => s.widthInches), [42, 50, 60]);
  const pvc = stockLineSeeds(rules).filter((s) => s.serviceCode === 'ash-back-pvc');
  assert.ok(pvc.every((s) => s.lengthMetres === 30));
});

test('die-cut and cutting-only services share stock with their base material and get no lines of their own', () => {
  const codes = new Set(stockLineSeeds(rules).map((s) => s.serviceCode));
  assert.ok(!codes.has('cutting-sav') && !codes.has('cutting-only'));
});

test('seeding adds only the lines that are missing and never touches existing ones', async () => {
  const saved = [];
  const existing = [{ serviceCode: 'sav-sticker', rollWidthMetres: 50 * 0.0254 }];
  const repo = { find: async () => existing, create: (d) => ({ ...d }), save: async (m) => { saved.push(m); return m; },
    manager: { getRepository: (e) => (e === ServicePriceRule ? { find: async () => rules } : null) } };
  const service = new MaterialService(repo, null, null, null, null, null, null, null, null);
  await service.seedStockLines();
  assert.equal(saved.filter((m) => m.serviceCode === 'sav-sticker').length, 2);
  assert.equal(saved.filter((m) => m.serviceCode === 'flexy-banner').length, 7);
  assert.ok(saved.every((m) => m.kind === 'roll' && m.stockQuantity === 0 && m.unit === 'm' && m.lowStockNotifiedAt));
  const before = saved.length;
  existing.push(...saved);
  await service.seedStockLines();
  assert.equal(saved.length, before);
});
