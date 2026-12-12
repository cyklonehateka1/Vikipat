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

test('a 3 ft job on sticker stock is cut from the 40 in roll and charged as 40 in wide', async () => {
  const q = await quote(rule());
  assert.equal(q.rollWidthInches, 40);
  assert.equal(q.billedWidthInches, 40);
  assert.equal(q.billedHeightInches, 36);
  assert.equal(q.basePesewas, 2600);
});

test('a 3.01 ft job moves up to the 4 ft roll', async () => {
  const q = await quote(rule(), 3.01);
  assert.equal(q.rollWidthInches, 50);
});

test('a job wider than the widest roll is a bad request that names the limit', async () => {
  await assert.rejects(quote(rule(), 6), (e) => e.getStatus() === 400 && /5 ft/.test(e.message));
});

test('a material with no rolls is charged as entered', async () => {
  const q = await quote(rule({ rolls: '[]' }));
  assert.equal(q.rollWidthInches, null);
  assert.equal(q.basePesewas, 2340);
});

test('roll widths are listed narrowest first and cannot repeat', () => {
  assert.deepEqual(sortedRolls([{ feet: 5, inches: 60 }, { feet: 3, inches: 42 }]).map((r) => r.feet), [3, 5]);
  assert.throws(() => sortedRolls([{ feet: 3, inches: 42 }, { feet: 3, inches: 40 }]), /only be listed once/);
  assert.deepEqual(parseRolls('not json'), []);
});

test('the standard roll lists match the shop sizes', () => {
  assert.deepEqual(DEFAULT_ROLLS['flexy-banner'].rolls.map((r) => r.inches), [39, 51, 63, 73, 90, 102, 126]);
  assert.deepEqual(DEFAULT_ROLLS['sav-sticker'].rolls.map((r) => r.inches), [40, 50, 60]);
  assert.deepEqual(DEFAULT_ROLLS['ash-back-pvc'].rolls.map((r) => r.inches), [42, 50, 60]);
  assert.equal(DEFAULT_ROLLS['photopaper'].lengthMetres, 30);
});

test('seeding standard rolls also fills an open draft so publishing it cannot wipe them', async () => {
  const { PricingAdminService } = require('../dist/pricing-admin.service');
  const saved = [];
  const rules = { findOneBy: async ({ code }) => (code === 'sav-sticker' ? { id: 'r1', code, rolls: '[]' } : null), save: async (r) => { saved.push(['rule', r]); return r; } };
  const drafts = { findOneBy: async () => ({ id: 'd1', ruleId: 'r1', rolls: '[]' }), save: async (d) => { saved.push(['draft', d]); return d; } };
  const service = new PricingAdminService(rules, drafts, null, null);
  await service.seedDefaultRolls();
  const draft = saved.find(([kind]) => kind === 'draft')[1];
  assert.deepEqual(JSON.parse(draft.rolls).map((r) => r.inches), [40, 50, 60]);
  assert.equal(JSON.parse(saved.find(([kind]) => kind === 'rule')[1].rolls).length, 3);
});

test('a rule that already has rolls is left alone', async () => {
  const { PricingAdminService } = require('../dist/pricing-admin.service');
  const saved = [];
  const rules = { findOneBy: async ({ code }) => ({ id: 'r1', code, rolls: JSON.stringify([{ feet: 3, inches: 40 }]) }), save: async (r) => { saved.push(r); return r; } };
  const service = new PricingAdminService(rules, { findOneBy: async () => null, save: async (d) => d }, null, null);
  await service.seedDefaultRolls();
  assert.equal(saved.length, 0);
});

test('a 9 ft flexy job is cut from the 10 ft roll and charged at its 126 in width', async () => {
  const flexy = rule({ code: 'flexy-banner', name: 'Flexy', rolls: JSON.stringify(DEFAULT_ROLLS['flexy-banner'].rolls) });
  const q = await new OrderService({ findOneBy: async () => flexy }).estimate({ serviceCode: 'flexy-banner', quantity: 1, width: 9, height: 5, unit: 'ft' });
  assert.equal(q.rollFeet, 10);
  assert.equal(q.billedWidthInches, 126);
  assert.equal(q.basePesewas, 13650);
});

test('staff can choose a wider roll when the order is taken', async () => {
  const flexy = rule({ code: 'flexy-banner', name: 'Flexy', rolls: JSON.stringify(DEFAULT_ROLLS['flexy-banner'].rolls) });
  const service = new OrderService({ findOneBy: async () => flexy });
  const q = await service.estimate({ serviceCode: 'flexy-banner', quantity: 1, width: 5, height: 5, unit: 'ft', rollFeet: 7 });
  assert.equal(q.rollFeet, 7);
  assert.equal(q.billedWidthInches, 90);
  await assert.rejects(service.estimate({ serviceCode: 'flexy-banner', quantity: 1, width: 5, height: 5, unit: 'ft', rollFeet: 4 }), (e) => e.getStatus() === 400 && /narrower/.test(e.message));
});
