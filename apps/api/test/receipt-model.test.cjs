const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { buildReceiptModel, lineDetails, methodLabel } = require('../dist/receipt.model');

const business = { name: 'Vikipat Media Solutions', address: 'Accra', phone: '024', email: 'info@x.com', website: 'x.com' };
const order = (extra = {}) => ({
  id: 'o1', orderNumber: 'VP-ABCD1234', customerName: 'Ama Owusu', customerEmail: 'ama@x.com', customerPhone: '0244000000', status: 'paid', paymentStatus: 'paid',
  subtotalPesewas: 9000, designFeePesewas: 10000, deliveryFeePesewas: 0, totalPesewas: 19000, refundedPesewas: 0, createdAt: new Date('2026-11-20T10:00:00Z'), promisedDate: '', ...extra,
});
const item = (extra = {}) => ({ id: 'i1', kind: 'large_format', name: 'Flexy / Banner', quantity: 1, unitPricePesewas: 9000, totalPesewas: 19000, specification: JSON.stringify({ width: 4, height: 3, unit: 'ft', rollFeet: 4, rollWidthInches: 51, needsDesign: true, finishing: { lamination: { pesewas: 1 }, eyelets: { requested: 12, free: 6, extra: 6, pesewas: 600 } } }), ...extra });
const payment = (extra = {}) => ({ id: 'p1', orderId: 'o1', status: 'paid', provider: 'paystack', reference: 'VP-1-REF', externalReference: '', amountPesewas: 19000, paidAt: new Date('2026-11-20T10:05:00Z'), createdAt: new Date(), ...extra });
const build = (o = order(), items = [item()], payments = [payment()], refunds = []) => buildReceiptModel({ order: o, items, payments, refunds, business, terms: 'Thanks', now: new Date('2026-11-20T11:00:00Z') });

test('a fully paid order is a receipt with the order number in its number', () => {
  const m = build();
  assert.equal(m.kind, 'receipt');
  assert.equal(m.number, 'RCT-VP-ABCD1234');
  assert.equal(m.status, 'paid');
  assert.equal(m.totals.balancePesewas, 0);
  assert.equal(m.totals.paidPesewas, 19000);
});

test('an unpaid order is an invoice that shows what is owed', () => {
  const m = build(order({ paymentStatus: 'unpaid', status: 'awaiting_payment' }), [item()], []);
  assert.equal(m.kind, 'invoice');
  assert.equal(m.number, 'INV-VP-ABCD1234');
  assert.equal(m.status, 'unpaid');
  assert.equal(m.totals.balancePesewas, 19000);
});

test('a part payment stays an invoice with the balance still due', () => {
  const m = build(order({ paymentStatus: 'part_paid' }), [item()], [payment({ amountPesewas: 14000 })]);
  assert.equal(m.kind, 'invoice');
  assert.equal(m.status, 'part_paid');
  assert.equal(m.totals.balancePesewas, 5000);
  assert.equal(m.payments.length, 1);
});

test('payments that did not go through are left off', () => {
  const m = build(order(), [item()], [payment(), payment({ id: 'p2', status: 'failed', amountPesewas: 777 })]);
  assert.equal(m.payments.length, 1);
});

test('a manual payment shows the cashier\'s reference, not the internal one', () => {
  const m = build(order(), [item()], [payment({ provider: 'cash', reference: 'MANUAL-uuid', externalReference: 'RCPT-77' })]);
  assert.deepEqual([m.payments[0].method, m.payments[0].reference], ['Cash', 'RCPT-77']);
  const hidden = build(order(), [item()], [payment({ provider: 'cash', reference: 'MANUAL-uuid', externalReference: '' })]);
  assert.equal(hidden.payments[0].reference, '');
});

test('refunds are listed and the paid total is not reduced', () => {
  const m = build(order({ paymentStatus: 'part_refunded', refundedPesewas: 5000 }), [item()], [payment()], [{ occurredAt: new Date('2026-11-25T09:00:00Z'), method: 'cash', reason: 'Smaller size', amountPesewas: 5000 }]);
  assert.equal(m.status, 'part_refunded');
  assert.equal(m.totals.refundedPesewas, 5000);
  assert.equal(m.refunds[0].reason, 'Smaller size');
});

test('line details say the size, finishing and design service but never the roll', () => {
  const details = lineDetails(item());
  assert.deepEqual(details, ['4 × 3 ft', 'Finishing: Lamination, 12 eyelets (6 extra)', 'Design service included']);
  assert.ok(!details.join(' ').includes('51'));
});

test('a pull-up banner line names its size, material and service', () => {
  const pull = item({ kind: 'pullup', name: 'Pull-up banner 85 cm', specification: JSON.stringify({ pullup: { material: 'flexy', level: 'complete', sizeCm: 85 } }) });
  assert.deepEqual(lineDetails(pull), ['85 cm wide · Flexy', 'Complete (we design, machine and fix)']);
});

test('the unit price is only shown when it divides the line evenly', () => {
  const even = build(order(), [item({ quantity: 2, totalPesewas: 19000 })]).lines[0];
  assert.equal(even.unitPesewas, 9500);
  const odd = build(order(), [item({ quantity: 3, totalPesewas: 19000 })]).lines[0];
  assert.equal(odd.unitPesewas, null);
});

test('delivery orders carry the address', () => {
  const m = build(order({ deliveryFeePesewas: 2000 }), [item({ specification: JSON.stringify({ fulfilmentMethod: 'delivery', deliveryAddress: 'House 4, Osu', deliveryLandmark: 'Near the market' }) })]);
  assert.equal(m.order.collection, 'Delivery');
  assert.equal(m.order.deliveryAddress, 'House 4, Osu, Near the market');
});

test('method names read as words', () => {
  assert.equal(methodLabel('bank_transfer'), 'Bank transfer');
  assert.equal(methodLabel('momo'), 'Mobile money');
});
