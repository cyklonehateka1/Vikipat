const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateLargeFormat, normalizeSize } = require('../dist');

const rule = (overrides = {}) => ({
  serviceCode: 'flexy-banner',
  serviceName: 'Flexy / Banner',
  version: 1,
  ratesPesewasPerSqFt: { online: 260, walk_in: 260, marketer: 240, employee: 230 },
  designMinimumPesewas: 10000,
  roundingMode: 'nearest_cedi',
  roundingStage: 'line',
  ...overrides,
});

test('matches the supplied 3 ft x 3 ft banner example', () => {
  const result = calculateLargeFormat(rule(), {
    width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: false,
  });
  assert.equal(result.totalAreaSqFt, 9);
  assert.equal(result.basePesewas, 2400);
  assert.equal(result.totalPesewas, 2400);
  assert.equal(result.disposition, 'final');
});

test('matches the supplied 3.5 in x 2 in sticker example', () => {
  const result = calculateLargeFormat(rule({
    serviceCode: 'sav-sticker',
    serviceName: 'SAV / Sticker',
    ratesPesewasPerSqFt: { online: 240, walk_in: 240, marketer: 220, employee: 210 },
  }), {
    width: 3.5, height: 2, unit: 'in', quantity: 100, priceBook: 'walk_in', needsDesign: false,
  });
  assert.equal(result.basePesewas, 1200);
});

test('treats the GH₵100 design fee as provisional until staff confirms it', () => {
  const result = calculateLargeFormat(rule(), {
    width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'online', needsDesign: true,
  });
  assert.equal(result.designFeePesewas, 10000);
  assert.equal(result.disposition, 'provisional');
  assert.deepEqual(result.reviewReasons, ['design_fee_requires_review']);
});

test('accepts a staff-confirmed design fee at or above the minimum', () => {
  const result = calculateLargeFormat(rule(), {
    width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: true, confirmedDesignFeePesewas: 17500,
  });
  assert.equal(result.designFeePesewas, 17500);
  assert.equal(result.disposition, 'final');
});

test('rejects invalid quantities and design fees below the minimum', () => {
  assert.throws(() => calculateLargeFormat(rule(), {
    width: 3, height: 3, unit: 'ft', quantity: 0, priceBook: 'online', needsDesign: false,
  }), /Quantity/);
  assert.throws(() => calculateLargeFormat(rule(), {
    width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'online', needsDesign: true, confirmedDesignFeePesewas: 9999,
  }), /minimum/);
});

test('generates stable fingerprints and changes them when pricing inputs change', () => {
  const input = { width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'online', needsDesign: false };
  const first = calculateLargeFormat(rule(), input);
  const second = calculateLargeFormat(rule(), input);
  const changed = calculateLargeFormat(rule({ version: 2 }), input);
  assert.equal(first.fingerprint, second.fingerprint);
  assert.notEqual(first.fingerprint, changed.fingerprint);
});

test('a customer-priced job is a multiple of 10 pesewas, rounded up', () => {
  for (const [width, height, unit, quantity] of [[3, 3, 'ft', 1], [3.5, 2, 'in', 100], [7.3, 2.9, 'ft', 3], [1, 1, 'in', 1]]) {
    for (const roundingMode of ['nearest_cedi', 'up_to_cedi']) {
      const result = calculateLargeFormat(rule({ roundingMode, designMinimumPesewas: 10050 }), { width, height, unit, quantity, priceBook: 'online', needsDesign: true });
      for (const amount of [result.basePesewas, result.designFeePesewas, result.totalPesewas]) {
        assert.equal(amount % 100, 0, `${amount} pesewas is not a whole cedi`);
      }
    }
  }
});

test('a staff-confirmed design fee rounds up to the whole cedi', () => {
  const result = calculateLargeFormat(rule(), {
    width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: true, confirmedDesignFeePesewas: 17600,
  });
  assert.equal(result.designFeePesewas, 17600);
  assert.equal(result.totalPesewas, 2400 + 17600);
});

test('rejects pesewa rounding for job prices', () => {
  assert.throws(() => calculateLargeFormat(rule({ roundingMode: 'exact_pesewa' }), {
    width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'online', needsDesign: false,
  }), /whole cedi/);
});

const flexy = [[3, 39], [4, 51], [5, 63], [6, 73], [7, 90], [8, 102], [10, 126]].map(([feet, inches]) => ({ feet, inches }));
const sticker = [[3, 42], [4, 50], [5, 60]].map(([feet, inches]) => ({ feet, inches }));
const calc = (r, width, unit = 'ft', height = 3) => calculateLargeFormat(r, { width, height, unit, quantity: 1, priceBook: 'walk_in', needsDesign: false });

test('charges the entered size, not the roll width, when the material has rolls', () => {
  const result = calc(rule({ rolls: sticker }), 3);
  assert.equal(result.rollFeet, 3);
  assert.equal(result.rollWidthInches, 42);
  assert.equal(result.billedWidthInches, 36);
  assert.equal(result.billedHeightInches, 36);
  assert.equal(result.totalAreaSqFt, 9);
  assert.equal(result.basePesewas, 2400);
});

test('a 36 x 48 in sticker is 12 sq ft at 2.40, rounded up to 28.8', () => {
  const result = calculateLargeFormat(rule({ rolls: sticker, ratesPesewasPerSqFt: { online: 240, walk_in: 240, marketer: 220, affiliate: 220, employee: 210 } }), { width: 36, height: 48, unit: 'in', quantity: 1, priceBook: 'walk_in', needsDesign: false });
  assert.equal(result.totalAreaSqFt, 12);
  assert.equal(result.basePesewas, 2900);
});

test('a width just over a nominal roll moves up to the next roll', () => {
  const r = rule({ rolls: sticker });
  assert.equal(calc(r, 3.01).rollWidthInches, 50);
  assert.equal(calc(r, 36, 'in').rollWidthInches, 42);
  assert.equal(calc(r, 37, 'in').rollWidthInches, 50);
  assert.equal(calc(r, 5).rollWidthInches, 60);
  assert.equal(calc(rule({ rolls: flexy }), 8.5).rollWidthInches, 126);
});

test('the height is never rounded or rotated', () => {
  const result = calc(rule({ rolls: flexy }), 2, 'ft', 8);
  assert.equal(result.rollWidthInches, 39);
  assert.equal(result.billedHeightInches, 96);
});

test('a width wider than the widest roll is refused', () => {
  assert.throws(() => calc(rule({ rolls: flexy }), 10.5), (e) => e instanceof RangeError && /10 ft/.test(e.message));
  assert.equal(calc(rule({ rolls: flexy }), 10).rollWidthInches, 126);
});

test('a material without rolls is charged as entered and keeps its fingerprint', () => {
  const plain = calc(rule(), 3);
  assert.equal(plain.rollWidthInches, null);
  assert.equal(plain.totalAreaSqFt, 9);
  assert.equal(plain.fingerprint, calc(rule({ rolls: [] }), 3).fingerprint);
});

test('rejects roll widths that are not positive numbers', () => {
  assert.throws(() => calc(rule({ rolls: [{ feet: 3, inches: 0 }] }), 3), RangeError);
});

test('a roll set to charge at its width bills a full 3 ft job as 40 in wide', () => {
  const rolls = [{ feet: 3, inches: 40, billAtRoll: true }, { feet: 4, inches: 50 }];
  const r = rule({ rolls, ratesPesewasPerSqFt: { online: 240, walk_in: 240, marketer: 220, affiliate: 220, employee: 210 } });
  const three = calculateLargeFormat(r, { width: 36, height: 36, unit: 'in', quantity: 1, priceBook: 'walk_in', needsDesign: false });
  assert.equal(three.billedWidthInches, 40);
  assert.equal(three.basePesewas, 2400);
  const wider = calculateLargeFormat(r, { width: 42, height: 36, unit: 'in', quantity: 1, priceBook: 'walk_in', needsDesign: false });
  assert.equal(wider.billedWidthInches, 42);
});

test('a 16 x 12 in sticker at 6.60 is 8.8, only a full 3 ft job is billed at 40 in', () => {
  const rolls = [{ feet: 3, inches: 40, billAtRoll: true }, { feet: 4, inches: 50 }];
  const r = rule({ rolls, ratesPesewasPerSqFt: { online: 660, walk_in: 660, marketer: 660, affiliate: 660, employee: 660 } });
  const result = calculateLargeFormat(r, { width: 16, height: 12, unit: 'in', quantity: 1, priceBook: 'walk_in', needsDesign: false });
  assert.equal(result.basePesewas, 900);
});

test('any fraction of a tenth of a cedi rounds up', () => {
  const r = rule({ ratesPesewasPerSqFt: { online: 250, walk_in: 250, marketer: 250, affiliate: 250, employee: 250 } });
  const result = calculateLargeFormat(r, { width: 14, height: 12, unit: 'in', quantity: 1, priceBook: 'walk_in', needsDesign: false });
  assert.equal(result.basePesewas, 300);
});

test('every unit is charged on its real area', () => {
  const price = (width, height, unit) => calculateLargeFormat(rule({ ratesPesewasPerSqFt: { online: 1000, walk_in: 1000, marketer: 1000, affiliate: 1000, employee: 1000 } }), { ...normalizeSize(width, height, unit), quantity: 1, priceBook: 'walk_in', needsDesign: false }).totalAreaSqFt;
  const sqFt = 10.7639;
  for (const [w, h, unit] of [[100, 100, 'cm'], [1000, 1000, 'mm'], [1, 1, 'm'], [39.3701, 39.3701, 'in'], [3.28084, 3.28084, 'ft']]) {
    assert.ok(Math.abs(price(w, h, unit) - sqFt) < 0.001, `${w} x ${h} ${unit} gave ${price(w, h, unit)}`);
  }
});

test('a 9 ft flexy job is cut from the 10 ft roll and charged at its 126 in width', () => {
  const rolls = flexy.map((r) => ({ ...r, billAtRoll: true, billAnyWidth: true }));
  const r = rule({ rolls, ratesPesewasPerSqFt: { online: 260, walk_in: 260, marketer: 240, affiliate: 240, employee: 230 } });
  const input = { width: 9, height: 5, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: false };
  const auto = calculateLargeFormat(r, input);
  assert.equal(auto.rollFeet, 10);
  assert.equal(auto.billedWidthInches, 126);
  assert.equal(auto.basePesewas, 13700);
  const small = calculateLargeFormat(r, { ...input, width: 2, height: 5 });
  assert.equal(small.rollFeet, 3);
  assert.equal(small.billedWidthInches, 39);
});

test('with every roll set to charge at its width, only feet jobs pay for the whole roll', () => {
  const rolls = [[3, 40], [4, 50], [5, 60]].map(([feet, inches]) => ({ feet, inches, billAtRoll: true, billAnyWidth: true }));
  const r = rule({ rolls, ratesPesewasPerSqFt: { online: 660, walk_in: 660, marketer: 660, affiliate: 660, employee: 660 } });
  const price = (width, height, unit) => calculateLargeFormat(r, { width, height, unit, quantity: 1, priceBook: 'walk_in', needsDesign: false });
  assert.equal(price(16, 12, 'in').basePesewas, 900);
  assert.equal(price(3.5, 1, 'ft').billedWidthInches, 50);
  assert.equal(price(42, 12, 'in').billedWidthInches, 42);
  assert.equal(price(36, 12, 'in').billedWidthInches, 40);
  assert.equal(price(2, 1, 'ft').billedWidthInches, 40);
});

test('staff can choose a wider roll, never a narrower one', () => {
  const rolls = flexy.map((r) => ({ ...r, billAtRoll: true, billAnyWidth: true }));
  const r = rule({ rolls });
  const input = { width: 5, height: 5, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: false };
  assert.equal(calculateLargeFormat(r, input).rollFeet, 5);
  const wider = calculateLargeFormat(r, { ...input, rollFeet: 7 });
  assert.equal(wider.rollFeet, 7);
  assert.equal(wider.billedWidthInches, 90);
  assert.throws(() => calculateLargeFormat(r, { ...input, rollFeet: 4 }), /narrower than the job/);
  assert.throws(() => calculateLargeFormat(r, { ...input, rollFeet: 9 }), /no 9 ft roll/);
});

test('metric sizes convert to inches for small jobs and feet for large ones', () => {
  assert.deepEqual(normalizeSize(254, 127, 'mm'), { width: 10, height: 5, unit: 'in' });
  assert.deepEqual(normalizeSize(91.44, 152.4, 'cm'), { width: 3, height: 5, unit: 'ft' });
  assert.deepEqual(normalizeSize(2, 1, 'm'), { width: 6.56167979003, height: 3.28083989501, unit: 'ft' });
  assert.deepEqual(normalizeSize(3, 4, 'ft'), { width: 3, height: 4, unit: 'ft' });
});
