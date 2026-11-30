const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { normalizePhone, SmsService } = require('../dist/sms.service');
const { NotificationService } = require('../dist/notification.service');

test('Ghana numbers are put in international form', () => {
  assert.equal(normalizePhone('024 123 4567'), '233241234567');
  assert.equal(normalizePhone('+233 24 123 4567'), '233241234567');
  assert.equal(normalizePhone('0233241234567'), '233241234567');
  assert.equal(normalizePhone('241234567'), '233241234567');
  assert.equal(normalizePhone('+44 7700 900123'), '447700900123');
  assert.equal(normalizePhone('123'), null);
  assert.equal(normalizePhone(''), null);
});

function service({ source = 'online', phone = '0244000000', configured = true, enabled = true } = {}) {
  const sent = [];
  const saved = [];
  const outbox = {
    create: (d) => ({ ...d, status: 'pending', attempts: 0 }),
    save: async (r) => { if (!r.id) { r.id = `n${saved.length + 1}`; saved.push(r); } return r; },
    update: async () => ({ affected: 1 }),
  };
  const settings = { find: async () => [{ smsNotificationsEnabled: enabled }] };
  const sms = { configured, send: async (to, text) => { sent.push([to, text]); } };
  const notifications = new NotificationService(outbox, settings, { send: async () => {} }, sms);
  return { notifications, sent, saved, order: { id: 'o1', source, customerPhone: phone, customerEmail: '' } };
}

test('an online customer is texted', async () => {
  const { notifications, order, sent, saved } = service();
  await notifications.queueSms(order, 'order_created', { text: 'Hello Ama, your order VP-1 is received.' });
  assert.equal(sent.length, 1);
  assert.match(sent[0][1], /^Vikipat: Hello Ama/);
  assert.equal(saved[0].channel, 'sms');
  assert.equal(saved[0].status, 'sent');
});

test('a walk-in customer is never texted', async () => {
  const { notifications, order, sent, saved } = service({ source: 'walk_in' });
  await notifications.queueSms(order, 'order_created', { text: 'Hello' });
  assert.equal(sent.length, 0);
  assert.equal(saved.length, 0);
});

test('affiliate and salesperson customers are texted', async () => {
  for (const source of ['affiliate', 'salesperson']) {
    const { notifications, order, sent } = service({ source });
    await notifications.queueSms(order, 'order_status', { text: 'Ready' });
    assert.equal(sent.length, 1, source);
  }
});

test('nothing is queued without a phone number, a provider key or with texting switched off', async () => {
  for (const options of [{ phone: '' }, { configured: false }, { enabled: false }]) {
    const { notifications, order, saved } = service(options);
    await notifications.queueSms(order, 'order_created', { text: 'Hello' });
    assert.equal(saved.length, 0, JSON.stringify(options));
  }
});

test('the provider request carries the key, sender and international number', async () => {
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url, init) => { calls.push([url, init]); return { ok: true, json: async () => ({ status: 'success' }) }; };
  process.env.SMS_API_KEY = 'secret'; process.env.SMS_SENDER_ID = 'Vikipat';
  try {
    await new SmsService().send('0244000000', 'Hi');
    assert.equal(calls[0][0], 'https://sms.arkesel.com/api/v2/sms/send');
    assert.equal(calls[0][1].headers['api-key'], 'secret');
    assert.deepEqual(JSON.parse(calls[0][1].body), { sender: 'Vikipat', message: 'Hi', recipients: ['233244000000'] });
    global.fetch = async () => ({ ok: true, json: async () => ({ status: 'error', message: 'Insufficient balance' }) });
    await assert.rejects(new SmsService().send('0244000000', 'Hi'), /Insufficient balance/);
  } finally { global.fetch = realFetch; delete process.env.SMS_API_KEY; delete process.env.SMS_SENDER_ID; }
});
