const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { receiptToken, validReceiptToken } = require('../dist/receipt.token');
const { buildReceiptModel } = require('../dist/receipt.model');
const { renderReceiptPdf } = require('../dist/receipt.pdf');
const { renderReceiptEmail } = require('../dist/receipt.email');
const { ReceiptService } = require('../dist/receipt.service');
const { NotificationService } = require('../dist/notification.service');
const { MailService } = require('../dist/mail.service');

const business = { name: 'Vikipat Media Solutions', address: 'Accra', phone: '024', email: 'info@x.com', website: 'x.com' };
const order = { id: 'o1', orderNumber: 'VP-ABCD1234', customerName: 'Ama <b>Owusu</b>', customerEmail: 'ama@x.com', customerPhone: '0244', status: 'paid', paymentStatus: 'paid', subtotalPesewas: 9000, designFeePesewas: 0, deliveryFeePesewas: 0, totalPesewas: 9000, refundedPesewas: 0, createdAt: new Date('2026-11-20T10:00:00Z'), promisedDate: '' };
const items = [{ id: 'i1', kind: 'large_format', name: 'Flexy / Banner', quantity: 1, totalPesewas: 9000, specification: JSON.stringify({ width: 3, height: 3, unit: 'ft' }) }];
const payments = [{ id: 'p1', orderId: 'o1', status: 'paid', provider: 'paystack', reference: 'R1', externalReference: '', amountPesewas: 9000, paidAt: new Date('2026-11-20T10:05:00Z'), createdAt: new Date() }];
const model = () => buildReceiptModel({ order, items, payments, refunds: [], business, terms: 'Terms apply.' });

test('a receipt link only opens for its own order', () => {
  const token = receiptToken('o1');
  assert.equal(validReceiptToken('o1', token), true);
  assert.equal(validReceiptToken('o2', token), false);
  assert.equal(validReceiptToken('o1', undefined), false);
  assert.equal(validReceiptToken('o1', token.slice(0, -1) + 'x'), false);
  assert.equal(validReceiptToken('o1', 'short'), false);
});

test('the PDF is a real document', async () => {
  const pdf = await renderReceiptPdf(model());
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 20000);
});

test('a long order runs onto a second page without breaking', async () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ ...items[0], id: `i${i}`, name: `Item number ${i + 1}` }));
  const m = buildReceiptModel({ order, items: many, payments, refunds: [], business, terms: 'Terms apply.' });
  const pdf = await renderReceiptPdf(m);
  assert.ok((pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length >= 2);
});

test('the receipt email carries the summary, the download link and escapes names', () => {
  const email = renderReceiptEmail(model(), { download: 'https://api.x/receipt.pdf?t=abc&u=1', track: 'https://x/track' });
  assert.equal(email.subject, 'Your receipt RCT-VP-ABCD1234');
  assert.match(email.text, /Download your receipt: https:\/\/api\.x\/receipt\.pdf/);
  assert.match(email.html, /Download receipt \(PDF\)/);
  assert.match(email.html, /GH₵ 90\.00/);
  assert.ok(!email.html.includes('<b>Owusu</b>'));
  assert.match(email.html, /&amp;u=1/);
  assert.equal(email.filename, 'RCT-VP-ABCD1234.pdf');
});

test('an unpaid order gets an invoice email with the balance due', () => {
  const unpaid = buildReceiptModel({ order: { ...order, paymentStatus: 'unpaid', status: 'awaiting_payment' }, items, payments: [], refunds: [], business, terms: '' });
  const email = renderReceiptEmail(unpaid, { download: 'd', track: 't' });
  assert.equal(email.subject, 'Your invoice INV-VP-ABCD1234');
  assert.match(email.html, /Balance due/);
});

test('opening a receipt with the wrong token is refused', async () => {
  const orders = { findOneBy: async () => order };
  const service = new ReceiptService(orders, null, null, null, null, null);
  await assert.rejects(service.modelByLink('VP-ABCD1234', 'wrong'), /Receipt not found/);
  await assert.rejects(service.modelByLink('VP-ABCD1234', undefined), /Receipt not found/);
});

test('a receipt can be opened with the right token', async () => {
  const repo = (rows) => ({ find: async () => rows, findBy: async () => rows, findOneBy: async () => rows[0] });
  const service = new ReceiptService({ findOneBy: async () => order }, repo(items), repo(payments), repo([]), { find: async () => [{ location: 'Mallam, Accra', phone: '024 236 6523' }] }, { findOneBy: async () => null });
  const m = await service.modelByLink('VP-ABCD1234', receiptToken('o1'));
  assert.equal(m.business.address, 'Mallam, Accra');
  assert.ok(m.terms.length > 20);
  assert.equal(m.kind, 'receipt');
});

test('the payment email goes out with the receipt PDF attached', async () => {
  const sent = [];
  const outbox = { create: (d) => ({ ...d, status: 'pending', attempts: 0 }), save: async (r) => { r.id ??= 'n1'; return r; }, update: async () => ({ affected: 1 }) };
  const receipts = { emailFor: async () => ({ subject: 'Your receipt', text: 't', html: '<p>h</p>', attachments: [{ filename: 'r.pdf', content: Buffer.from('%PDF-') }] }) };
  const notifications = new NotificationService(outbox, { find: async () => [] }, { send: async (m) => { sent.push(m); } }, { configured: false }, receipts);
  await notifications.queueEmail({ id: 'o1', customerEmail: 'ama@x.com' }, 'payment_received', { receiptOrderId: 'o1', subject: 'old', text: 'old' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].subject, 'Your receipt');
  assert.equal(sent[0].attachments[0].filename, 'r.pdf');
});

test('the mail provider receives the attachment as base64', async () => {
  const realFetch = global.fetch;
  let body;
  global.fetch = async (url, init) => { body = JSON.parse(init.body); return { ok: true, text: async () => '' }; };
  process.env.RESEND_API_KEY = 'k';
  try {
    await new MailService().send({ to: 'a@b.com', subject: 's', text: 't', attachments: [{ filename: 'r.pdf', content: Buffer.from('%PDF-1') }] });
    assert.deepEqual(body.attachments, [{ filename: 'r.pdf', content: Buffer.from('%PDF-1').toString('base64') }]);
  } finally { global.fetch = realFetch; delete process.env.RESEND_API_KEY; }
});
