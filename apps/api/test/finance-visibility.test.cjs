const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { FinanceVisibilityService } = require('../dist/finance-visibility.service');

function fixture(jobRows, paymentRows, { filterStatus = false } = {}) {
  const jobs = { find: async ({ where }) => jobRows.filter(j => j.departmentId === where.departmentId && j.createdAt >= where.createdAt._value) };
  const payments = { find: async ({ where, select }) => {
    let rows = paymentRows.filter(p => where.orderId._value.includes(p.orderId) && p.createdAt >= where.createdAt._value);
    if (filterStatus) rows = rows.filter(p => !where.status || p.status === where.status);
    if (select) rows = rows.map(p => Object.fromEntries(select.map(field => [field, p[field]])));
    return rows;
  } };
  return new FinanceVisibilityService(jobs, payments);
}

test('a secretary with no finance window sees nothing', async () => {
  const service = fixture([{ orderId: 'o1', departmentId: 'dept-1', createdAt: new Date() }], [{ orderId: 'o1', amountPesewas: 5000, createdAt: new Date() }]);
  const result = await service.departmentSummary({ role: 'secretary', departmentId: 'dept-1', financeWindowDays: null });
  assert.deepEqual(result.payments, []);
  assert.equal(result.revenuePesewas, 0);
});

test('a secretary with a 7-day window only sees recent payments', async () => {
  const now = Date.now();
  const jobRows = [
    { orderId: 'o1', departmentId: 'dept-1', createdAt: new Date(now - 2 * 86400000) },
    { orderId: 'o2', departmentId: 'dept-1', createdAt: new Date(now - 20 * 86400000) },
  ];
  const paymentRows = [
    { orderId: 'o1', amountPesewas: 5000, createdAt: new Date(now - 2 * 86400000) },
    { orderId: 'o2', amountPesewas: 9000, createdAt: new Date(now - 20 * 86400000) },
  ];
  const service = fixture(jobRows, paymentRows);
  const result = await service.departmentSummary({ role: 'secretary', departmentId: 'dept-1', financeWindowDays: 7 });
  assert.equal(result.payments.length, 1);
  assert.equal(result.revenuePesewas, 5000);
});

test('a non-secretary role gets nothing regardless of financeWindowDays', async () => {
  const service = fixture([{ orderId: 'o1', departmentId: 'dept-1', createdAt: new Date() }], [{ orderId: 'o1', amountPesewas: 5000, createdAt: new Date() }]);
  const result = await service.departmentSummary({ role: 'production_operator', departmentId: 'dept-1', financeWindowDays: 30 });
  assert.deepEqual(result.payments, []);
});

test('a secretary with no departmentId sees nothing even with a finance window', async () => {
  const service = fixture([{ orderId: 'o1', departmentId: 'dept-1', createdAt: new Date() }], [{ orderId: 'o1', amountPesewas: 5000, createdAt: new Date() }]);
  const result = await service.departmentSummary({ role: 'secretary', departmentId: null, financeWindowDays: 30 });
  assert.deepEqual(result.payments, []);
});

test('only paid transactions count toward revenue and the list', async () => {
  const jobRows = [{ orderId: 'o1', departmentId: 'dept-1', createdAt: new Date() }];
  const paymentRows = [
    { orderId: 'o1', amountPesewas: 5000, status: 'paid', createdAt: new Date() },
    { orderId: 'o1', amountPesewas: 9000, status: 'initialized', createdAt: new Date() },
    { orderId: 'o1', amountPesewas: 7000, status: 'failed', createdAt: new Date() },
  ];
  const service = fixture(jobRows, paymentRows, { filterStatus: true });
  const result = await service.departmentSummary({ role: 'secretary', departmentId: 'dept-1', financeWindowDays: 7 });
  assert.equal(result.payments.length, 1);
  assert.equal(result.revenuePesewas, 5000);
});

test('the payment rows returned to a secretary never carry provider access secrets', async () => {
  const jobRows = [{ orderId: 'o1', departmentId: 'dept-1', createdAt: new Date() }];
  const paymentRows = [{ orderId: 'o1', amountPesewas: 5000, status: 'paid', createdAt: new Date(), accessCode: 'SECRET', authorizationUrl: 'https://paystack/secret', providerResponse: '{"card":"4242"}' }];
  const service = fixture(jobRows, paymentRows, { filterStatus: true, recordSelect: true });
  const result = await service.departmentSummary({ role: 'secretary', departmentId: 'dept-1', financeWindowDays: 7 });
  assert.equal(result.payments.length, 1);
  for (const field of ['accessCode', 'authorizationUrl', 'providerResponse']) assert.equal(field in result.payments[0], false, `${field} must not be returned`);
});
