const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { ReceiptService } = require('../dist/receipt.service');

test('the receipt carries the non-refundable payments message', async () => {
  const text = await ReceiptService.prototype.terms.call({});
  assert.equal(text, 'Payments are non-refundable unless a problem is caused by us and cannot be fixed with a replacement.');
});
