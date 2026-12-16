import { describe, expect, it } from 'vitest';
import { priceOrder, type PricingData } from './localPricing';
import type { PricingRule } from './PricingStudio';

const rule = (over: Partial<PricingRule> = {}) => ({
  id: 'r', code: 'sav-sticker', name: 'SAV / Sticker', material: 'vinyl', version: 1, allowCustomSize: true, fixedSizes: [],
  employeeRatePesewas: 660, marketerRatePesewas: 660, affiliateRatePesewas: 660, walkInRatePesewas: 660, onlineRatePesewas: 660,
  designMinimumPesewas: 10000, roundingMode: 'nearest_cedi', rolls: [{ feet: 3, inches: 40, billAtRoll: true }, { feet: 4, inches: 50 }],
  rollLengthMetres: 50, active: true, updatedAt: '', draft: null, ...over,
}) as PricingRule;

const data = (over: Partial<PricingData> = {}): PricingData => ({ rules: [rule()], finishing: [], pullups: [], dtf: [], products: [], ...over });
const sticker = (width: number, height: number, unit: 'ft' | 'in' = 'in') => ({
  source: 'walk_in', items: [{ type: 'large_format', serviceCode: 'sav-sticker', width, height, unit, quantity: 1, needsDesign: false }],
});

describe('pricing an order in the app', () => {
  it('prices a 16 x 12 in sticker on the size entered', () => {
    expect(priceOrder(sticker(16, 12), data()).totalPesewas).toBe(900);
  });
  it('bills a full 3 ft job as 40 in wide', () => {
    expect(priceOrder(sticker(3, 3, 'ft'), data()).totalPesewas).toBe(6600);
  });
  it('rounds up to one decimal', () => {
    expect(priceOrder(sticker(14, 12), data({ rules: [rule({ walkInRatePesewas: 250 })] })).totalPesewas).toBe(300);
  });
  it('prices flexy at the roll it is cut from, and honours a wider roll chosen by staff', () => {
    const flexyRolls = [[3, 39], [4, 51], [5, 63], [6, 73], [7, 90], [8, 102], [10, 126]].map(([feet, inches]) => ({ feet, inches, billAtRoll: true, billAnyWidth: true }));
    const flexy = rule({ code: 'flexy-banner', name: 'Flexy', walkInRatePesewas: 260, rolls: flexyRolls });
    const order = (extra = {}) => ({ source: 'walk_in', items: [{ type: 'large_format', serviceCode: 'flexy-banner', width: 9, height: 5, unit: 'ft' as const, quantity: 1, needsDesign: false, ...extra }] });
    expect(priceOrder(order(), data({ rules: [flexy] })).totalPesewas).toBe(13700);
    expect(priceOrder(order({ width: 5, rollFeet: 7 }), data({ rules: [flexy] })).totalPesewas).toBe(Math.ceil(90 * 60 / 144 * 260 / 100) * 100);
    expect(() => priceOrder(order({ width: 9, rollFeet: 8 }), data({ rules: [flexy] }))).toThrow(/narrower than the job/);
  });
  it('prices DTF, pull-ups, shop products and manual lines', () => {
    const order = {
      source: 'walk_in', deliveryFeePesewas: 500,
      items: [
        { type: 'dtf', dtfSize: 'A4', quantity: 2 },
        { type: 'product', productId: 'p1', quantity: 3 },
        { type: 'custom', name: 'Setup', quantity: 1 },
      ],
    };
    const priced = priceOrder(order, data({ dtf: [{ size: 'A4', label: 'A4', pricePesewas: 1500, active: true }], products: [{ id: 'p1', name: 'Mug', price: 12.5, stock: 10, status: 'Active' }] }));
    expect(priced.totalPesewas).toBe(3000 + 3800 + 0 + 500);
    expect(priced.requiresReview).toBe(true);
  });
  it('refuses a size the material does not come in and stock it does not have', () => {
    expect(() => priceOrder(sticker(10, 10), data({ rules: [rule({ allowCustomSize: false, fixedSizes: [{ label: 'A4', width: 8.3, height: 11.7, unit: 'in' }] })] }))).toThrow(/only comes in these sizes/);
    expect(() => priceOrder({ source: 'walk_in', items: [{ type: 'product', productId: 'p1', quantity: 5 }] }, data({ products: [{ id: 'p1', name: 'Mug', price: 1, stock: 2, status: 'Active' }] }))).toThrow(/Only 2 of Mug/);
  });
  it('prices a secretarial line from the list, with the quantity discount', () => {
    const secretarial = {
      services: [{ code: 'bw-copy-a4-front', category: 'Black and white photocopy', name: 'Photocopy A4 (front)', unit: 'copy', lightPesewas: 100, generatorPesewas: 150, active: true, sortOrder: 0, note: '' }],
      settings: { power: 'generator' as const, discount: { active: true, minQuantity: 20, type: 'percent' as const, value: 10 }, history: [] },
    };
    const order = (quantity: number) => ({ source: 'walk_in', items: [{ type: 'secretarial', secretarialCode: 'bw-copy-a4-front', quantity }] });
    expect(priceOrder(order(2), data({ secretarial })).totalPesewas).toBe(300);
    expect(priceOrder(order(20), data({ secretarial })).totalPesewas).toBe(2700);
    expect(() => priceOrder(order(1), data())).toThrow(/not available/);
  });
});
