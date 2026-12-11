const test = require('node:test');
const assert = require('node:assert/strict');
const { dtfFilmMetres, dtfRollWidthMetres } = require('../dist/dtf-film');

test('film length comes from the printed length of the piece', () => {
  assert.equal(dtfFilmMetres('A4', 1), 0.29);
  assert.equal(dtfFilmMetres('A3', 10), 4.06);
  assert.equal(dtfFilmMetres('A2', 2), 1.15);
  assert.equal(dtfFilmMetres('A1', 1), 0.83);
  assert.equal(dtfFilmMetres('A5', 1), null);
  assert.equal(dtfFilmMetres('A4', 0), null);
});

test('A4 and A3 use the narrow roll, A2 and A1 the wide one', () => {
  assert.deepEqual(['A4', 'A3', 'A2', 'A1'].map(dtfRollWidthMetres), [0.3, 0.3, 0.6, 0.6]);
});
