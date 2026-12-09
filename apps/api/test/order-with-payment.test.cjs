const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { AdminOrderController } = require('../dist/order.controller');

const request = (permissions) => ({ user: { email: 'staff@example.test', permissions } });
const payment = { requestKey: '3c9d6f64-7d2b-4a55-9d4a-1d1b8b6d9e11', method: 'cash', occurredAt: '2026-12-06T10:00:00.000Z' };
const dto = { customerName: 'Kofi', items: [], payment };

function build(commerce) {
  const created = [];
  const orders = { createGuest: async (d) => { created.push(d); return { id: 'o1', totalPesewas: 6866 * 100 }; } };
  return { controller: new AdminOrderController(orders, commerce, {}), created };
}

test('a staff order with a payment records the full order total', async () => {
  const calls = [];
  const { controller, created } = build({ payment: async (id, d, actor) => { calls.push({ id, d, actor }); } });
  const result = await controller.create(request(['orders.manage', 'payments.record']), dto);
  assert.equal(calls[0].id, 'o1');
  assert.equal(calls[0].d.amountPesewas, 686600);
  assert.equal(calls[0].actor, 'staff@example.test');
  assert.equal(created[0].payment, undefined);
  assert.equal(result.paymentError, undefined);
});

test('a failed payment still returns the order with the reason', async () => {
  const { controller } = build({ payment: async () => { throw new Error('Transaction ID is required'); } });
  const result = await controller.create(request(['orders.manage', 'payments.record']), dto);
  assert.equal(result.id, 'o1');
  assert.equal(result.paymentError, 'Transaction ID is required');
});

test('a payment needs the permission to record payments', async () => {
  const { controller, created } = build({ payment: async () => {} });
  await assert.rejects(controller.create(request(['orders.manage']), dto), /Payment recording permission/);
  assert.equal(created.length, 0);
});
