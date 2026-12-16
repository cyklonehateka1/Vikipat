const test = require('node:test');
const assert = require('node:assert/strict');
const { priceSecretarial } = require('../dist');

const copy = { lightPesewas: 100, generatorPesewas: 150 };
const percent = { active: true, minQuantity: 20, type: 'percent', value: 10 };

test('the power source picks the price column', () => {
  assert.equal(priceSecretarial(copy, 'light', 1).unitPricePesewas, 100);
  assert.equal(priceSecretarial(copy, 'generator', 1).unitPricePesewas, 150);
});

test('a service with one price costs the same on either power source', () => {
  assert.equal(priceSecretarial({ lightPesewas: 300, generatorPesewas: null }, 'generator', 2).totalPesewas, 600);
});

test('no discount below the minimum quantity, and the discount starts at it', () => {
  assert.equal(priceSecretarial(copy, 'light', 19, percent).discountPesewas, 0);
  const at20 = priceSecretarial(copy, 'light', 20, percent);
  assert.equal(at20.discountPesewas, 200);
  assert.equal(at20.totalPesewas, 1800);
  assert.equal(at20.discounted, true);
});

test('an amount discount comes off each unit and never below zero', () => {
  const amount = { active: true, minQuantity: 20, type: 'amount_per_unit', value: 20 };
  assert.equal(priceSecretarial(copy, 'light', 20, amount).totalPesewas, 1600);
  assert.equal(priceSecretarial(copy, 'light', 20, { ...amount, value: 500 }).totalPesewas, 0);
});

test('a switched-off discount is ignored', () => {
  assert.equal(priceSecretarial(copy, 'light', 50, { ...percent, active: false }).discountPesewas, 0);
});
