const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Tables made by a migration are never touched by TypeORM's sync in production,
// so an id column needs its own default or the first insert fails.
test('every table a migration creates gives its uuid id a default', () => {
  const dir = path.join(__dirname, '../src/migrations');
  const missing = [];
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.ts'))) {
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const match of text.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"\s*\(\s*"id" uuid PRIMARY KEY(?! DEFAULT gen_random_uuid\(\))/g)) {
      missing.push(`${file}: ${match[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});
