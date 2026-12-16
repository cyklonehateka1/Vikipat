const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { StorageService } = require('../dist/storage.service');

test('without object storage keys a file is saved on disk and served from /uploads', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uploads-'));
  const saved = { ...process.env };
  for (const k of ['S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY']) delete process.env[k];
  process.env.UPLOAD_DIRECTORY = dir;
  process.env.API_PUBLIC_URL = 'https://api.example.com/';
  try {
    const storage = new StorageService();
    const result = await storage.upload({ buffer: Buffer.from('png'), mimetype: 'image/png', originalname: 'a.png', size: 3 }, { prefix: 'artwork', kind: 'artwork' });
    assert.match(result.url, /^https:\/\/api\.example\.com\/uploads\/artwork\/[0-9a-f-]+\.png$/);
    assert.equal(fs.readFileSync(path.join(dir, result.key)).toString(), 'png');
    await storage.delete(result.key);
    assert.equal(fs.existsSync(path.join(dir, result.key)), false);
    const outside = path.join(path.dirname(dir), `${path.basename(dir)}-keep.txt`);
    fs.writeFileSync(outside, 'keep');
    await storage.delete(`../${path.basename(outside)}`);
    assert.equal(fs.existsSync(outside), true, 'a key that climbs out of the uploads folder is ignored');
  } finally { process.env = saved; }
});
