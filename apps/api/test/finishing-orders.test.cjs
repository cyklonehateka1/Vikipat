const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { OrderService } = require('../dist/order.service');
const { Product, Order, OrderItem, StockActivity, OrderStatusHistory } = require('../dist/entities');

const rule = {
  code: 'flexy-banner', name: 'Flexy', version: 1, active: true, allowCustomSize: true, fixedSizes: '', rolls: '[]',
  onlineRatePesewas: 260, walkInRatePesewas: 260, marketerRatePesewas: 240, affiliateRatePesewas: 235, employeeRatePesewas: 230,
  designMinimumPesewas: 10000, roundingMode: 'nearest_cedi',
};
const finishingRules = {
  lamination: { ratePesewasPerSqFt: 150 },
  cutting: { ratePesewasPerSqFt: 120 },
  eyelets: { extraPesewasEach: 100, freeBands: [{ upToSqFt: 6, free: 4 }, { upToSqFt: 20, free: 6 }] },
};

function fixture({ pullupPrice } = {}) {
  const state = { order: null, items: [] };
  const repos = new Map([
    [Product, {}],
    [Order, { create: (d) => ({ ...d }), save: async (o) => { state.order = { ...o, id: 'order1' }; return state.order; } }],
    [OrderItem, { create: (d) => ({ ...d }), save: async (arr) => { state.items.push(...arr); return arr; } }],
    [StockActivity, { create: (d) => d, save: async () => {} }],
    [OrderStatusHistory, { create: (d) => ({ ...d }), save: async (h) => h }],
  ]);
  const manager = { connection: { options: { type: 'sqlite' } }, getRepository: (e) => repos.get(e), query: async () => {} };
  const orders = { manager: { transaction: async (fn) => fn(manager) }, existsBy: async () => false, save: async (o) => o };
  const notifications = { queueEmail: async () => {}, queueWhatsApp: async () => {}, queueSms: async () => {} };
  const finishing = { rulesFor: async () => finishingRules };
  const pullups = {
    quote: async (material, level, sizeCm) => {
      if (!pullupPrice) throw new (require('@nestjs/common').BadRequestException)('not priced yet');
      return { unitPricePesewas: pullupPrice, name: `Pull-up banner ${sizeCm} cm` };
    },
  };
  const service = new OrderService({ findOneBy: async () => rule }, null, orders, null, null, null, null, null, null, null, null, notifications, null, { linkOrder: async () => 'cust1' }, null, null, null, finishing, pullups);
  return { service, state };
}

const banner = (extra = {}) => ({ type: 'large_format', serviceCode: 'flexy-banner', width: 3, height: 6, unit: 'ft', quantity: 1, ...extra });
const order = (items, extra = {}) => ({ customerName: 'Ama', customerEmail: 'a@b.com', customerPhone: '0244000000', items, ...extra });

test('finishing is added to the order total and kept on the line', async () => {
  const { service, state } = fixture();
  await service.createGuest(order([banner({ finishing: { lamination: true, eyelets: 8 } })]), 'walk_in');
  assert.equal(state.order.totalPesewas, 4700 + 2700 + 200);
  const spec = JSON.parse(state.items[0].specification);
  assert.equal(spec.finishing.lamination.pesewas, 2700);
  assert.equal(spec.finishing.eyelets.extra, 2);
});

test('staff choose the cutting method and it is kept with the finishing', async () => {
  const { service, state } = fixture();
  await service.createGuest(order([banner({ finishing: { cutting: true, cuttingMethod: 'machine' } })]), 'walk_in');
  assert.equal(JSON.parse(state.items[0].specification).finishing.cuttingMethod, 'machine');
});

test('a customer ordering online cannot pick the cutting method', async () => {
  const { service } = fixture();
  await assert.rejects(service.createGuest(order([banner({ finishing: { cutting: true, cuttingMethod: 'manual' } })], { paymentMethod: 'mobile_money' }), 'online'), /Staff-only/);
});

test('a cutting method needs cutting to be chosen', async () => {
  const { service } = fixture();
  await assert.rejects(service.createGuest(order([banner({ finishing: { cuttingMethod: 'manual' } })]), 'walk_in'), /Choose cutting/);
});

test('an affiliate order is priced at the affiliate rate', async () => {
  const { service, state } = fixture();
  await service.createGuest(order([banner()]), 'affiliate');
  assert.equal(state.order.source, 'affiliate');
  assert.equal(state.order.totalPesewas, 4200);
});

test('an affiliate rate that was never set falls back to the marketer rate', async () => {
  const { service, state } = fixture();
  rule.affiliateRatePesewas = 0;
  try { await service.createGuest(order([banner()]), 'affiliate'); } finally { rule.affiliateRatePesewas = 235; }
  assert.equal(state.order.totalPesewas, 4300);
});

test('a pull-up banner is priced from the price list and complete service starts at design', async () => {
  const { service, state } = fixture({ pullupPrice: 71600 });
  await service.createGuest(order([{ type: 'pullup', pullupMaterial: 'flexy', pullupLevel: 'complete', pullupSizeCm: 80, quantity: 2 }]), 'walk_in');
  assert.equal(state.order.totalPesewas, 143200);
  assert.equal(state.items[0].kind, 'pullup');
  assert.equal(JSON.parse(state.items[0].specification).needsDesign, true);
});

test('a pull-up size that has no price is refused', async () => {
  const { service } = fixture();
  await assert.rejects(service.createGuest(order([{ type: 'pullup', pullupMaterial: 'pvc', pullupLevel: 'machine_only', pullupSizeCm: 80, quantity: 1 }]), 'walk_in'), /not priced yet/);
});

test('the staff estimate prices an affiliate order at the affiliate rate', async () => {
  const { service } = fixture();
  const quote = await service.estimateStaff(order([banner()], { source: 'affiliate' }));
  assert.equal(quote.totalPesewas, 4200);
});
