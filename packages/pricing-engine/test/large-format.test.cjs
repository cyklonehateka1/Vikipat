const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateLargeFormat } = require('../dist');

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
  assert.equal(result.basePesewas, 2300);
  assert.equal(result.totalPesewas, 2300);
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

test('a customer-priced job is a whole number of cedis', () => {
  for (const [width, height, unit, quantity] of [[3, 3, 'ft', 1], [3.5, 2, 'in', 100], [7.3, 2.9, 'ft', 3], [1, 1, 'in', 1]]) {
    for (const roundingMode of ['nearest_cedi', 'up_to_cedi']) {
      const result = calculateLargeFormat(rule({ roundingMode, designMinimumPesewas: 10050 }), { width, height, unit, quantity, priceBook: 'online', needsDesign: true });
      for (const amount of [result.basePesewas, result.designFeePesewas, result.totalPesewas]) {
        assert.equal(amount % 100, 0, `${amount} pesewas is not a whole cedi`);
      }
    }
  }
});

test('a staff-confirmed design fee keeps its pesewas', () => {
  const result = calculateLargeFormat(rule(), {
    width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: true, confirmedDesignFeePesewas: 17550,
  });
  assert.equal(result.designFeePesewas, 17550);
  assert.equal(result.totalPesewas, 2300 + 17550);
});

test('rejects pesewa rounding for job prices', () => {
  assert.throws(() => calculateLargeFormat(rule({ roundingMode: 'exact_pesewa' }), {
    width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'online', needsDesign: false,
  }), /whole cedi/);
});

test('charges the width of 3 ft as 40 in, and not the height, when the material bills 40/3 inches per foot', () => {
  const result = calculateLargeFormat(rule({ billedInchesPerFoot: 40 / 3 }), {
    width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: false,
  });
  assert.equal(result.billedWidthInches, 40);
  assert.equal(result.billedHeightInches, 36);
  assert.equal(result.totalAreaSqFt, Number(((40 * 36) / 144).toFixed(6)));
  assert.equal(result.basePesewas, 2600);
});

test('the extra length scales with the width and applies to inch entries too', () => {
  const r = rule({ billedInchesPerFoot: 40 / 3 });
  const six = calculateLargeFormat(r, { width: 6, height: 1, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: false });
  assert.equal(six.billedWidthInches, 80);
  assert.equal(six.billedHeightInches, 12);
  const inches = calculateLargeFormat(r, { width: 36, height: 36, unit: 'in', quantity: 1, priceBook: 'walk_in', needsDesign: false });
  assert.equal(inches.billedWidthInches, 40);
  assert.equal(inches.billedHeightInches, 36);
  assert.equal(inches.totalAreaSqFt, Number(((40 * 36) / 144).toFixed(6)));
});

test('defaults to 12 inches per foot and keeps existing fingerprints', () => {
  const input = { width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: false };
  const plain = calculateLargeFormat(rule(), input);
  const explicit = calculateLargeFormat(rule({ billedInchesPerFoot: 12 }), input);
  assert.equal(plain.totalAreaSqFt, 9);
  assert.equal(plain.fingerprint, explicit.fingerprint);
  assert.equal(plain.billedWidthInches, 36);
});

test('rejects a billed length that is not a positive number', () => {
  const input = { width: 3, height: 3, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: false };
  assert.throws(() => calculateLargeFormat(rule({ billedInchesPerFoot: 0 }), input), RangeError);
});
