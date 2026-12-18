const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { OrderService } = require('../dist/order.service');
const { CommerceService } = require('../dist/commerce.service');
const { releaseProductionJobs } = require('../dist/production-release');
const { minimumDeposit, wholeCedi } = require('../dist/finance');
const { Product, Order, OrderItem, StockActivity, OrderStatusHistory, PaymentTransaction, AuditLog, NotificationOutbox, ProductionJob, ProductionJobActivity, StoreSettings, ReleaseOverride, Department, MaterialConsumption, User } = require('../dist/entities');

const rule = {
  code: 'flexy-banner', name: 'Flexy', version: 1, active: true, allowCustomSize: true, fixedSizes: '', rolls: '[]',
  onlineRatePesewas: 260, walkInRatePesewas: 260, marketerRatePesewas: 240, affiliateRatePesewas: 235, employeeRatePesewas: 230,
  designMinimumPesewas: 10000, roundingMode: 'nearest_cedi',
};
const staff = [{ email: 'kofi@vikipat.com', name: 'Kofi', isActive: true }, { email: 'ama@vikipat.com', name: 'Ama', isActive: true }];

function creation() {
  const state = { order: null };
  const repos = new Map([
    [Product, {}],
    [Order, { create: (d) => ({ ...d }), save: async (o) => { state.order = { ...o, id: 'order1' }; return state.order; } }],
    [OrderItem, { create: (d) => ({ ...d }), save: async (arr) => arr }],
    [StockActivity, { create: (d) => d, save: async () => {} }],
    [OrderStatusHistory, { create: (d) => ({ ...d }), save: async (h) => h }],
  ]);
  const manager = { connection: { options: { type: 'sqlite' } }, getRepository: (e) => repos.get(e), query: async () => {} };
  const orders = { manager: { transaction: async (fn) => fn(manager) }, existsBy: async () => false, save: async (o) => o };
  const notifications = { queueEmail: async () => {}, queueWhatsApp: async () => {}, queueSms: async () => {} };
  const users = { findOneBy: async ({ email }) => staff.find((u) => u.email === email) || null };
  const service = new OrderService({ findOneBy: async () => rule }, null, orders, null, null, null, null, null, null, null, null, notifications, null, { linkOrder: async () => 'cust1' }, null, null, null, { rulesFor: async () => ({}) }, null, null, users);
  return { service, state };
}
const body = (extra = {}) => ({ customerName: 'Ama', customerEmail: 'a@b.com', customerPhone: '0244000000', items: [{ type: 'large_format', serviceCode: 'flexy-banner', width: 3, height: 6, unit: 'ft', quantity: 1 }], ...extra });

test('a pay-later order records the employee who vouches and who took it', async () => {
  const { service, state } = creation();
  await service.createGuest(body({ payLater: true, voucherEmail: 'kofi@vikipat.com' }), 'walk_in', 'ama@vikipat.com');
  assert.equal(state.order.payLater, true);
  assert.equal(state.order.voucherEmail, 'kofi@vikipat.com');
  assert.equal(state.order.voucherName, 'Kofi');
  assert.equal(state.order.takenBy, 'ama@vikipat.com');
});

test('the person taking a pay-later order can vouch for it themselves', async () => {
  const { service, state } = creation();
  await service.createGuest(body({ payLater: true, voucherEmail: 'ama@vikipat.com' }), 'walk_in', 'ama@vikipat.com');
  assert.equal(state.order.voucherEmail, 'ama@vikipat.com');
  assert.equal(state.order.takenBy, 'ama@vikipat.com');
});

test('pay later needs a voucher, not the person taking the order, and is staff only', async () => {
  const { service } = creation();
  await assert.rejects(service.createGuest(body({ payLater: true }), 'walk_in', 'ama@vikipat.com'), /vouching/);
  await assert.rejects(service.createGuest(body({ payLater: true, voucherEmail: 'ghost@vikipat.com' }), 'walk_in', 'ama@vikipat.com'), /active staff/);
  await assert.rejects(service.createGuest(body({ payLater: true, voucherEmail: 'kofi@vikipat.com', paymentMethod: 'mobile_money' }), 'online'), /Staff-only/);
});

test('an order total is a whole cedi, rounded up', async () => {
  const { service, state } = creation();
  await service.createGuest(body({ deliveryFeePesewas: 250 }), 'walk_in', 'ama@vikipat.com');
  assert.equal(state.order.totalPesewas % 100, 0);
  const estimate = await service.estimateStaff(body({ deliveryFeePesewas: 250 }));
  assert.equal(estimate.totalPesewas, state.order.totalPesewas);
});

test('the 70% deposit is rounded up to a whole cedi and never exceeds the order', () => {
  assert.equal(minimumDeposit(10000), 7000);
  assert.equal(minimumDeposit(3300), 2400);
  assert.equal(minimumDeposit(100), 100);
  assert.equal(wholeCedi(1), 100);
  assert.equal(wholeCedi(200), 200);
});

function paying({ totalPesewas = 100000, payLater = false, collected = 0 } = {}) {
  const state = {
    order: { id: 'o1', orderNumber: 'VP-1', requiresReview: false, status: 'awaiting_payment', paymentStatus: collected ? 'part_paid' : 'pending', totalPesewas, payLater, refundedPesewas: 0, customerEmail: '' },
    payments: collected ? [{ id: 'p0', orderId: 'o1', status: 'paid', reference: 'M0', amountPesewas: collected }] : [],
  };
  const db = { transaction: async (fn) => {
    const repos = new Map([
      [Order, { findOne: async () => state.order, save: async (o) => Object.assign(state.order, o) }],
      [PaymentTransaction, { findOneBy: async () => null, findBy: async () => state.payments, save: async (p) => { state.payments.push(p); return p; } }],
      [OrderItem, { find: async () => [], findBy: async () => [], save: async (r) => r }],
      [AuditLog, { save: async () => {} }], [OrderStatusHistory, { save: async () => {} }], [NotificationOutbox, { save: async () => {} }],
    ]);
    return fn({ connection: { options: { type: 'sqlite' } }, getRepository: (e) => repos.get(e) });
  } };
  return { service: new CommerceService(db, {}), state };
}
let n = 0;
const pay = (amountPesewas, method = 'cash') => ({ requestKey: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, amountPesewas, method, externalReference: 'ref', occurredAt: new Date(Date.now() - 1000).toISOString() });

test('a pay-later order takes any amount, any time', async () => {
  const { service, state } = paying({ payLater: true });
  await service.payment('o1', pay(10000), 'staff');
  assert.equal(state.order.paymentStatus, 'part_paid');
  await service.payment('o1', pay(90000), 'staff');
  assert.equal(state.order.paymentStatus, 'paid');
});

test('a normal order still needs 70% before it takes a part payment', async () => {
  const { service } = paying();
  await assert.rejects(service.payment('o1', pay(60000), 'staff'), /at least 70%/);
});

test('the balance after a 70% deposit can be paid in any amount, by another method', async () => {
  const { service, state } = paying({ collected: 70000 });
  await service.payment('o1', pay(10000, 'momo'), 'staff');
  await service.payment('o1', pay(20000, 'cash'), 'staff');
  assert.equal(state.order.paymentStatus, 'paid');
  assert.deepEqual(state.payments.map((p) => p.provider).slice(1), ['momo', 'cash']);
});

test('a payment must be a whole cedi unless it clears the balance', async () => {
  const { service } = paying({ payLater: true, totalPesewas: 10050 });
  await assert.rejects(service.payment('o1', pay(5050), 'staff'), /whole-cedi/);
});

function releasing(order, saved = []) {
  const repos = new Map([
    [Order, { findOne: async () => order, save: async (o) => o }],
    [OrderItem, { find: async () => [{ id: 'i', orderId: 'o', serviceCode: 'flexy-banner', name: 'B', quantity: 1, specification: '{}' }] }],
    [ProductionJob, { find: async () => [], create: (d) => ({ ...d }), save: async (a) => a.map((j) => ({ ...j, id: 'j1' })) }],
    [ProductionJobActivity, { create: (d) => ({ ...d }), save: async (a) => a }],
    [OrderStatusHistory, { save: async (d) => d }], [NotificationOutbox, { create: (d) => ({ ...d }), save: async (d) => ({ ...d, id: 'n' }) }],
    [StoreSettings, { find: async () => [] }], [ReleaseOverride, { create: (d) => d, save: async (d) => { saved.push(d); return d; } }],
    [Department, { find: async () => [{ id: 'd', code: 'large_format' }] }],
  ]);
  return { connection: { options: { type: 'sqlite' } }, getRepository: (e) => repos.get(e) };
}
const base = { id: 'o', orderNumber: 'VP-T', status: 'awaiting_payment', requiresReview: false, customerName: 'C', customerEmail: '', customerPhone: '' };

test('pay-later and deposit-paid orders go into production without an override', async () => {
  const saved = [];
  const m = releasing({ ...base, paymentStatus: 'unpaid', payLater: true, voucherName: 'Kofi', voucherEmail: 'kofi@vikipat.com' }, saved);
  const later = await releaseProductionJobs(m, 'o', 'staff');
  assert.equal(later.jobs.length, 1);
  assert.match(saved[0].reason, /vouched by Kofi/);
  assert.equal(saved[0].actorEmail, 'staff');
  const deposit = await releaseProductionJobs(releasing({ ...base, paymentStatus: 'part_paid', payLater: false }), 'o', 'staff');
  assert.equal(deposit.jobs.length, 1);
  await assert.rejects(releaseProductionJobs(releasing({ ...base, paymentStatus: 'unpaid', payLater: false }), 'o', 'staff'), /pay later with a vouching employee/);
  await assert.rejects(releaseProductionJobs(releasing({ ...base, paymentStatus: 'unpaid', payLater: true, voucherEmail: '' }), 'o', 'staff'), /vouching employee/);
});

function delivering(owed) {
  const state = { job: { id: 'job', orderId: 'o', jobNumber: 'J', stage: 'print', internalNote: '', assignedTo: '', departmentId: 'dept', internalApprovalStatus: 'pending', clientApprovalStatus: 'pending', specification: '{}', stagePlan: '[]', version: 1, technique: '' } };
  const order = { id: 'o', orderNumber: 'VP-T', status: 'in_production', totalPesewas: 10000, refundedPesewas: 0 };
  const paid = owed ? [] : [{ orderId: 'o', status: 'paid', amountPesewas: 10000 }];
  const jobs = { manager: { transaction: async (fn) => {
    const repos = new Map([
      [ProductionJob, { findOne: async () => state.job, save: async (j) => j }],
      [Order, { findOne: async () => order, save: async (o) => o }],
      [PaymentTransaction, { findBy: async () => paid }],
      [ProductionJobActivity, { save: async () => {} }], [OrderStatusHistory, { save: async () => {} }],
      [Department, { findOne: async () => ({ id: 'dept', code: 'large_format' }) }],
      [MaterialConsumption, { existsBy: async () => true }], [User, { existsBy: async () => true }],
    ]);
    return fn({ connection: { options: { type: 'sqlite' } }, getRepository: (e) => repos.get(e) });
  } } };
  const notify = async () => {};
  const service = new OrderService(null, null, null, null, null, jobs, null, null, null, null, null, { queueEmail: notify, queueWhatsApp: notify, queueSms: notify });
  return { service, state };
}
const admin = { email: 'staff', role: 'admin', departmentId: null, strict: true };

test('a job cannot be delivered while the order still has a balance', async () => {
  const { service, state } = delivering(true);
  await assert.rejects(service.updateProductionJob('job', { stage: 'deliver' }, admin), /still owes GHS 100/);
  assert.equal(state.job.stage, 'print');
});

test('a job can be delivered once the order is paid in full', async () => {
  const { service, state } = delivering(false);
  await service.updateProductionJob('job', { stage: 'deliver' }, admin);
  assert.equal(state.job.stage, 'deliver');
});

test('a customer is found by order number, phone number or name, with what they still owe', async () => {
  const rows = [
    { id: 'a', orderNumber: 'VP-AAAA1111', customerName: 'Ama Mensah', customerPhone: '0244 123 456', customerEmail: 'ama@x.com', totalPesewas: 20000, status: 'in_production', refundedPesewas: 0, payLater: true, voucherName: 'Kofi', takenBy: 's', createdAt: new Date() },
    { id: 'b', orderNumber: 'VP-BBBB2222', customerName: 'Yaw', customerPhone: '0200000000', customerEmail: '', totalPesewas: 5000, status: 'in_production', refundedPesewas: 0, payLater: false, voucherName: '', takenBy: 's', createdAt: new Date() },
  ];
  const paid = [{ orderId: 'a', status: 'paid', amountPesewas: 5000 }, { orderId: 'b', status: 'paid', amountPesewas: 5000 }];
  const qb = { where() { return this; }, andWhere() { return this; }, orderBy() { return this; }, take() { return this; }, getMany: async () => rows };
  const service = new OrderService(null, null, { createQueryBuilder: () => qb }, null, null, null, null, null, null, null, null, null, { paidFor: async () => paid });
  for (const q of ['VP-AAAA1111', '0244123456', 'mensah']) {
    const found = await service.findOwing(q);
    assert.deepEqual(found.map((o) => [o.orderNumber, o.outstandingPesewas]), [['VP-AAAA1111', 15000]]);
  }
  assert.deepEqual(await service.findOwing('Yaw'), []);
  await assert.rejects(service.findOwing('ab'), /3 characters/);
});
