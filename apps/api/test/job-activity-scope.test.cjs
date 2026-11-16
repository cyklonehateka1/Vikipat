const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { OrderService } = require('../dist/order.service');

function fixture() {
  const job = { id: 'job', orderId: 'order', jobNumber: 'VP-J1', departmentId: 'dept-lf' };
  const jobs = { findOneBy: async () => job };
  const activity = [];
  const jobActivity = { find: async () => activity, create: (d) => ({ ...d }), save: async (d) => { activity.push(d); return d; } };
  const service = new OrderService(null, null, null, null, null, jobs, jobActivity);
  return { service, activity };
}

const insider = { email: 'designer@vikipat.test', role: 'designer', departmentId: 'dept-lf', strict: true };
const outsider = { email: 'outsider@vikipat.test', role: 'designer', departmentId: 'dept-other', strict: true };
const admin = { email: 'admin@vikipat.test', role: 'admin', departmentId: null, strict: true };

test('a strict staff member outside the job\'s department cannot read its activity', async () => {
  const { service } = fixture();
  await assert.rejects(service.listProductionJobActivity('job', outsider), /department/);
});

test('a strict staff member inside the job\'s department can read its activity', async () => {
  const { service } = fixture();
  const result = await service.listProductionJobActivity('job', insider);
  assert.deepEqual(result, []);
});

test('admin can read any job\'s activity', async () => {
  const { service } = fixture();
  const result = await service.listProductionJobActivity('job', admin);
  assert.deepEqual(result, []);
});

test('a strict staff member outside the job\'s department cannot add a note', async () => {
  const { service, activity } = fixture();
  await assert.rejects(service.addProductionJobNote('job', 'hello', outsider), /department/);
  assert.equal(activity.length, 0);
});

test('a strict staff member inside the job\'s department can add a note', async () => {
  const { service, activity } = fixture();
  await service.addProductionJobNote('job', 'hello', insider);
  assert.equal(activity.length, 1);
  assert.equal(activity[0].actor, insider.email);
});
