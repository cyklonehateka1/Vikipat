const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { OrderService } = require('../dist/order.service');
const { parseRolls, sortedRolls, DEFAULT_ROLLS, STICKER_ROLLS } = require('../dist/roll-sizes');

const rule = (overrides = {}) => ({
  code: 'sav-sticker', name: 'SAV / Sticker', version: 1, active: true,
  onlineRatePesewas: 260, walkInRatePesewas: 260, marketerRatePesewas: 240, employeeRatePesewas: 230,
  designMinimumPesewas: 10000, roundingMode: 'nearest_cedi', allowCustomSize: true, fixedSizes: '',
  rolls: JSON.stringify(STICKER_ROLLS), ...overrides,
});
const quote = (current, width = 3, height = 3, unit = 'ft') => new OrderService({ findOneBy: async () => current })
  .estimate({ serviceCode: 'sav-sticker', quantity: 1, width, height, unit });

test('a 3 ft job on sticker stock is charged the 42 in roll', async () => {
  const q = await quote(rule());
  assert.equal(q.rollWidthInches, 42);
  assert.equal(q.billedHeightInches, 36);
  assert.equal(q.basePesewas, 2700);
});

test('a 3.01 ft job moves up to the 4 ft roll and is charged 50 in', async () => {
  const q = await quote(rule(), 3.01);
  assert.equal(q.rollWidthInches, 50);
});

test('a job wider than the widest roll is a bad request that names the limit', async () => {
  await assert.rejects(quote(rule(), 6), (e) => e.getStatus() === 400 && /5 ft/.test(e.message));
});

test('a material with no rolls is charged as entered', async () => {
  const q = await quote(rule({ rolls: '[]' }));
  assert.equal(q.rollWidthInches, null);
  assert.equal(q.basePesewas, 2300);
});

test('roll widths are listed narrowest first and cannot repeat', () => {
  assert.deepEqual(sortedRolls([{ feet: 5, inches: 60 }, { feet: 3, inches: 42 }]).map((r) => r.feet), [3, 5]);
  assert.throws(() => sortedRolls([{ feet: 3, inches: 42 }, { feet: 3, inches: 40 }]), /only be listed once/);
  assert.deepEqual(parseRolls('not json'), []);
});

test('the standard roll lists match the shop sizes', () => {
  assert.deepEqual(DEFAULT_ROLLS['flexy-banner'].rolls.map((r) => r.inches), [39, 51, 63, 73, 90, 102, 126]);
  assert.deepEqual(DEFAULT_ROLLS['sav-sticker'].rolls.map((r) => r.inches), [42, 50, 60]);
  assert.equal(DEFAULT_ROLLS['photopaper'].lengthMetres, 30);
});
