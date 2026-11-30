const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { LowStockService } = require('../dist/low-stock.service');

function fixture(item) {
  const state = { item: { id: 'm1', name: 'Flexy 4 ft', unit: 'm', stockQuantity: 100, lowStockThreshold: 20, lowStockNotifiedAt: null, ...item }, mails: [], failMail: false };
  const items = {
    findOneBy: async () => ({ ...state.item }),
    find: async () => [{ ...state.item }],
    update: async (where, patch) => {
      if (where.lowStockNotifiedAt && state.item.lowStockNotifiedAt) return { affected: 0 };
      Object.assign(state.item, patch);
      return { affected: 1 };
    },
  };
  const mail = { send: async (m) => { if (state.failMail) throw new Error('mail down'); state.mails.push(m); } };
  return { service: new LowStockService({ subscribers: [] }, items, mail), state };
}

test('emails the owner once when stock reaches the alert level', async () => {
  const { service, state } = fixture({ stockQuantity: 20 });
  assert.equal(await service.check('m1'), true);
  assert.equal(state.mails.length, 1);
  assert.match(state.mails[0].subject, /Low stock: Flexy 4 ft/);
  assert.match(state.mails[0].text, /down to 20 m/);
  assert.equal(await service.check('m1'), false);
  assert.equal(state.mails.length, 1);
});

test('does not email while stock is above the alert level', async () => {
  const { service, state } = fixture({ stockQuantity: 21 });
  assert.equal(await service.check('m1'), false);
  assert.equal(state.mails.length, 0);
});

test('restocking clears the notice so the next dip emails again', async () => {
  const { service, state } = fixture({ stockQuantity: 5 });
  await service.check('m1');
  state.item.stockQuantity = 150;
  await service.check('m1');
  assert.equal(state.item.lowStockNotifiedAt, null);
  state.item.stockQuantity = 15;
  await service.check('m1');
  assert.equal(state.mails.length, 2);
});

test('a failed email is retried on the next check', async () => {
  const { service, state } = fixture({ stockQuantity: 5 });
  state.failMail = true;
  assert.equal(await service.check('m1'), false);
  assert.equal(state.item.lowStockNotifiedAt, null);
  state.failMail = false;
  assert.equal(await service.check('m1'), true);
  assert.equal(state.mails.length, 1);
});

test('the sweep emails materials that are low and not yet told', async () => {
  const { service, state } = fixture({ stockQuantity: 3 });
  await service.sweep();
  assert.equal(state.mails.length, 1);
});
