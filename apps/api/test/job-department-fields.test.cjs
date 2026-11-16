const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { OrderLineItemDto } = require('../dist/dto');

test('order lines accept the two new department kinds', () => {
  const errors = (body) => validateSync(plainToInstance(OrderLineItemDto, body)).map((e) => e.property);
  assert.ok(!errors({ type: 'customization', name: 'Mug printing', quantity: 1, unitPricePesewas: 5000 }).includes('type'));
  assert.ok(!errors({ type: 'secretarial', name: 'Binding job', quantity: 1, unitPricePesewas: 2000 }).includes('type'));
});
