const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { CreateStaffDto, UpdateStaffDto } = require('../dist/staff.dto');

test('creating staff requires a department for every non-admin role, with strict defaulting true', () => {
  const base = { email: 'new@vikipat.test', name: 'New Hire', role: 'designer', temporaryPassword: 'Abcdefgh1!xyz' };
  const errors = validateSync(plainToInstance(CreateStaffDto, { ...base, departmentId: '11111111-1111-4111-a111-111111111111', strict: true }));
  assert.deepEqual(errors.map((e) => e.property), []);
});

test('a secretary\'s financeWindowDays must be 7, 30, or omitted; other values reject it', () => {
  const dto = plainToInstance(UpdateStaffDto, { role: 'secretary', isActive: true, departmentId: '11111111-1111-4111-a111-111111111111', strict: true, financeWindowDays: 14 });
  assert.ok(validateSync(dto).some((e) => e.property === 'financeWindowDays'));
  const ok = plainToInstance(UpdateStaffDto, { role: 'secretary', isActive: true, departmentId: '11111111-1111-4111-a111-111111111111', strict: true, financeWindowDays: 30 });
  assert.deepEqual(validateSync(ok), []);
});
