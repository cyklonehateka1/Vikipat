const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { ExpenseService } = require('../dist/expense.service');

function fixture({ payments = [], refunds = [] } = {}) {
  const state = { expenses: [], revisions: [], audit: [] };
  const repo = (list, extra = {}) => ({
    create: (d) => ({ ...d }),
    save: async (d) => { if (!d.id) { d.id = `e${list.length + 1}`; d.version ??= 1; d.status ??= 'recorded'; list.push(d); } return d; },
    findOneBy: async ({ id }) => list.find((x) => x.id === id) ?? null,
    existsBy: async ({ id }) => list.some((x) => x.id === id),
    ...extra,
  });
  const expenses = repo(state.expenses, {
    find: async ({ where }) => state.expenses.filter((e) => e.expenseDate >= where.expenseDate._value[0] && e.expenseDate <= where.expenseDate._value[1]),
  });
  const revisions = repo(state.revisions, { find: async () => state.revisions });
  const audit = repo(state.audit);
  const service = new ExpenseService(expenses, revisions, audit, { find: async () => payments }, { find: async () => refunds });
  return { service, state };
}
const base = { expenseDate: '2026-11-10', category: 'Electricity', amountPesewas: 45000, method: 'momo', description: 'ECG bill' };

test('an expense is recorded with who entered it', async () => {
  const { service, state } = fixture();
  const saved = await service.create(base, 'owner@vikipat.com');
  assert.equal(saved.recordedBy, 'owner@vikipat.com');
  assert.equal(state.audit[0].action, 'create');
});

test('an expense cannot be dated in the future', async () => {
  const { service } = fixture();
  await assert.rejects(service.create({ ...base, expenseDate: '2999-01-01' }, 'a'), /future/);
});

test('the category Other must say what the money was for', async () => {
  const { service } = fixture();
  await assert.rejects(service.create({ ...base, category: 'Other', description: '' }, 'a'), /Describe/);
});

test('editing keeps the old values, who changed it and why', async () => {
  const { service, state } = fixture();
  const saved = await service.create(base, 'a');
  const edited = await service.update(saved.id, { amountPesewas: 50000, reason: 'Receipt shows GH₵500' }, 'owner@vikipat.com');
  assert.equal(edited.amountPesewas, 50000);
  assert.equal(edited.version, 2);
  assert.equal(state.revisions.length, 1);
  assert.equal(JSON.parse(state.revisions[0].snapshot).amountPesewas, 45000);
  assert.equal(state.revisions[0].reason, 'Receipt shows GH₵500');
});

test('an edit that changes nothing is refused', async () => {
  const { service } = fixture();
  const saved = await service.create(base, 'a');
  await assert.rejects(service.update(saved.id, { amountPesewas: 45000, reason: 'same' }, 'a'), /Nothing was changed/);
});

test('a voided expense stays on record and cannot be edited', async () => {
  const { service, state } = fixture();
  const saved = await service.create(base, 'a');
  await service.void(saved.id, 'Entered twice', 'owner@vikipat.com');
  assert.equal(state.expenses[0].status, 'voided');
  assert.equal(state.expenses[0].voidReason, 'Entered twice');
  await assert.rejects(service.update(saved.id, { amountPesewas: 1, reason: 'oops' }, 'a'), /voided/);
  await assert.rejects(service.void(saved.id, 'again', 'a'), /already voided/);
});

test('the summary totals by category, leaves out voided ones and works out what is left', async () => {
  const { service } = fixture({
    payments: [{ status: 'paid', amountPesewas: 300000 }, { status: 'refunded', amountPesewas: 20000 }, { status: 'failed', amountPesewas: 999999 }],
    refunds: [{ amountPesewas: 5000 }],
  });
  const a = await service.create(base, 'a');
  await service.create({ ...base, category: 'Rent', amountPesewas: 100000 }, 'a');
  await service.create({ ...base, amountPesewas: 15000 }, 'a');
  const dup = await service.create({ ...base, amountPesewas: 77700 }, 'a');
  await service.void(dup.id, 'Entered twice', 'a');
  const summary = await service.summary('2026-11-01', '2026-11-30');
  assert.equal(summary.totalPesewas, 45000 + 100000 + 15000);
  assert.deepEqual(summary.byCategory.map((c) => [c.category, c.totalPesewas, c.count]), [['Rent', 100000, 1], ['Electricity', 60000, 2]]);
  assert.equal(summary.collectedPesewas, 320000);
  assert.equal(summary.refundedPesewas, 5000);
  assert.equal(summary.netPesewas, 320000 - 5000 - 160000);
  assert.ok(a.id);
});

test('a receipt must be one uploaded to this app, not an arbitrary link', async () => {
  const { service } = fixture();
  await assert.rejects(service.create({ ...base, receiptUrl: 'javascript:alert(1)' }, 'a'), /uploading/);
  await assert.rejects(service.create({ ...base, receiptUrl: 'https://evil.example/x.pdf' }, 'a'), /uploading/);
  const origin = process.env.API_PUBLIC_URL || 'http://localhost:3000';
  const saved = await service.create({ ...base, receiptUrl: `${origin}/uploads/receipt.pdf` }, 'a');
  assert.equal(saved.receiptUrl, `${origin}/uploads/receipt.pdf`);
});
