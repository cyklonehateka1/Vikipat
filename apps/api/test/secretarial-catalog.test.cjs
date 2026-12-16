const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SECRETARIAL_SEED } = require('../dist/migrations/1720000042000-SecretarialServices');

test('the secretarial catalogue has unique codes and whole-pesewa prices', () => {
  assert.equal(new Set(SECRETARIAL_SEED.map((s) => s.code)).size, SECRETARIAL_SEED.length);
  for (const s of SECRETARIAL_SEED) {
    assert.ok(Number.isInteger(s.light) && s.light > 0, s.code);
    assert.ok(s.generator === null || (Number.isInteger(s.generator) && s.generator > 0), s.code);
  }
});

test('the printed list is carried over', () => {
  const by = Object.fromEntries(SECRETARIAL_SEED.map((s) => [s.code, s]));
  assert.equal(by['bw-copy-a4-front'].light, 100);
  assert.equal(by['bw-copy-a4-front'].generator, 150);
  assert.equal(by['binding-a4-51'].light, 3800);
  assert.equal(by['binding-a3-28'].light, 3000);
  assert.equal(by['lamination-a3'].generator, null);
  assert.equal(SECRETARIAL_SEED.filter((s) => s.category.startsWith('Binding')).length, 29);
});
