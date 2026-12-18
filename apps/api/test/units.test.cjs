const { test } = require('node:test');
const assert = require('node:assert/strict');
const { convertQuantity, sameUnit, unitChoices } = require('@vikipat/domain');

test('lengths, areas, volumes and weights convert within their kind', () => {
  assert.equal(convertQuantity(250, 'cm', 'm'), 2.5);
  assert.equal(convertQuantity(1, 'yd', 'ft'), 3);
  assert.equal(Math.round(convertQuantity(1, 'sq m', 'sq ft') * 1000) / 1000, 10.764);
  assert.equal(convertQuantity(500, 'ml', 'litres'), 0.5);
  assert.equal(convertQuantity(2, 'kg', 'g'), 2000);
});

test('units of different kinds, and counted units, do not convert', () => {
  assert.equal(convertQuantity(1, 'm', 'sq ft'), null);
  assert.equal(convertQuantity(1, 'kg', 'sheet'), null);
  assert.equal(convertQuantity(3, 'sheet', 'Sheet'), 3);
});

test('stock wording like metres or Sq. Ft matches the short forms', () => {
  assert.equal(sameUnit('metres', 'm'), true);
  assert.equal(sameUnit('Sq. Ft', 'sq ft'), true);
  assert.equal(sameUnit('sq ft', 'sq m'), false);
});

test('a stock unit is offered first, then the units it converts to; counted units only themselves', () => {
  assert.deepEqual(unitChoices('metres').slice(0, 2), ['metres', 'cm']);
  assert.equal(unitChoices('metres').includes('m'), false);
  assert.deepEqual(unitChoices('sheet'), ['sheet']);
});
