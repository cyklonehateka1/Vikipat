import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanSelection, describeFinishing, freeEyelets, priceFinishing } from '../src/lib/finishing.ts';
import type { PrintMaterial } from '../src/types/pricing.ts';

// The same numbers the API's pricing engine is tested with, so the two stay in step.
const material: PrintMaterial = {
  code: 'flexy-banner', name: 'Flexy', category: 'banner', description: '', typicalUses: '', outcomes: [],
  ratePesewasPerSqFt: 260, designMinimumPesewas: 10000,
  finishing: {
    lamination: { ratePesewasPerSqFt: 150 },
    cutting: { ratePesewasPerSqFt: 120 },
    eyelets: { extraPesewasEach: 100, freeBands: [{ upToSqFt: 6, free: 4 }, { upToSqFt: 20, free: 6 }, { upToSqFt: 60, free: 10 }] },
  },
};

// The banner the engine tests use: 3 x 6 ft, so 18 sq ft a piece.
const price = (qty: number, selection: Parameters<typeof priceFinishing>[1], m: PrintMaterial = material) =>
  priceFinishing(m, selection, 18, 18 * qty, qty);

test('an order with no finishing costs nothing extra', () => {
  assert.equal(price(1, undefined).pesewas, 0);
});

test('lamination and cutting are charged by area', () => {
  const quote = price(1, { lamination: true, cutting: true });
  assert.equal(quote.breakdown.lamination?.pesewas, 2700);
  assert.equal(quote.breakdown.cutting?.pesewas, 2200);
  assert.equal(quote.pesewas, 2700 + 2200);
});

test('only eyelets over the free number for the size are charged, per piece', () => {
  assert.equal(freeEyelets(material.finishing!, 18), 6);
  const quote = price(3, { eyelets: 8 });
  assert.equal(quote.breakdown.eyelets?.extra, 2);
  assert.equal(quote.pesewas, 600);
});

test('a bigger banner is given more free eyelets', () => {
  assert.equal(freeEyelets(material.finishing!, 6), 4);
  assert.equal(freeEyelets(material.finishing!, 40), 10);
  assert.equal(freeEyelets(material.finishing!, 500), 10);
});

test('finishing the material does not offer is ignored', () => {
  const plain = { ...material, finishing: undefined };
  assert.equal(price(1, { lamination: true }, plain).pesewas, 0);
});

test('the selection sent to the API drops anything not ticked', () => {
  assert.equal(cleanSelection({ lamination: false, cutting: false, eyelets: 0 }), undefined);
  assert.deepEqual(cleanSelection({ lamination: true, cutting: false, eyelets: 8.9 }), { lamination: true, eyelets: 8 });
});

test('the cart says what was chosen in plain words', () => {
  const quote = price(1, { lamination: true, eyelets: 8 });
  assert.equal(describeFinishing({ lamination: true, eyelets: 8 }, quote.breakdown), 'Lamination, 8 eyelets (2 extra)');
});
