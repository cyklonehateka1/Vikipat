const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateLargeFormat } = require('../dist');

const finishing = {
  lamination: { ratePesewasPerSqFt: 150 },
  cutting: { ratePesewasPerSqFt: 120 },
  eyelets: { extraPesewasEach: 100, freeBands: [{ upToSqFt: 6, free: 4 }, { upToSqFt: 20, free: 6 }, { upToSqFt: 60, free: 10 }] },
};
const rule = (overrides = {}) => ({
  serviceCode: 'flexy-banner', serviceName: 'Flexy / Banner', version: 1,
  ratesPesewasPerSqFt: { online: 260, walk_in: 260, marketer: 240, affiliate: 235, employee: 230 },
  designMinimumPesewas: 10000, roundingMode: 'nearest_cedi', roundingStage: 'line', finishing,
  ...overrides,
});
const job = (overrides = {}) => ({ width: 3, height: 6, unit: 'ft', quantity: 1, priceBook: 'walk_in', needsDesign: false, ...overrides });

test('a job with no finishing is priced as before', () => {
  const result = calculateLargeFormat(rule(), job());
  assert.equal(result.basePesewas, 4700);
  assert.equal(result.finishingPesewas, 0);
  assert.equal(result.totalPesewas, 4700);
});

test('lamination is charged by the area printed', () => {
  const result = calculateLargeFormat(rule(), job({ finishing: { lamination: true } }));
  assert.equal(result.finishingPesewas, 2700);
  assert.equal(result.totalPesewas, 4700 + 2700);
  assert.equal(result.finishing.lamination.pesewas, 2700);
});

test('cutting is charged by the area and carries no method for the customer', () => {
  const result = calculateLargeFormat(rule(), job({ finishing: { cutting: true } }));
  assert.equal(result.finishingPesewas, 2200);
  assert.equal(result.finishing.cutting.pesewas, 2200);
});

test('eyelets up to the free number for the size cost nothing', () => {
  const result = calculateLargeFormat(rule(), job({ finishing: { eyelets: 6 } }));
  assert.equal(result.finishing.eyelets.free, 6);
  assert.equal(result.finishing.eyelets.extra, 0);
  assert.equal(result.finishingPesewas, 0);
});

test('each eyelet over the free number is charged, so more eyelets cost more', () => {
  const ten = calculateLargeFormat(rule(), job({ finishing: { eyelets: 10 } }));
  const fourteen = calculateLargeFormat(rule(), job({ finishing: { eyelets: 14 } }));
  assert.equal(ten.finishing.eyelets.extra, 4);
  assert.equal(ten.finishingPesewas, 400);
  assert.equal(fourteen.finishingPesewas, 800);
});

test('a bigger banner gets more free eyelets', () => {
  const small = calculateLargeFormat(rule(), job({ width: 2, height: 3, finishing: { eyelets: 8 } }));
  const large = calculateLargeFormat(rule(), job({ width: 5, height: 8, finishing: { eyelets: 8 } }));
  assert.equal(small.finishing.eyelets.free, 4);
  assert.equal(large.finishing.eyelets.free, 10);
  assert.equal(large.finishing.eyelets.extra, 0);
});

test('a banner past the last size band uses that band\'s free eyelets', () => {
  const result = calculateLargeFormat(rule(), job({ width: 10, height: 20, finishing: { eyelets: 12 } }));
  assert.equal(result.finishing.eyelets.free, 10);
  assert.equal(result.finishing.eyelets.extra, 2);
});

test('eyelets are counted per piece', () => {
  const result = calculateLargeFormat(rule(), job({ quantity: 3, finishing: { eyelets: 8 } }));
  assert.equal(result.finishing.eyelets.extra, 2);
  assert.equal(result.finishingPesewas, 600);
});

test('finishing is added to the total with the print and design', () => {
  const result = calculateLargeFormat(rule(), job({ needsDesign: true, finishing: { lamination: true, eyelets: 8 } }));
  assert.equal(result.totalPesewas, result.basePesewas + result.designFeePesewas + result.finishingPesewas);
});

test('a finishing option the material does not offer is refused', () => {
  assert.throws(() => calculateLargeFormat(rule({ finishing: { cutting: finishing.cutting } }), job({ finishing: { lamination: true } })), /Lamination is not available/);
});

test('finishing changes the fingerprint', () => {
  const plain = calculateLargeFormat(rule(), job());
  const laminated = calculateLargeFormat(rule(), job({ finishing: { lamination: true } }));
  assert.notEqual(plain.fingerprint, laminated.fingerprint);
});

test('the affiliate price book has its own rate', () => {
  const result = calculateLargeFormat(rule(), job({ priceBook: 'affiliate' }));
  assert.equal(result.ratePesewasPerSqFt, 235);
  assert.equal(result.basePesewas, 4200);
});
