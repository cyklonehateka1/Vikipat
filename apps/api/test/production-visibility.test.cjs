const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { OrderService } = require('../dist/order.service');
const { ProductionJob, ProductionJobActivity, Order, OrderStatusHistory, Department, MaterialConsumption, PaymentTransaction, User } = require('../dist/entities');

const admin = { email: 'staff', role: 'admin', departmentId: null, strict: true };

function fixture({ failAudit = false, departmentCode = 'large_format' } = {}) {
  const state = { job: { id: 'job', orderId: 'order', jobNumber: 'VP-J1', stage: 'intake', internalNote: '', assignedTo: '', departmentId: 'dept-lf', internalApprovalStatus: 'pending', clientApprovalStatus: 'pending', specification: '{}' }, order: { id: 'order', orderNumber: 'VP', customerName: 'Customer', status: 'paid' }, activity: [], history: [] };
  const messages = [];
  let committed = false;
  const jobs = { manager: { transaction: async fn => {
    const draft = structuredClone(state);
    const repositories = new Map([
      [ProductionJob, { findOne: async () => draft.job, save: async job => job }],
      [Order, { findOne: async () => draft.order, save: async order => order }],
      [ProductionJobActivity, { save: async activity => { if (failAudit) throw new Error('audit failed'); draft.activity.push(activity); } }],
      [OrderStatusHistory, { save: async history => draft.history.push(history) }],
      [Department, { findOne: async () => ({ id: draft.job.departmentId, code: departmentCode }) }],
      [PaymentTransaction, { findBy: async () => [] }],
      [MaterialConsumption, { existsBy: async () => true }],
      [User, { existsBy: async () => true }],
    ]);
    const result = await fn({ connection: { options: { type: 'sqlite' } }, getRepository: entity => repositories.get(entity) });
    Object.assign(state, draft);
    committed = true;
    return result;
  } } };
  const notify = async (...args) => { assert.equal(committed, true, 'notify only after commit'); messages.push(args); };
  const service = new OrderService(null, null, null, null, null, jobs, null, null, null, null, null, { queueEmail: notify, queueWhatsApp: notify, queueSms: async () => {} });
  return { service, state, messages };
}

test('stage changes keep sensitive production notes in staff activity only', async () => {
  const { service, state, messages } = fixture();
  await service.updateProductionJob('job', { stage: 'design', internalNote: 'PRIVATE: supplier cost 900', assignedTo: 'Private operator' }, admin);
  assert.equal(state.activity[0].note, 'PRIVATE: supplier cost 900');
  assert.equal(state.job.internalNote, state.activity[0].note);
  assert.equal(state.order.status, 'artwork_review');
  assert.equal(state.history[0].customerVisible, true);
  assert.equal(state.history[0].note, 'Your order is now Artwork review.');
  assert.equal(messages.length, 2);
  assert.doesNotMatch(JSON.stringify([state.history, messages.map(message => message[2])]), /PRIVATE|Private operator/);
});

test('assignment and note edits do not change order status or send customer updates', async () => {
  const { service, state, messages } = fixture();
  await service.updateProductionJob('job', { stage: 'intake', internalNote: 'Staff only', assignedTo: 'Designer' }, admin);
  assert.equal(state.job.assignedTo, 'Designer');
  assert.equal(state.order.status, 'paid');
  assert.equal(state.history.length, 0);
  assert.equal(messages.length, 0);
  assert.equal(state.activity.length, 1);
});

test('retrying the same stage sends no duplicate customer update and allows clearing notes', async () => {
  const { service, state, messages } = fixture();
  await service.updateProductionJob('job', { stage: 'design', internalNote: 'Private' }, admin);
  await service.updateProductionJob('job', { stage: 'design', internalNote: '' }, admin);
  assert.equal(state.job.internalNote, '');
  assert.equal(state.history.length, 1);
  assert.equal(messages.length, 2);
});

test('audit failure rolls back job updates and sends no notification', async () => {
  const { service, state, messages } = fixture({ failAudit: true });
  await assert.rejects(service.updateProductionJob('job', { stage: 'design', internalNote: 'Private' }, admin), /audit failed/);
  assert.equal(state.job.stage, 'intake');
  assert.equal(state.job.internalNote, '');
  assert.equal(state.history.length, 0);
  assert.equal(messages.length, 0);
});

for (const [from, to] of [['intake', 'deliver'], ['intake', 'convert'], ['convert', 'finishing'], ['blocked', 'deliver'], ['deliver', 'convert'], ['cancelled', 'intake']]) {
  test(`rejects ${from} -> ${to} without writes or notifications`, async () => {
    const { service, state, messages } = fixture();
    state.job.stage = from;
    const before = structuredClone(state);
    await assert.rejects(service.updateProductionJob('job', { stage: to, internalNote: 'Invalid edit' }, admin), /Cannot move production job/);
    assert.deepEqual(state, before);
    assert.equal(messages.length, 0);
  });
}

for (const [from, to] of [['design', 'internal_review'], ['internal_review', 'design'], ['client_review', 'convert'], ['convert', 'print'], ['print', 'finishing'], ['print', 'deliver'], ['finishing', 'deliver'], ['blocked', 'design'], ['intake', 'cancelled']]) {
  test(`allows and audits ${from} -> ${to}`, async () => {
    const { service, state } = fixture();
    state.job.stage = from;
    await service.updateProductionJob('job', { stage: to }, admin);
    assert.equal(state.job.stage, to);
    assert.equal(state.activity[0].fromStage, from);
    assert.equal(state.activity[0].toStage, to);
    assert.equal(state.activity[0].actor, admin.email);
  });
}

test('completed jobs still allow staff-only assignment edits', async () => {
  const { service, state, messages } = fixture();
  state.job.stage = 'deliver';
  await service.updateProductionJob('job', { stage: 'deliver', assignedTo: 'Operator' }, admin);
  assert.equal(state.job.assignedTo, 'Operator');
  assert.equal(messages.length, 0);
});

test('job list exposes allowed stages from the server policy', async () => {
  const { service } = fixture();
  service.jobs.find = async () => [{ id: 'done', stage: 'deliver', departmentId: 'dept-lf' }, { id: 'printing', stage: 'print', departmentId: 'dept-lf' }];
  service.departments = { find: async () => [{ id: 'dept-lf', code: 'large_format' }] };
  service.orders = { findBy: async () => [] };
  service.payments = { paidFor: async () => [] };
  const jobs = await service.listProductionJobs(admin);
  assert.deepEqual(jobs[0].allowedStages, ['deliver']);
  assert.deepEqual(jobs[1].allowedStages, ['print', 'finishing', 'deliver', 'blocked', 'cancelled']);
});

test('a job whose department cannot be resolved does not crash the whole list', async () => {
  const { service } = fixture();
  service.jobs.find = async () => [{ id: 'orphan', stage: 'print', departmentId: 'dept-missing' }, { id: 'done', stage: 'deliver', departmentId: 'dept-lf' }];
  service.departments = { find: async () => [{ id: 'dept-lf', code: 'large_format' }] };
  service.orders = { findBy: async () => [] };
  service.payments = { paidFor: async () => [] };
  const jobs = await service.listProductionJobs(admin);
  assert.deepEqual(jobs[0].allowedStages, []);
  assert.deepEqual(jobs[1].allowedStages, ['deliver']);
});

for (const dto of [{stage:'design',assignedTo:'Other'}, {stage:'design',dueDate:'2026-09-20'}]) {
  test('specialist cannot smuggle assignment changes with a permitted stage change',async()=>{
    const {service,state,messages}=fixture();
    const designer = { email: 'designer', role: 'designer', departmentId: state.job.departmentId, strict: true };
    const before=structuredClone(state);
    await assert.rejects(service.updateProductionJob('job',dto,designer),/assignment permission/);
    assert.deepEqual(state,before);
    assert.equal(messages.length,0);
  });
}

test('an operator may move a job out of client review',async()=>{
  const {service,state}=fixture();
  state.job.stage='client_review';
  const operator = { email: 'operator', role: 'production_operator', departmentId: state.job.departmentId, strict: true };
  await service.updateProductionJob('job',{stage:'design'},operator);
  assert.equal(state.job.stage,'design');
});

test('designer may move artwork and retain unchanged assignment metadata',async()=>{
  const {service,state}=fixture();
  const designer = { email: 'designer', role: 'designer', departmentId: state.job.departmentId, strict: true };
  await service.updateProductionJob('job',{stage:'design',assignedTo:'',internalNote:'Reviewed'},designer);
  assert.equal(state.job.stage,'design');
  assert.equal(state.activity[0].actor,'designer');
});

test('a strict staff member from another department cannot change this job\'s stage', async () => {
  const { service, state } = fixture();
  const before = structuredClone(state);
  const outsider = { email: 'outsider@vikipat.test', role: 'production_operator', departmentId: 'dept-other', strict: true };
  await assert.rejects(service.updateProductionJob('job', { stage: 'intake' }, outsider), /department/);
  assert.deepEqual(state, before);
});

test('rejecting client_review resets only client_review and sends the job back to design', async () => {
  const { service, state } = fixture();
  state.job.stage = 'client_review';
  state.job.internalApprovalStatus = 'approved';
  const secretary = { email: 'secretary@vikipat.test', role: 'secretary', departmentId: state.job.departmentId, strict: true };
  await service.updateProductionJob('job', { approvalGate: 'client', approved: false }, secretary);
  assert.equal(state.job.stage, 'design');
  assert.equal(state.job.clientApprovalStatus, 'pending');
  assert.equal(state.job.internalApprovalStatus, 'approved', 'the other gate is untouched');
});

test('rejecting client_review a second time after redo still only resets client_review, not a stale internal_review carryover', async () => {
  const { service, state } = fixture();
  state.job.stage = 'client_review';
  state.job.internalApprovalStatus = 'approved';
  const secretary = { email: 'secretary@vikipat.test', role: 'secretary', departmentId: state.job.departmentId, strict: true };
  const designer = { email: 'designer@vikipat.test', role: 'designer', departmentId: state.job.departmentId, strict: true };
  // First reject → redo (back at design) → resubmit for internal review → re-approve internal → reject again.
  await service.updateProductionJob('job', { approvalGate: 'client', approved: false }, secretary);
  assert.equal(state.job.stage, 'design');
  await service.updateProductionJob('job', { stage: 'internal_review' }, designer);
  await service.updateProductionJob('job', { approvalGate: 'internal', approved: true }, designer);
  assert.equal(state.job.stage, 'client_review');
  await service.updateProductionJob('job', { approvalGate: 'client', approved: false }, secretary);
  assert.equal(state.job.stage, 'design');
  assert.equal(state.job.clientApprovalStatus, 'pending');
  assert.equal(state.job.internalApprovalStatus, 'approved', 'the second client rejection did not touch internal_review\'s status');
});

test('a non-strict production operator from another department may still change this job\'s stage', async () => {
  const { service, state } = fixture();
  state.job.stage = 'print';
  const outsider = { email: 'loose@vikipat.test', role: 'production_operator', departmentId: 'dept-other', strict: false };
  await service.updateProductionJob('job', { stage: 'finishing' }, outsider);
  assert.equal(state.job.stage, 'finishing');
});

test('a non-strict designer outside their department can move a job on', async () => {
  const { service, state } = fixture();
  state.job.stage = 'print';
  const outsider = { email: 'loose-designer@vikipat.test', role: 'designer', departmentId: 'dept-other', strict: false };
  await service.updateProductionJob('job', { stage: 'finishing' }, outsider);
  assert.equal(state.job.stage, 'finishing');
});

test('customization produce cannot advance to deliver with an empty checklist', async () => {
  const { service, state } = fixture({ departmentCode: 'customization_branding' });
  state.job.stage = 'produce';
  state.job.specification = JSON.stringify({ checklist: {} });
  const operator = { email: 'op@vikipat.test', role: 'production_operator', departmentId: state.job.departmentId, strict: true };
  await assert.rejects(service.updateProductionJob('job', { stage: 'deliver' }, operator), /checklist/);
});
