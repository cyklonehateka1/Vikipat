const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { MaterialService } = require('../dist/material.service');

function service({ rows, jobs, items }) {
  const consumption = { find: async () => rows };
  const jobRepo = { find: async () => jobs, manager: { getRepository: () => ({ find: async () => items }) } };
  return new MaterialService({}, null, null, jobRepo, consumption, null, null, null, null);
}

const rows = [
  { jobId: 'j1', materialItemId: 'm1', materialName: 'Flex', unit: 'm', quantity: 10, wastedQuantity: 2, wasteReason: 'misprint', costPesewas: 12000, createdAt: new Date('2026-12-02T10:00:00Z') },
  { jobId: 'j2', materialItemId: 'm1', materialName: 'Flex', unit: 'm', quantity: 5, wastedQuantity: 1, wasteReason: 'cutting_error', costPesewas: 6000, createdAt: new Date('2026-12-03T10:00:00Z') },
  { jobId: 'j1', materialItemId: 'm2', materialName: 'Vinyl', unit: 'm', quantity: 3, wastedQuantity: 0, wasteReason: '', costPesewas: 3000, createdAt: new Date('2026-12-02T11:00:00Z') },
];
const jobs = [{ id: 'j1', jobNumber: 'VP-1-J01', orderItemId: 'i1' }, { id: 'j2', jobNumber: 'VP-2-J01', orderItemId: 'i2' }];
const items = [{ id: 'i1', totalPesewas: 50000 }, { id: 'i2', totalPesewas: 20000 }];

test('report totals used, wasted, cost and the sales of the jobs each material went into', async () => {
  const report = await service({ rows, jobs, items }).usageReport('2026-12-01', '2026-12-31');
  const flex = report.materials.find((m) => m.materialItemId === 'm1');
  assert.equal(flex.used, 15);
  assert.equal(flex.wasted, 3);
  assert.deepEqual(flex.wasteByReason, { misprint: 2, cutting_error: 1 });
  assert.equal(flex.costPesewas, 18000);
  assert.equal(flex.salesPesewas, 70000);
  assert.equal(flex.madePesewas, 52000);
  assert.deepEqual(flex.jobs.map((j) => j.jobNumber).sort(), ['VP-1-J01', 'VP-2-J01']);
  const vinyl = report.materials.find((m) => m.materialItemId === 'm2');
  assert.equal(vinyl.salesPesewas, 50000);
});

test('report overall totals count each job sale once even when several materials were used', async () => {
  const report = await service({ rows, jobs, items }).usageReport('2026-12-01', '2026-12-31');
  assert.equal(report.totals.salesPesewas, 70000);
  assert.equal(report.totals.costPesewas, 21000);
  assert.equal(report.totals.madePesewas, 49000);
});
