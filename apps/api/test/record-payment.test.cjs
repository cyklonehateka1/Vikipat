const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validate } = require('class-validator');
const { CommerceService, RecordPaymentDto, RecordRefundDto } = require('../dist/commerce.service');
const { Order, PaymentTransaction, AuditLog, OrderStatusHistory, NotificationOutbox, OrderItem } = require('../dist/entities');

function fixture({ totalPesewas = 100000, payments = [] } = {}) {
  const state = {
    order: { id: 'order-1', orderNumber: 'VP-1', requiresReview: false, status: 'awaiting_payment', paymentStatus: 'pending', totalPesewas, refundedPesewas: 0, customerEmail: '' },
    payments: payments.map((p, i) => ({ id: `pay-${i}`, orderId: 'order-1', status: 'paid', reference: `MANUAL-${i}`, ...p })),
    items: [{ id: 'i1', orderId: 'order-1', quantity: 2, unitPricePesewas: 30000, totalPesewas: 60000 }, { id: 'i2', orderId: 'order-1', quantity: 1, unitPricePesewas: 40000, totalPesewas: 40000 }],
    audit: [], history: [],
  };
  const db = {
    transaction: async (fn) => {
      const repos = new Map([
        [Order, { findOne: async () => state.order, save: async (o) => Object.assign(state.order, o) }],
        [PaymentTransaction, {
          findOneBy: async ({ reference }) => state.payments.find((p) => p.reference === reference) || null,
          findBy: async ({ orderId }) => state.payments.filter((p) => p.orderId === orderId),
          save: async (p) => { const row = { id: `pay-${state.payments.length}`, ...p }; state.payments.push(row); return row; },
        }],
        [OrderItem, { find: async () => state.items, findBy: async () => state.items, save: async (rows) => rows }],
        [AuditLog, { save: async (a) => { state.audit.push(a); } }],
        [OrderStatusHistory, { save: async (h) => { state.history.push(h); } }],
        [NotificationOutbox, { save: async () => {} }],
      ]);
      return fn({ connection: { options: { type: 'sqlite' } }, getRepository: (entity) => repos.get(entity) });
    },
  };
  return { service: new CommerceService(db, {}), state };
}

let keys = 0;
const dto = (amountPesewas, method = 'cash') => ({
  requestKey: `00000000-0000-4000-8000-${String(++keys).padStart(12, '0')}`,
  amountPesewas, method, externalReference: 'ref', occurredAt: new Date(Date.now() - 1000).toISOString(),
});

test('cheque is an accepted payment and refund method', async () => {
  assert.deepEqual(await validate(plainToInstance(RecordPaymentDto, dto(1000, 'cheque'))), []);
  assert.deepEqual(await validate(plainToInstance(RecordRefundDto, { ...dto(1000, 'cheque'), reason: 'Overpaid', cancelRemainingWork: false, confirmedExternalPayment: true })), []);
});

test('a cheque payment is recorded with provider cheque', async () => {
  const { service, state } = fixture();
  const payment = await service.payment('order-1', dto(100000, 'cheque'), 'admin@vikipat.com');
  assert.equal(payment.provider, 'cheque');
  assert.equal(state.order.paymentStatus, 'paid');
});

test('a payment that settles the order in full is accepted', async () => {
  const { service, state } = fixture({ totalPesewas: 100000 });
  await service.payment('order-1', dto(100000), 'admin@vikipat.com');
  assert.equal(state.order.paymentStatus, 'paid');
});

test('a partial payment leaving the order under 70% paid is rejected', async () => {
  const { service, state } = fixture({ totalPesewas: 100000 });
  await assert.rejects(service.payment('order-1', dto(69999), 'admin@vikipat.com'), /at least 70% paid/);
  assert.equal(state.payments.length, 0);
});

test('a partial payment reaching 70% or more is accepted', async () => {
  const { service, state } = fixture({ totalPesewas: 100000 });
  await service.payment('order-1', dto(70000), 'admin@vikipat.com');
  assert.equal(state.order.paymentStatus, 'part_paid');
});

test('a second payment that takes the combined total past 70% is accepted', async () => {
  const { service, state } = fixture({ totalPesewas: 100000, payments: [{ amountPesewas: 40000, provider: 'cash' }] });
  await service.payment('order-1', dto(35000), 'admin@vikipat.com');
  assert.equal(state.payments.length, 2);
  assert.equal(state.order.paymentStatus, 'part_paid');
});

test('mobile money is folded into the order total, spread over its lines, with no separate charge', async () => {
  const { service, state } = fixture({ totalPesewas: 100000 });
  const payment = await service.payment('order-1', dto(100000, 'momo'), 'admin@vikipat.com');
  assert.equal(state.order.totalPesewas, 101000);
  assert.equal(payment.amountPesewas, 101000);
  assert.equal(payment.feePesewas, 0);
  assert.equal(state.order.paymentStatus, 'paid');
  assert.equal(state.items.reduce((sum, i) => sum + i.totalPesewas, 0), 101000);
  assert.deepEqual(state.items.map((i) => i.totalPesewas), [60600, 40400]);
  assert.equal(state.items[0].unitPricePesewas, 30300);
});

test('nothing on the record says the extra was a mobile money charge', async () => {
  const { service, state } = fixture({ totalPesewas: 100000 });
  await service.payment('order-1', dto(100000, 'momo'), 'admin@vikipat.com');
  assert.ok(state.history.every((h) => !/charge|fee/i.test(h.note)));
});

test('retrying the same mobile money payment does not add the extra twice', async () => {
  const { service, state } = fixture({ totalPesewas: 100000 });
  const request = dto(100000, 'momo');
  const first = await service.payment('order-1', request, 'admin@vikipat.com');
  const again = await service.payment('order-1', request, 'admin@vikipat.com');
  assert.equal(again.id, first.id);
  assert.equal(state.order.totalPesewas, 101000);
  assert.equal(state.payments.length, 1);
});

test('cash and part payments are not increased', async () => {
  const cash = fixture({ totalPesewas: 100000 });
  await cash.service.payment('order-1', dto(100000, 'cash'), 'admin@vikipat.com');
  assert.equal(cash.state.order.totalPesewas, 100000);
  const part = fixture({ totalPesewas: 100000 });
  await part.service.payment('order-1', dto(70000, 'momo'), 'admin@vikipat.com');
  assert.equal(part.state.order.totalPesewas, 100000);
});
