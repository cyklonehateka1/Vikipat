const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { OrderService } = require('../dist/order.service');

const rule = (overrides = {}) => ({
  code: 'sav-sticker', name: 'SAV / Sticker', version: 1, active: true,
  onlineRatePesewas: 260, walkInRatePesewas: 260, marketerRatePesewas: 240, employeeRatePesewas: 230,
  designMinimumPesewas: 10000, roundingMode: 'nearest_cedi', allowCustomSize: true, fixedSizes: '',
  billedInchesPerFoot: 12, ...overrides,
});
const quote = (current) => new OrderService({ findOneBy: async () => current })
  .estimate({ serviceCode: 'sav-sticker', quantity: 1, width: 3, height: 3, unit: 'ft' });

test('a material billed at 40/3 inches per foot charges a 3 ft width as 40 in and leaves the height', async () => {
  const q = await quote(rule({ billedInchesPerFoot: 40 / 3 }));
  assert.equal(q.billedWidthInches, 40);
  assert.equal(q.billedHeightInches, 36);
  assert.equal(q.basePesewas, 2600);
});

test('a normal material still charges 3 ft as 36 in', async () => {
  const q = await quote(rule());
  assert.equal(q.billedWidthInches, 36);
  assert.equal(q.basePesewas, 2300);
});
