const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { computeRollConsumption, stockLineWidthMatches } = require('../dist/roll-consumption');
const { OrderService } = require('../dist/order.service');
const { STICKER_ROLLS } = require('../dist/roll-sizes');
const { MaterialItem, MaterialRoll, MaterialConsumption, MaterialStockActivity, ServicePriceRule, ProductionJob, ProductionJobActivity, Order, OrderStatusHistory, Department, PaymentTransaction } = require('../dist/entities');

const INCHES = 0.0254;
const line = (id, inches, stockQuantity, name = `Sticker ${inches}in`) => ({ id, kind: 'roll', serviceCode: 'sav-sticker', name, rollWidthMetres: inches * INCHES, stockQuantity, version: 1 });
const roll = (id, itemId, widthInches, remainingMetres, label = id) => ({ id, materialItemId: itemId, serviceCode: 'sav-sticker', widthInches, label, initialMetres: 50, remainingMetres, version: 1 });

function repositories(state) {
  return new Map([
    [MaterialItem, {
      find: async ({ where }) => state.lines.filter((r) => r.kind === where.kind && r.serviceCode === where.serviceCode),
      existsBy: async ({ kind, serviceCode }) => state.lines.some((r) => r.kind === kind && r.serviceCode === serviceCode),
      save: async (r) => { const i = state.lines.findIndex((x) => x.id === r.id); state.lines[i] = r; return r; },
    }],
    [MaterialRoll, {
      find: async ({ where }) => state.rolls.filter((r) => r.serviceCode === where.serviceCode),
      save: async (r) => { const i = state.rolls.findIndex((x) => x.id === r.id); state.rolls[i] = r; return r; },
    }],
    [MaterialConsumption, {
      existsBy: async ({ jobId }) => state.consumption.some((c) => c.jobId === jobId),
      create: (d) => ({ ...d }),
      save: async (d) => { state.consumption.push(d); return d; },
    }],
    [MaterialStockActivity, { create: (d) => ({ ...d }), save: async (d) => { state.stockActivity.push(d); return d; } }],
    [ServicePriceRule, { findOneBy: async () => ({ code: 'sav-sticker', rolls: JSON.stringify(STICKER_ROLLS) }) }],
  ]);
}

function fixture({ lines = [], rolls = [] } = {}) {
  const state = { lines, rolls, consumption: [], stockActivity: [] };
  const repos = repositories(state);
  return { manager: { connection: { options: { type: 'sqlite' } }, getRepository: (entity) => repos.get(entity) }, state };
}

// A 3 ft wide, 10 ft long sticker job: cut from the 3 ft (42 in) roll, 3.048 m along it.
const spec = (extra = {}) => JSON.stringify({ width: 3, height: 10, unit: 'ft', totalAreaSqFt: 35, rollFeet: 3, rollWidthInches: 42, ...extra });
const job = (overrides) => ({ id: 'job1', jobNumber: 'VP-TEST-J01', serviceCode: 'sav-sticker', specification: spec(), ...overrides });

test('draws the length from the roll with the least left that still fits', async () => {
  const { manager, state } = fixture({ lines: [line('l1', 42, 62)], rolls: [roll('r1', 'l1', 42, 50), roll('r2', 'l1', 42, 12)] });
  const { consumption, note } = await computeRollConsumption(manager, job(), 'operator@vikipat.com');
  assert.ok(consumption);
  assert.equal(note, '');
  assert.equal(consumption.rollId, 'r2');
  assert.equal(consumption.quantity, 3.05);
  assert.equal(state.rolls[1].remainingMetres, 8.95);
  assert.equal(state.rolls[0].remainingMetres, 50);
  assert.equal(state.lines[0].stockQuantity, 58.95);
});

test('a 3.01 ft job is drawn from the 4 ft roll, never the 3 ft one', async () => {
  const { manager, state } = fixture({
    lines: [line('l3', 42, 50), line('l4', 50, 50)],
    rolls: [roll('r3', 'l3', 42, 50), roll('r4', 'l4', 50, 50)],
  });
  const { consumption } = await computeRollConsumption(manager, job({ specification: spec({ width: 3.01, rollFeet: 4, rollWidthInches: 50, totalAreaSqFt: 41.67 }) }), 'operator@vikipat.com');
  assert.equal(consumption.rollId, 'r4');
  assert.equal(state.rolls[0].remainingMetres, 50);
});

test('when the right width is too short nothing is deducted and the nearest roll that fits is suggested', async () => {
  const { manager, state } = fixture({
    lines: [line('l3', 42, 1), line('l4', 50, 50)],
    rolls: [roll('r3', 'l3', 42, 1, 'Roll 1'), roll('r4', 'l4', 50, 50, 'Roll 2')],
  });
  const { consumption, note } = await computeRollConsumption(manager, job(), 'operator@vikipat.com');
  assert.equal(consumption, null);
  assert.equal(state.consumption.length, 0);
  assert.equal(state.rolls[0].remainingMetres, 1);
  assert.match(note, /needs 3\.05 m of the 3 ft roll/);
  assert.match(note, /longest left is Roll 1 with 1 m/);
  assert.match(note, /Roll 2 \(50 in wide, 50 m left\)/);
  assert.match(note, /Log material use manually/);
});

test('says so when no roll of the width is in stock and no wider roll has enough', async () => {
  const { manager } = fixture({ lines: [line('l3', 42, 0)], rolls: [] });
  const { consumption, note } = await computeRollConsumption(manager, job(), 'operator@vikipat.com');
  assert.equal(consumption, null);
  assert.match(note, /No 3 ft roll is in stock/);
  assert.match(note, /No wider roll has enough/);
});

test('a job priced before roll widths existed works out its roll from the material', async () => {
  const { manager, state } = fixture({ lines: [line('l3', 40, 50)], rolls: [roll('r3', 'l3', 40, 50)] });
  const { consumption } = await computeRollConsumption(manager, job({ specification: JSON.stringify({ width: 3, height: 10, unit: 'ft', totalAreaSqFt: 35 }) }), 'operator@vikipat.com');
  assert.equal(consumption.rollId, 'r3');
  assert.equal(state.rolls[0].remainingMetres, 46.8);
});

test('no stock line for the service means nothing to draw and no note', async () => {
  const { manager } = fixture({ lines: [], rolls: [] });
  assert.deepEqual(await computeRollConsumption(manager, job(), 'operator@vikipat.com'), { consumption: null, note: '' });
});

test('a job with no dimensions on its specification draws nothing', async () => {
  const { manager } = fixture({ lines: [line('l3', 42, 50)], rolls: [roll('r3', 'l3', 42, 50)] });
  const result = await computeRollConsumption(manager, job({ specification: '{}' }), 'operator@vikipat.com');
  assert.equal(result.consumption, null);
});

test('a stock line recorded by nominal feet still matches its roll', () => {
  const sticker3ft = { feet: 3, inches: 42 };
  assert.equal(stockLineWidthMatches({ rollWidthMetres: 42 * INCHES }, sticker3ft), true);
  assert.equal(stockLineWidthMatches({ rollWidthMetres: 36 * INCHES }, sticker3ft), true);
  assert.equal(stockLineWidthMatches({ rollWidthMetres: 50 * INCHES }, sticker3ft), false);
  assert.equal(stockLineWidthMatches({ rollWidthMetres: null }, sticker3ft), false);
});

const admin = { email: 'staff', role: 'admin', departmentId: null, strict: true };

function jobFixture({ existingConsumption = false, lines = [], rolls = [] } = {}) {
  const state = {
    job: { id: 'job', orderId: 'order', jobNumber: 'VP-J1', stage: 'client_review', internalNote: '', assignedTo: '', departmentId: 'dept-lf', internalApprovalStatus: 'pending', clientApprovalStatus: 'pending', serviceCode: 'sav-sticker', specification: spec() },
    order: { id: 'order', orderNumber: 'VP', customerName: 'Customer', status: 'ready_for_production' },
    activity: [], history: [], lines, rolls, stockActivity: [], consumption: existingConsumption ? [{ jobId: 'job' }] : [],
  };
  const jobs = { manager: { connection: { options: { type: 'sqlite' } }, transaction: async (fn) => {
    const repos = repositories(state);
    repos.set(ProductionJob, { findOne: async () => state.job, save: async (j) => { Object.assign(state.job, j); return state.job; } });
    repos.set(Order, { findOne: async () => state.order, save: async (o) => { Object.assign(state.order, o); return state.order; } });
    repos.set(ProductionJobActivity, { save: async (a) => { state.activity.push(a); } });
    repos.set(OrderStatusHistory, { save: async (h) => { state.history.push(h); } });
    repos.set(Department, { findOne: async () => ({ id: 'dept-lf', code: 'large_format' }) });
    repos.set(PaymentTransaction, { findBy: async () => [] });
    return fn({ connection: { options: { type: 'sqlite' } }, getRepository: (entity) => repos.get(entity) });
  } } };
  const notify = async () => {};
  const service = new OrderService(null, null, null, null, null, jobs, null, null, null, null, null, { queueEmail: notify, queueWhatsApp: notify, queueSms: async () => {} }, null, null, null, null);
  return { service, state };
}

test('a job already carrying a consumption row is not drawn from again on a second convert entry', async () => {
  const { service, state } = jobFixture({ existingConsumption: true, lines: [line('l3', 42, 50)], rolls: [roll('r3', 'l3', 42, 50)] });
  await service.updateProductionJob('job', { stage: 'convert' }, admin);
  assert.equal(state.job.stage, 'convert');
  assert.equal(state.consumption.length, 1);
  assert.equal(state.rolls[0].remainingMetres, 50);
});

test('entering convert no longer draws from a roll: staff record what they used', async () => {
  const { service, state } = jobFixture({ lines: [line('l3', 42, 50)], rolls: [roll('r3', 'l3', 42, 50)] });
  await service.updateProductionJob('job', { stage: 'convert' }, admin);
  assert.equal(state.consumption.length, 0);
  assert.equal(state.rolls[0].remainingMetres, 50);
});

test('no roll material is configured for the service at all: no false flag is raised', async () => {
  const { service, state } = jobFixture({ lines: [], rolls: [] });
  await service.updateProductionJob('job', { stage: 'convert' }, admin);
  assert.equal(state.activity[0].note, '');
});

const { allowedProductionStages } = require('../dist/production-workflow');

test('the stage workflow cannot skip past convert — every non-cancel path to print/finishing/deliver passes through it', () => {
  assert.ok(!allowedProductionStages('large_format', 'client_review').includes('print'));
  assert.ok(!allowedProductionStages('large_format', 'client_review').includes('finishing'));
  assert.ok(!allowedProductionStages('large_format', 'client_review').includes('deliver'));
  assert.ok(!allowedProductionStages('large_format', 'design').includes('convert'));
  assert.ok(!allowedProductionStages('large_format', 'internal_review').includes('convert'));
});

test('a job priced on its entered width still draws height x pieces from the roll', async () => {
  const { manager } = fixture({ lines: [line('l1', 42, 62)], rolls: [roll('r1', 'l1', 42, 50)] });
  const { consumption } = await computeRollConsumption(manager, job({ specification: spec({ billing: 'entered', totalAreaSqFt: 30 }) }), 'operator@vikipat.com');
  assert.equal(consumption.quantity, 3.05);
});

test('a job cannot leave print until the materials used are recorded', async () => {
  const { service, state } = jobFixture();
  state.job.stage = 'print';
  await assert.rejects(service.updateProductionJob('job', { stage: 'deliver' }, admin), /materials used/);
  assert.equal(state.job.stage, 'print');
  state.consumption.push({ jobId: 'job' });
  await service.updateProductionJob('job', { stage: 'deliver' }, admin);
  assert.equal(state.job.stage, 'deliver');
});
