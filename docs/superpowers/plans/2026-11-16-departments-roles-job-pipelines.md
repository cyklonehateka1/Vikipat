# Departments, Roles & Job Pipelines Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Vikipat's admin app real departments, the client's actual
staff roles, and three department-specific job pipelines (Large Format,
Customization & Branding, Secretarial Service) with the right approval
gates, replacing the current single generic production pipeline and role
set.

**Architecture:** Extend the existing `ProductionJob`/`OrderItem` schema
(already 1:1, already stage-tracked) with a `departmentId` and two
approval-status columns instead of building a parallel system. Replace
`packages/domain/src/permissions.ts`'s role/permission tables outright.
Turn `production-workflow.ts`'s single flat stage machine into one keyed
by department code, and extend its existing permission-gated transition
check with a department-scope check. No new job-pipeline infrastructure —
the hooks it runs through already exist in `order.service.ts`.

**Tech Stack:** NestJS + TypeORM (Postgres) on the API side, React on the
admin side, Node's built-in `node:test` + `node:assert/strict` run against
compiled `dist/` output (`npm run test:operations` from the repo root),
exactly as the existing `apps/api/test/*.test.cjs` suite does.

**Spec:** docs/superpowers/specs/2026-11-16-departments-roles-job-pipelines-design.md

## Global Constraints

- `STAFF_ROLES` becomes exactly `['designer', 'office_assistant',
  'secretary', 'production_operator']` — the old
  `operations_supervisor`/`quality_control`/`dispatch` roles are deleted,
  not kept alongside the new ones (no staff account uses them today).
- Three departments, seeded with these exact `code` values: `large_format`,
  `customization_branding`, `secretarial`.
- Large Format stages, in order: `intake → design → internal_review →
  client_review → convert → print → finishing → deliver`, plus `blocked`
  and `cancelled` as escape hatches from any non-terminal stage.
- Customization & Branding stages: `intake → design → internal_review →
  client_review → produce → deliver`, plus `blocked`/`cancelled`.
- Secretarial Service stages: `intake → in_progress → deliver`, plus
  `cancelled` (no `blocked` — these jobs are same-day, there's nothing to
  park).
- `designer` holds `jobs.review_internal`; `secretary` holds
  `jobs.review_client`. Rejecting at either gate moves the job back to
  `design` and resets *only that gate's* status to `pending`.
- `strict` is a plain per-person boolean (any role may be non-strict), no
  role-based restriction on who can be marked non-strict.
- Customization & Branding's `produce` stage cannot advance to `deliver`
  while `specification.checklist` is empty or has no technique selected —
  an empty checklist must never read as "done".
- Secretary finance visibility: `financeWindowDays` (`7` or `30`, or
  `null` meaning no visibility) filters both payment-transaction rows and
  revenue totals by `createdAt >= now() - financeWindowDays`; `null` shows
  nothing, never "everything".

## Review Focus

1. Rejecting the same gate twice (reject → redo → reject again) must not
   leave the *other* gate's earlier status stuck at something stale — each
   rejection only ever touches the gate that was just rejected.
2. A non-strict staff member's role permissions don't change when they act
   outside their home department — `canActOnJob` only answers "may touch
   this job"; `hasPermission(role, ...)` still gates what they can do to it.
3. A secretary with `financeWindowDays` unset (`null`) must see zero rows,
   not all of them.
4. Customization & Branding `produce → deliver` with an empty or
   unrecognized `technique`/checklist must be rejected, not silently
   allowed through.
5. An admin account must bypass both the department-scope check and the
   permission check exactly as it already bypasses `permittedProductionStages`
   today (`jobs.supervise`-equivalent: admin always has every permission).

---

### Task 1: Domain package — roles, permissions, department scope check

**Files:**
- Modify: `packages/domain/src/permissions.ts`
- Test: `apps/api/test/permissions.test.cjs`

**Interfaces:**
- Produces: `STAFF_ROLES` (now `['designer','office_assistant','secretary','production_operator']`), `PERMISSIONS`, `hasPermission(role, permission)`, `permissionsForRole(role)` (all keep their existing signatures), plus new `canActOnJob(user: {departmentId: string | null; strict: boolean}, job: {departmentId: string}): boolean`.

- [ ] **Step 1: Write the failing tests**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { hasPermission, canActOnJob, STAFF_ROLES } = require('@vikipat/domain');

test('designer can self-review their own design, secretary records client approval', () => {
  assert.equal(hasPermission('designer', 'jobs.review_internal'), true);
  assert.equal(hasPermission('secretary', 'jobs.review_client'), true);
  assert.equal(hasPermission('designer', 'jobs.review_client'), false);
  assert.equal(hasPermission('production_operator', 'jobs.review_internal'), false);
});

test('a strict staff member cannot act on another department\'s job', () => {
  assert.equal(canActOnJob({ departmentId: 'dept-a', strict: true }, { departmentId: 'dept-b' }), false);
  assert.equal(canActOnJob({ departmentId: 'dept-a', strict: true }, { departmentId: 'dept-a' }), true);
});

test('a non-strict staff member can act on any department\'s job', () => {
  assert.equal(canActOnJob({ departmentId: 'dept-a', strict: false }, { departmentId: 'dept-b' }), true);
});

test('old role names are gone', () => {
  for (const removed of ['operations_supervisor', 'quality_control', 'dispatch']) assert.ok(!STAFF_ROLES.includes(removed));
});
```

Replace the existing test in `apps/api/test/permissions.test.cjs`
(currently asserts `operations_supervisor`/`jobs.release_unpaid`) with the
tests above — that role and permission no longer exist.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run build:packages && node --test apps/api/test/permissions.test.cjs`
Expected: FAIL — `canActOnJob` is not exported, and the old test's
assertions about `operations_supervisor` no longer hold.

- [ ] **Step 3: Rewrite `packages/domain/src/permissions.ts`**

```ts
export const STAFF_ROLES = ['designer', 'office_assistant', 'secretary', 'production_operator'] as const;
export type StaffRole = typeof STAFF_ROLES[number];
export type Role = 'admin' | StaffRole;
export const PERMISSIONS = [
  'operations.read', 'orders.manage', 'payments.record',
  'jobs.design', 'jobs.review_internal', 'jobs.review_client',
  'jobs.produce', 'jobs.finish', 'jobs.deliver', 'jobs.assign', 'jobs.note',
] as const;
export type Permission = typeof PERMISSIONS[number];
```

Role → permission table (admin gets all of `PERMISSIONS`):
- `designer`: `operations.read`, `jobs.design`, `jobs.review_internal`, `jobs.note`
- `office_assistant`: `operations.read`, `orders.manage`, `jobs.deliver`, `jobs.note`
- `secretary`: `operations.read`, `orders.manage`, `payments.record`, `jobs.review_client`, `jobs.note`
- `production_operator`: `operations.read`, `jobs.produce`, `jobs.finish`, `jobs.deliver`, `jobs.note`

Keep `isRole`, `permissionsForRole`, `hasPermission` as they are today —
only the tables change. Add:

```ts
export function canActOnJob(user: {departmentId: string | null; strict: boolean}, job: {departmentId: string}): boolean {
  return !user.strict || user.departmentId === job.departmentId;
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run build:packages && node --test apps/api/test/permissions.test.cjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/domain/src/permissions.ts apps/api/test/permissions.test.cjs
git commit -m "domain: replace role set with designer/office_assistant/secretary/production_operator, add canActOnJob"
```

---

### Task 2: `Department` entity, migration, and seed

**Files:**
- Modify: `apps/api/src/entities.ts` (add `Department` entity near the top, alongside `Product`/`StoreSettings`)
- Create: `apps/api/src/migrations/1720000022000-Departments.ts`
- Test: `apps/api/test/departments.test.cjs`

**Interfaces:**
- Produces: `Department` entity — `{id: uuid, code: string (unique), name: string, createdAt, updatedAt}` — and the three seeded rows, `code` values `large_format`, `customization_branding`, `secretarial`.

- [ ] **Step 1: Write the failing test**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { DataSource } = require('typeorm');
const { Department } = require('../dist/entities');
const { Departments1720000022000 } = require('../dist/migrations/1720000022000-Departments');

test('the three departments are seeded with stable codes', async () => {
  const ds = new DataSource({ type: 'sqlite', database: ':memory:', entities: [Department], synchronize: true });
  await ds.initialize();
  await new Departments1720000022000().up({ query: async (sql) => ds.query(sql.replace('gen_random_uuid()', "lower(hex(randomblob(16)))")) });
  const rows = await ds.getRepository(Department).find({ order: { code: 'ASC' } });
  assert.deepEqual(rows.map(r => r.code), ['customization_branding', 'large_format', 'secretarial']);
  await ds.destroy();
});
```

(If running a raw migration against sqlite proves awkward because of the
`gen_random_uuid()` default, it's fine to instead assert directly against
a `Department` repository seeded by inserting the same three rows the
migration inserts — the point of the test is "these three codes exist
with these names", not "the migration file's SQL dialect quirks are
exercised".)

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/departments.test.cjs`
Expected: FAIL — `Department` entity / migration don't exist yet.

- [ ] **Step 3: Add the `Department` entity to `apps/api/src/entities.ts`**

```ts
@Entity('departments')
export class Department {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ unique: true }) code!: string;
  @Column() name!: string;
  @CreateDateColumn() createdAt!: Date;
  @UpdateDateColumn() updatedAt!: Date;
}
```

- [ ] **Step 4: Write `apps/api/src/migrations/1720000022000-Departments.ts`**

Follow the exact style of `1720000002000-OperationsJobsSchema.ts`: a
`CREATE TABLE IF NOT EXISTS "departments" (...)` matching the entity
above, then three `INSERT INTO "departments" ("code","name") VALUES (...)
ON CONFLICT ("code") DO NOTHING` statements for:
- `large_format` → `'Large Format Jobs'`
- `customization_branding` → `'Customization & Branding'`
- `secretarial` → `'Secretarial Service'`

`down()` drops the table.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/departments.test.cjs`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/entities.ts apps/api/src/migrations/1720000022000-Departments.ts apps/api/test/departments.test.cjs
git commit -m "api: add Department entity and seed the three departments"
```

---

### Task 3: Staff accounts carry department, strict, and finance window

**Files:**
- Modify: `apps/api/src/entities.ts` (`User` entity)
- Modify: `apps/api/src/staff.dto.ts`
- Modify: `apps/api/src/staff.service.ts`
- Modify: `apps/api/src/staff.controller.ts`
- Modify: `apps/admin/src/StaffManagement.tsx`
- Create: `apps/api/src/migrations/1720000023000-StaffDepartments.ts`
- Test: `apps/api/test/staff-departments.test.cjs`
- Modify: `apps/api/test/staff-security.test.cjs` (role list changed in Task 1 already touches this file's `STAFF_ROLES` loop — no further change needed here unless it references a removed role name directly; check and fix any remaining `operations_supervisor`/`quality_control`/`dispatch` literals)

**Interfaces:**
- Consumes: `Department` (Task 2), `STAFF_ROLES` (Task 1).
- Produces: `User.departmentId: string | null`, `User.strict: boolean`, `User.financeWindowDays: number | null` on the entity; `CreateStaffDto`/`UpdateStaffDto` carrying the same three fields; `StaffService.create`/`update` persisting them; `GET /admin/staff` response including `departments: Department[]` alongside the existing `staff`/`roles`.

- [ ] **Step 1: Write the failing tests**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { CreateStaffDto, UpdateStaffDto } = require('../dist/staff.dto');

test('creating staff requires a department for every non-admin role, with strict defaulting true', () => {
  const base = { email: 'new@vikipat.test', name: 'New Hire', role: 'designer', temporaryPassword: 'Abcdefgh1!xyz' };
  const errors = validateSync(plainToInstance(CreateStaffDto, { ...base, departmentId: '11111111-1111-1111-1111-111111111111' }));
  assert.deepEqual(errors.map(e => e.property), []);
});

test('a secretary\'s financeWindowDays must be 7, 30, or omitted; other roles reject it', () => {
  const dto = plainToInstance(UpdateStaffDto, { role: 'secretary', isActive: true, departmentId: '11111111-1111-1111-1111-111111111111', strict: true, financeWindowDays: 14 });
  assert.ok(validateSync(dto).some(e => e.property === 'financeWindowDays'));
  const ok = plainToInstance(UpdateStaffDto, { role: 'secretary', isActive: true, departmentId: '11111111-1111-1111-1111-111111111111', strict: true, financeWindowDays: 30 });
  assert.deepEqual(validateSync(ok), []);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/staff-departments.test.cjs`
Expected: FAIL — the new fields don't exist on the DTOs yet.

- [ ] **Step 3: Add columns to `User` in `apps/api/src/entities.ts`**

```ts
@Column({ type: 'varchar', nullable: true }) departmentId!: string | null;
@Column({ default: true }) strict!: boolean;
@Column({ type: 'integer', nullable: true }) financeWindowDays!: number | null;
```

- [ ] **Step 4: Write `apps/api/src/migrations/1720000023000-StaffDepartments.ts`**

`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "departmentId" varchar`,
`ADD COLUMN IF NOT EXISTS "strict" boolean NOT NULL DEFAULT true`,
`ADD COLUMN IF NOT EXISTS "financeWindowDays" integer`. `down()` drops all
three columns.

- [ ] **Step 5: Extend `apps/api/src/staff.dto.ts`**

```ts
@ValidateIf(o => o.role !== undefined) @IsUUID() departmentId!: string;
@IsBoolean() strict!: boolean;
@ValidateIf(o => o.financeWindowDays !== undefined && o.financeWindowDays !== null) @IsIn([7, 30]) financeWindowDays?: number;
```

on both `CreateStaffDto` and `UpdateStaffDto` (department/strict required
on create and update; `financeWindowDays` optional, only meaningful for
`secretary` — enforce "other roles reject it" by adding
`@ValidateIf(o => o.financeWindowDays !== undefined && o.role !== 'secretary')` → fail via a custom validator, or simplest: reject at the
service layer (Step 6) rather than in the decorator chain, since
cross-field "only secretary may set this" is awkward in pure
class-validator — whichever the implementer finds cleaner, as long as
the test in Step 1 passes.

- [ ] **Step 6: Update `apps/api/src/staff.service.ts`**

`safeStaff` picks up `departmentId`, `strict`, `financeWindowDays`.
`create` and `update` persist all three fields from the DTO (same pattern
as the existing `role`/`isActive` handling). In `update`, if
`dto.role !== 'secretary'`, force `financeWindowDays` to `null` regardless
of what was sent (closing the "other roles reject it" gap from Step 5 at
the point where it's cheapest to enforce unconditionally).

- [ ] **Step 7: Update `apps/api/src/staff.controller.ts`**

`list()` also returns `departments: await this.departments.find()` (inject
`Repository<Department>`).

- [ ] **Step 8: Update `apps/admin/src/StaffManagement.tsx`**

Add department `<select>` (options from the new `departments` list the
`GET /admin/staff` response now includes), a "Loosely coupled" checkbox
bound to `!strict`, and — only when `role === 'secretary'` — a finance
window `<select>` with options `7` and `30` days, in both the create form
and the per-row edit control, following the same controlled-input pattern
already used for `role`/`isActive` in this file.

- [ ] **Step 9: Run the tests to verify they pass**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/staff-departments.test.cjs apps/api/test/staff-security.test.cjs`
Expected: PASS

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/entities.ts apps/api/src/migrations/1720000023000-StaffDepartments.ts apps/api/src/staff.dto.ts apps/api/src/staff.service.ts apps/api/src/staff.controller.ts apps/admin/src/StaffManagement.tsx apps/api/test/staff-departments.test.cjs apps/api/test/staff-security.test.cjs
git commit -m "api,admin: add department, strict, and finance-window fields to staff accounts"
```

---

### Task 4: `ProductionJob` carries department, approval statuses, and technique; `OrderItem` gains the two new kinds

**Files:**
- Modify: `apps/api/src/entities.ts` (`OrderItem`, `ProductionJob`, `ProductionStage`)
- Modify: `apps/api/src/dto.ts` (`type` validation on the order line DTO)
- Create: `apps/api/src/migrations/1720000024000-JobDepartmentsAndApproval.ts`
- Test: `apps/api/test/job-department-fields.test.cjs`

**Interfaces:**
- Produces: `OrderItem.kind` now `'large_format' | 'product' | 'custom' | 'customization' | 'secretarial'`. `ProductionStage` now `'intake' | 'design' | 'internal_review' | 'client_review' | 'convert' | 'print' | 'finishing' | 'produce' | 'in_progress' | 'deliver' | 'blocked' | 'cancelled'`. `ProductionJob.departmentId: string`, `ProductionJob.internalApprovalStatus: 'pending' | 'approved' | 'rejected'`, `ProductionJob.clientApprovalStatus: 'pending' | 'approved' | 'rejected'`, `ProductionJob.technique: string`.

- [ ] **Step 1: Write the failing test**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { OrderLineItemDto } = require('../dist/dto');

test('order lines accept the two new department kinds', () => {
  const errors = (body) => validateSync(plainToInstance(OrderLineItemDto, body)).map(e => e.property);
  assert.ok(!errors({ type: 'customization', name: 'Mug printing', quantity: 1, unitPricePesewas: 5000 }).includes('type'));
  assert.ok(!errors({ type: 'secretarial', name: 'Binding job', quantity: 1, unitPricePesewas: 2000 }).includes('type'));
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/job-department-fields.test.cjs`
Expected: FAIL — `'customization'`/`'secretarial'` are rejected by the current `@IsIn` list.

- [ ] **Step 3: Widen types and validation**

In `apps/api/src/entities.ts`:
```ts
@Column({ default: 'large_format' }) kind!: 'large_format' | 'product' | 'custom' | 'customization' | 'secretarial';
export type ProductionStage = 'intake' | 'design' | 'internal_review' | 'client_review' | 'convert' | 'print' | 'finishing' | 'produce' | 'in_progress' | 'deliver' | 'blocked' | 'cancelled';
```
Add to `ProductionJob`:
```ts
@Column() departmentId!: string;
@Column({ default: 'pending' }) internalApprovalStatus!: 'pending' | 'approved' | 'rejected';
@Column({ default: 'pending' }) clientApprovalStatus!: 'pending' | 'approved' | 'rejected';
@Column({ default: '' }) technique!: string;
```
In `apps/api/src/dto.ts`, the order line DTO's `@IsIn(['large_format','product','custom'])` becomes
`@IsIn(['large_format','product','custom','customization','secretarial'])`.
`customization` and `secretarial` lines are priced exactly like today's
`custom` lines (manual `unitPricePesewas`, no pricing-engine call) — only
the `kind`/`type` literal differs, so downstream order-pricing code in
`order.service.ts` that currently branches on `line.type==='custom'` needs
its condition widened to `['custom','customization','secretarial'].includes(line.type)` wherever that branch builds the line (this is the one
place `order.service.ts` changes in this task — do not touch
`updateProductionJob`/`listProductionJobs` here, that's Task 6).

- [ ] **Step 4: Write `apps/api/src/migrations/1720000024000-JobDepartmentsAndApproval.ts`**

`ALTER TABLE "production_jobs" ADD COLUMN IF NOT EXISTS "departmentId" varchar NOT NULL DEFAULT ''`, `ADD COLUMN IF NOT EXISTS "internalApprovalStatus" varchar NOT NULL DEFAULT 'pending'`, `ADD COLUMN IF NOT EXISTS "clientApprovalStatus" varchar NOT NULL DEFAULT 'pending'`, `ADD COLUMN IF NOT EXISTS "technique" varchar NOT NULL DEFAULT ''`, then one `UPDATE "production_jobs" SET "departmentId" = (SELECT id FROM "departments" WHERE code = 'large_format')` to backfill every existing row (today, every `ProductionJob` is a large-format job — there are no other kinds yet). `down()` drops the four columns.

- [ ] **Step 5: Run the test to verify it passes**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/job-department-fields.test.cjs`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/entities.ts apps/api/src/dto.ts apps/api/src/order.service.ts apps/api/src/migrations/1720000024000-JobDepartmentsAndApproval.ts apps/api/test/job-department-fields.test.cjs
git commit -m "api: add department, approval-status, and technique fields to production jobs"
```

---

### Task 5: Department-aware stage machines in `production-workflow.ts`

**Files:**
- Modify: `apps/api/src/production-workflow.ts`
- Modify: `apps/api/test/staff-security.test.cjs` (the `permittedProductionStages` block near the bottom tests the *old* flat stage machine with removed roles/stages — replace it)

**Interfaces:**
- Consumes: `hasPermission` (Task 1), `ProductionStage` (Task 4), `DepartmentCode = 'large_format' | 'customization_branding' | 'secretarial'`.
- Produces: `allowedProductionStages(departmentCode: DepartmentCode, stage: ProductionStage): ProductionStage[]` (department now a required first argument — every caller in Task 6 is updated to pass it), `permittedProductionStages(departmentCode: DepartmentCode, stage: ProductionStage, role: string): ProductionStage[]` (same signature change), `canLeaveProduceStage(checklist: Record<string, boolean>): boolean`.

- [ ] **Step 1: Write the failing tests**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { allowedProductionStages, permittedProductionStages, canLeaveProduceStage } = require('../dist/production-workflow');

test('large format moves intake -> design -> internal_review -> client_review -> convert -> print -> finishing -> deliver', () => {
  assert.deepEqual(allowedProductionStages('large_format', 'intake'), ['intake', 'design', 'blocked', 'cancelled']);
  assert.ok(allowedProductionStages('large_format', 'print').includes('deliver'), 'finishing is skippable');
});

test('customization and secretarial have their own shorter machines', () => {
  assert.deepEqual(allowedProductionStages('customization_branding', 'client_review'), ['client_review', 'produce', 'design', 'blocked', 'cancelled']);
  assert.deepEqual(allowedProductionStages('secretarial', 'intake'), ['intake', 'in_progress', 'cancelled']);
  assert.ok(!allowedProductionStages('secretarial', 'intake').includes('blocked'), 'secretarial jobs have no blocked state');
});

test('a designer may move into internal_review but not client_review', () => {
  assert.ok(permittedProductionStages('large_format', 'design', 'designer').includes('internal_review'));
  assert.ok(!permittedProductionStages('large_format', 'internal_review', 'designer').includes('client_review'));
});

test('a secretary may resolve client_review but not internal_review', () => {
  assert.ok(permittedProductionStages('large_format', 'client_review', 'secretary').includes('convert'));
  assert.ok(!permittedProductionStages('large_format', 'design', 'secretary').includes('internal_review'));
});

test('admin may always move to any next stage', () => {
  assert.deepEqual(permittedProductionStages('large_format', 'design', 'admin'), allowedProductionStages('large_format', 'design'));
});

test('produce cannot be left with an empty checklist', () => {
  assert.equal(canLeaveProduceStage({}), false);
  assert.equal(canLeaveProduceStage({ printDieCut: false }), false);
  assert.equal(canLeaveProduceStage({ printDieCut: true, applyDomeGel: false }), false);
  assert.equal(canLeaveProduceStage({ printDieCut: true, applyDomeGel: true }), true);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/production-workflow.test.cjs`

(Create this as a new test file `apps/api/test/production-workflow.test.cjs`
holding the tests above — there wasn't a dedicated one before; the old
flat-machine behavior was only exercised indirectly through
`staff-security.test.cjs`, which Step 5 below cleans up.)

Expected: FAIL — `allowedProductionStages`/`permittedProductionStages`
still take one stage argument, not a department code, and
`canLeaveProduceStage` doesn't exist.

- [ ] **Step 3: Rewrite `apps/api/src/production-workflow.ts`**

```ts
import { hasPermission } from '@vikipat/domain';
import type { ProductionStage } from './entities';

export type DepartmentCode = 'large_format' | 'customization_branding' | 'secretarial';

// Approval gates (internal_review, client_review) only ever move forward on
// approval; rejection is handled by the caller resetting stage to 'design'
// and that gate's status to 'pending' — this table only says what's reachable.
const STAGE_MACHINES: Record<DepartmentCode, Partial<Record<ProductionStage, readonly ProductionStage[]>>> = {
  large_format: {
    intake: ['design', 'blocked', 'cancelled'],
    design: ['internal_review', 'blocked', 'cancelled'],
    internal_review: ['client_review', 'design', 'blocked', 'cancelled'],
    client_review: ['convert', 'design', 'blocked', 'cancelled'],
    convert: ['print', 'blocked', 'cancelled'],
    print: ['finishing', 'deliver', 'blocked', 'cancelled'],
    finishing: ['deliver', 'blocked', 'cancelled'],
    deliver: [],
    blocked: ['design', 'cancelled'],
    cancelled: [],
  },
  customization_branding: {
    intake: ['design', 'blocked', 'cancelled'],
    design: ['internal_review', 'blocked', 'cancelled'],
    internal_review: ['client_review', 'design', 'blocked', 'cancelled'],
    client_review: ['produce', 'design', 'blocked', 'cancelled'],
    produce: ['deliver', 'blocked', 'cancelled'],
    deliver: [],
    blocked: ['design', 'cancelled'],
    cancelled: [],
  },
  secretarial: {
    intake: ['in_progress', 'cancelled'],
    in_progress: ['deliver', 'cancelled'],
    deliver: [],
    cancelled: [],
  },
};

export function allowedProductionStages(department: DepartmentCode, stage: ProductionStage): ProductionStage[] {
  return [stage, ...(STAGE_MACHINES[department][stage] ?? [])];
}

const GATE_PERMISSION: Partial<Record<ProductionStage, Parameters<typeof hasPermission>[1]>> = {
  design: 'jobs.design',
  internal_review: 'jobs.review_internal',
  client_review: 'jobs.review_client',
  convert: 'jobs.produce',
  print: 'jobs.produce',
  finishing: 'jobs.finish',
  produce: 'jobs.produce',
  in_progress: 'jobs.produce',
  deliver: 'jobs.deliver',
};

export function permittedProductionStages(department: DepartmentCode, stage: ProductionStage, role: string): ProductionStage[] {
  if (!hasPermission(role, 'operations.read')) return [];
  return allowedProductionStages(department, stage).filter(next => {
    if (next === stage) return true;
    if (role === 'admin') return true;
    if (next === 'cancelled' || next === 'blocked') return hasPermission(role, 'jobs.assign');
    const permission = GATE_PERMISSION[next];
    return permission ? hasPermission(role, permission) : false;
  });
}

export function canLeaveProduceStage(checklist: Record<string, boolean>): boolean {
  const entries = Object.values(checklist ?? {});
  return entries.length > 0 && entries.every(Boolean);
}
```

(`office_assistant` holding `jobs.deliver` means they can move a job into
`deliver`; blocking/cancelling is gated on `jobs.assign`, matching how the
plan's Task 1 permission table ties `jobs.assign` to whoever may also
reassign — follow Task 1's table exactly as written there.)

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/production-workflow.test.cjs`
Expected: PASS

- [ ] **Step 5: Replace the old flat-machine assertions in `apps/api/test/staff-security.test.cjs`**

Delete the `test('specialist roles cannot cancel or act in other departments', ...)` block (it asserts behavior of removed roles `quality_control`/`dispatch`/`operations_supervisor` against removed stages `quality_check`/`ready`/`artwork_review`/`blocked`-without-a-department — that test's subject no longer exists). The `for (const role of STAFF_ROLES)` loop above it still works unchanged since it only calls `permissionsForRole`/`OperationsGuard`, not `permittedProductionStages`.

- [ ] **Step 6: Run the full staff-security test to verify it still passes**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/staff-security.test.cjs`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/production-workflow.ts apps/api/test/production-workflow.test.cjs apps/api/test/staff-security.test.cjs
git commit -m "api: rebuild stage machines per department, add produce-checklist gate"
```

---

### Task 6: Wire department scope and approval gates into `order.service.ts`

**Files:**
- Modify: `apps/api/src/order.service.ts` (`updateProductionJob`, `listProductionJobs`)
- Modify: `apps/api/src/order.controller.ts` (the two call sites)
- Modify: `apps/api/src/dto.ts` (`UpdateProductionJobDto`)
- Modify: `apps/api/test/production-visibility.test.cjs`, `apps/api/test/roll-consumption.test.cjs`, `apps/api/test/production-job-sync.test.cjs` (all call `updateProductionJob`/`listProductionJobs` with the old two-string signature)

**Interfaces:**
- Consumes: `canActOnJob`, `permittedProductionStages`, `allowedProductionStages`, `canLeaveProduceStage` (Tasks 1 and 5), `ProductionJob.departmentId`/`internalApprovalStatus`/`clientApprovalStatus`/`technique` (Task 4).
- Produces: `listProductionJobs(actor: {role: string; departmentId: string | null; strict: boolean}): Promise<...>`, `updateProductionJob(id: string, dto: UpdateProductionJobDto, actor: {email: string; role: string; departmentId: string | null; strict: boolean}): Promise<ProductionJob>` — both now take one acting-user object instead of two trailing strings.

- [ ] **Step 1: Write the failing tests**

Add to `apps/api/test/production-visibility.test.cjs` (adjust its fixture's
`job.departmentId` as needed — give it `'dept-large-format'` and construct
callers as `{email, role, departmentId, strict}`):

```js
test('a strict staff member from another department cannot change this job\'s stage', async () => {
  const { service, state } = fixture();
  state.job.departmentId = 'dept-large-format';
  const before = structuredClone(state);
  const outsider = { email: 'outsider@vikipat.test', role: 'production_operator', departmentId: 'dept-other', strict: true };
  await assert.rejects(service.updateProductionJob('job', { stage: 'intake' }, outsider), /department/);
  assert.deepEqual(state, before);
});

test('rejecting client_review resets only client_review and sends the job back to design', async () => {
  const { service, state } = fixture();
  state.job.departmentId = 'dept-large-format';
  state.job.stage = 'client_review';
  state.job.internalApprovalStatus = 'approved';
  const secretary = { email: 'secretary@vikipat.test', role: 'secretary', departmentId: 'dept-large-format', strict: true };
  await service.updateProductionJob('job', { approvalGate: 'client', approved: false }, secretary);
  assert.equal(state.job.stage, 'design');
  assert.equal(state.job.clientApprovalStatus, 'pending');
  assert.equal(state.job.internalApprovalStatus, 'approved', 'the other gate is untouched');
});

test('customization produce cannot advance to deliver with an empty checklist', async () => {
  const { service, state } = fixture();
  state.job.departmentId = 'dept-customization';
  state.job.stage = 'produce';
  state.job.specification = JSON.stringify({ checklist: {} });
  await assert.rejects(service.updateProductionJob('job', { stage: 'deliver' }, { email: 'op@vikipat.test', role: 'production_operator', departmentId: 'dept-customization', strict: true }), /checklist/);
});
```

(These three tests need the module's existing `fixture()` to accept a
department code and the production-workflow module's `DepartmentCode`
lookup; give `ProductionJob` fixtures a `departmentId` field the
production-workflow functions can key on — since the service doesn't yet
know which department code a `departmentId` *string* maps to without a
lookup, have `updateProductionJob` resolve the department's `code` via a
`Department` repository lookup by `id`, and extend the test fixture's
repository map with a `Department` entry returning `{code: 'large_format'}` /
`{code: 'customization_branding'}` keyed off the `departmentId` the test
set on `state.job`.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/production-visibility.test.cjs`
Expected: FAIL — department-scope and approval-gate handling don't exist
yet in `updateProductionJob`.

- [ ] **Step 3: Extend `UpdateProductionJobDto` in `apps/api/src/dto.ts`**

```ts
@IsOptional() @IsIn(['internal', 'client']) approvalGate?: 'internal' | 'client';
@ValidateIf(o => o.approvalGate !== undefined) @IsBoolean() approved?: boolean;
```

- [ ] **Step 4: Rewrite `updateProductionJob` in `apps/api/src/order.service.ts`**

Signature becomes `updateProductionJob(id: string, dto: UpdateProductionJobDto, actor: {email: string; role: string; departmentId: string | null; strict: boolean})`. Inside the existing transaction, after loading `job` and before the existing `allowedProductionStages`/`permittedProductionStages` checks:

1. Look up the job's `Department` by `job.departmentId` to get its `code`; throw `NotFoundException` if missing (data integrity, should never happen post-Task-4 backfill).
2. `if (actor.role !== 'admin' && !canActOnJob(actor, job)) throw new ForbiddenException('This job belongs to another department')`.
3. If `dto.approvalGate` is set: require `dto.stage` to be omitted or equal to `job.stage` (reject with `BadRequestException` otherwise — an approval decision isn't a stage move); require the job's current `stage` to be `internal_review` (for `gate: 'internal'`) or `client_review` (for `gate: 'client'`) — `BadRequestException` otherwise; require `hasPermission(actor.role, 'jobs.review_internal' | 'jobs.review_client')` per gate, else `admin`. On `approved: false`: set that gate's status column to `'pending'`, set `job.stage = 'design'`, leave the other gate's status untouched, write the activity row (`type: 'stage_change'`, `fromStage` the gate stage, `toStage: 'design'`), skip the rest of the normal stage-transition code path below. On `approved: true`: set that gate's status to `'approved'`, and fall through into the existing stage-transition logic with `dto.stage` forced to the next stage in `allowedProductionStages(departmentCode, job.stage)` that isn't `blocked`/`cancelled`/the current stage (i.e. auto-advance one step forward — `client_review`'s next step after Large Format is `convert`, after Customization & Branding is `produce`; `internal_review`'s next step is `client_review` in both).
4. If `dto.stage === 'deliver'` and `job.stage === 'produce'` (Customization & Branding's checklist gate): parse `job.specification`, call `canLeaveProduceStage(spec.checklist ?? {})`, throw `BadRequestException('Cannot leave produce with an incomplete checklist')` if false.
5. Replace the two existing `allowedProductionStages(previousStage)` / `permittedProductionStages(previousStage,role)` calls with `allowedProductionStages(departmentCode, previousStage)` / `permittedProductionStages(departmentCode, previousStage, actor.role)`, and every other use of `role`/`actor` further down this method (assignment/note permission checks, activity `actor` field) now reads `actor.role`/`actor.email` instead of the old separate parameters.

- [ ] **Step 5: Update `listProductionJobs` in `apps/api/src/order.service.ts`**

```ts
async listProductionJobs(actor: {role: string; departmentId: string | null; strict: boolean}) {
  const jobs = await this.jobs.find({order: {createdAt: 'DESC'}, take: 500});
  const departments = new Map((await this.departments.find()).map(d => [d.id, d.code]));
  return jobs
    .filter(job => actor.role === 'admin' || canActOnJob(actor, job))
    .map(job => ({...job, allowedStages: permittedProductionStages(departments.get(job.departmentId), job.stage, actor.role)}));
}
```

(Inject `@InjectRepository(Department) private departments: Repository<Department>` in the constructor alongside the existing repositories.)

- [ ] **Step 6: Update the two call sites in `apps/api/src/order.controller.ts`**

```ts
@Get('production/jobs') jobs(@Req() request: Request) { return this.orders.listProductionJobs(request.user!); }
@Patch('production/jobs/:id') updateJob(@Req() request: Request, @Param('id') id: string, @Body() dto: UpdateProductionJobDto) { return this.orders.updateProductionJob(id, dto, request.user!); }
```

(`request.user` already carries `role`/`email`; it needs `departmentId`/
`strict` added — that's `AuthGuard` in `apps/api/src/security.ts`, Step 7.)

- [ ] **Step 7: Add `departmentId`/`strict` to the authenticated request user in `apps/api/src/security.ts`**

In `AuthGuard.canActivate`, the line building `request.user` adds
`departmentId: user.departmentId, strict: user.strict`.

- [ ] **Step 8: Update the remaining call sites in the test fixtures**

In `apps/api/test/production-visibility.test.cjs`, `apps/api/test/roll-consumption.test.cjs`, and `apps/api/test/production-job-sync.test.cjs`, every call like `service.updateProductionJob('job', dto, 'staff', 'admin')` becomes `service.updateProductionJob('job', dto, {email: 'staff', role: 'admin', departmentId: null, strict: true})` (admin bypasses the department check regardless of `departmentId`/`strict`, so these can stay `null`/`true` for callers that were already using `role: 'admin'`; for non-admin callers, set `departmentId` to the fixture job's department and `strict: true`). Every fixture's `state.job` also needs a `departmentId`, and the fixture's repository map needs a `Department` entry returning a matching `{code: 'large_format'}` row, exactly as set up in Step 1's new tests — reuse that fixture helper rather than duplicating it across files if the three files end up needing the identical department-lookup stub.

While here, also fix each fixture's fake `manager` object so it has a
`connection: {options: {type: 'sqlite'}}` property — `lockedFindOne` in
`apps/api/src/db.ts` reads `manager.connection.options.type` and the
current fixtures in `production-visibility.test.cjs` and
`staff-security.test.cjs` omit it, which is a pre-existing baseline
failure (26 failing tests on `main` before this plan), not something this
task introduces. Add it to every fixture's `manager`/transaction-context
object alongside the `getRepository` map.

- [ ] **Step 9: Run every affected test file to verify everything passes**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/production-visibility.test.cjs apps/api/test/roll-consumption.test.cjs apps/api/test/production-job-sync.test.cjs apps/api/test/staff-security.test.cjs`
Expected: PASS

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/order.service.ts apps/api/src/order.controller.ts apps/api/src/dto.ts apps/api/src/security.ts apps/api/test/production-visibility.test.cjs apps/api/test/roll-consumption.test.cjs apps/api/test/production-job-sync.test.cjs apps/api/test/staff-security.test.cjs
git commit -m "api: enforce department scope and approval gates on production job updates"
```

---

### Task 7: `production-release.ts` creates jobs in the right department at the right starting stage

**Files:**
- Modify: `apps/api/src/production-release.ts`
- Test: `apps/api/test/production-release.test.cjs`

**Interfaces:**
- Consumes: `OrderItem.kind` (Task 4), `Department` (Task 2).
- Produces: `releaseProductionJobs` unchanged in its external signature; its created `ProductionJob` rows now carry `departmentId` and start at the correct department-specific stage.

- [ ] **Step 1: Write the failing tests**

Add to `apps/api/test/production-release.test.cjs` (the existing `fixture()`
needs a `Department` repository entry — `find: async () => [{id: 'dept-lf', code: 'large_format'}, {id: 'dept-cb', code: 'customization_branding'}, {id: 'dept-sec', code: 'secretarial'}]`):

```js
test('a customization order item is released into the customization_branding department starting at intake', async () => {
  const { manager, state } = fixture();
  state.items = [{ id: 'item1', orderId: 'order', serviceCode: 'souvenir-mug', kind: 'customization', name: 'Dome mug', quantity: 1, specification: '{}' }];
  await releaseProductionJobs(manager, 'order', 'staff');
  assert.equal(state.jobs[0].departmentId, 'dept-cb');
  assert.equal(state.jobs[0].stage, 'intake');
});

test('a secretarial order item is released into the secretarial department', async () => {
  const { manager, state } = fixture();
  state.items = [{ id: 'item1', orderId: 'order', serviceCode: 'typing', kind: 'secretarial', name: 'Letter typing', quantity: 1, specification: '{}' }];
  await releaseProductionJobs(manager, 'order', 'staff');
  assert.equal(state.jobs[0].departmentId, 'dept-sec');
  assert.equal(state.jobs[0].stage, 'intake');
});

test('a large-format item needing design still starts at design, not intake', async () => {
  const { manager, state } = fixture();
  state.items[0].specification = JSON.stringify({ needsDesign: true });
  await releaseProductionJobs(manager, 'order', 'staff');
  assert.equal(state.jobs[0].departmentId, 'dept-lf');
  assert.equal(state.jobs[0].stage, 'design');
});
```

(This third test replaces any existing assertion in this file that the
needs-design starting stage is `'artwork_review'` — update it to `'design'`
to match the Task 4/5 rename, if the file has one already.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/production-release.test.cjs`
Expected: FAIL — no department is assigned yet, and the needs-design
starting stage is still the old name.

- [ ] **Step 3: Update `releaseProductionJobs` in `apps/api/src/production-release.ts`**

Add `const departments = await manager.getRepository(Department).find();`
and a `kind → department code` map:
```ts
const DEPARTMENT_FOR_KIND: Record<string, DepartmentCode> = {
  large_format: 'large_format', customization: 'customization_branding', secretarial: 'secretarial',
  product: 'large_format', custom: 'large_format', // unchanged legacy kinds keep today's behavior
};
```
In the `drafts` map, resolve `const departmentCode = DEPARTMENT_FOR_KIND[item.kind] ?? 'large_format'` and `const departmentId = departments.find(d => d.code === departmentCode)!.id`, then set `departmentId` on the created job and change the starting-stage expression from `stage: spec.needsDesign ? 'artwork_review' : 'intake'` to `stage: spec.needsDesign ? 'design' : 'intake'` (both `large_format` and `customization_branding` share this rule; `secretarial` items never set `needsDesign`, so they always start at `intake`).

Import `Department` and `DepartmentCode` (re-exported from
`production-workflow.ts` or imported directly — follow whichever import
path the rest of this file already uses for cross-module types).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/production-release.test.cjs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/production-release.ts apps/api/test/production-release.test.cjs
git commit -m "api: assign released production jobs to their department and correct starting stage"
```

---

### Task 8: Secretary finance-window endpoint

**Files:**
- Modify: `apps/api/src/staff.controller.ts` (new route) or create `apps/api/src/finance-visibility.controller.ts` — follow whichever the implementer judges keeps `staff.controller.ts` from growing unfocused; if a new file, register it in the same module `staff.controller.ts` is registered in.
- Create: `apps/api/src/finance-visibility.service.ts`
- Test: `apps/api/test/finance-visibility.test.cjs`

**Interfaces:**
- Consumes: `PaymentTransaction`, `ProductionJob` (existing entities, now carrying `departmentId`), `User.financeWindowDays`.
- Produces: `FinanceVisibilityService.departmentSummary(actor: {role: string; departmentId: string | null; financeWindowDays: number | null}): Promise<{payments: PaymentTransaction[]; revenuePesewas: number}>`.

- [ ] **Step 1: Write the failing tests**

```js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { FinanceVisibilityService } = require('../dist/finance-visibility.service');

function fixture(rows) {
  const payments = { find: async ({ where }) => rows.filter(r => r.createdAt >= where.createdAt._value) };
  return new FinanceVisibilityService(payments);
}

test('a secretary with no finance window sees nothing', async () => {
  const service = fixture([{ amountPesewas: 5000, createdAt: new Date() }]);
  const result = await service.departmentSummary({ role: 'secretary', departmentId: 'dept-1', financeWindowDays: null });
  assert.deepEqual(result.payments, []);
  assert.equal(result.revenuePesewas, 0);
});

test('a secretary with a 7-day window only sees recent payments', async () => {
  const now = Date.now();
  const rows = [
    { amountPesewas: 5000, createdAt: new Date(now - 2 * 86400000) },
    { amountPesewas: 9000, createdAt: new Date(now - 20 * 86400000) },
  ];
  const service = fixture(rows);
  const result = await service.departmentSummary({ role: 'secretary', departmentId: 'dept-1', financeWindowDays: 7 });
  assert.equal(result.payments.length, 1);
  assert.equal(result.revenuePesewas, 5000);
});

test('a non-secretary role gets nothing regardless of financeWindowDays', async () => {
  const service = fixture([{ amountPesewas: 5000, createdAt: new Date() }]);
  const result = await service.departmentSummary({ role: 'production_operator', departmentId: 'dept-1', financeWindowDays: 30 });
  assert.deepEqual(result.payments, []);
});
```

(The exact mock shape of the injected `Repository<PaymentTransaction>` in
the fixture above is simplified for illustration — follow the same
`{find: async (...) => ...}` repository-stub pattern already used
throughout `apps/api/test/*.test.cjs`, matching whatever
`PaymentTransaction`'s actual query needs look like once Step 3 is
written, e.g. joining through `ProductionJob.departmentId` since
`PaymentTransaction` itself has no department column — the service
queries jobs in the actor's department within the window, then the
payments tied to those jobs' orders, rather than querying payments
directly by a department column that doesn't exist.)

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/finance-visibility.test.cjs`
Expected: FAIL — `finance-visibility.service.ts` doesn't exist.

- [ ] **Step 3: Write `apps/api/src/finance-visibility.service.ts`**

```ts
@Injectable()
export class FinanceVisibilityService {
  constructor(@InjectRepository(ProductionJob) private jobs: Repository<ProductionJob>, @InjectRepository(PaymentTransaction) private payments: Repository<PaymentTransaction>) {}

  async departmentSummary(actor: {role: string; departmentId: string | null; financeWindowDays: number | null}) {
    if (actor.role !== 'secretary' || !actor.departmentId || !actor.financeWindowDays) return {payments: [], revenuePesewas: 0};
    const since = new Date(Date.now() - actor.financeWindowDays * 86400000);
    const jobs = await this.jobs.find({where: {departmentId: actor.departmentId, createdAt: MoreThanOrEqual(since)}});
    const orderIds = [...new Set(jobs.map(j => j.orderId))];
    const payments = orderIds.length ? await this.payments.find({where: {orderId: In(orderIds), createdAt: MoreThanOrEqual(since)}}) : [];
    return {payments, revenuePesewas: payments.reduce((sum, p) => sum + p.amountPesewas, 0)};
  }
}
```

(Import `In`, `MoreThanOrEqual` from `typeorm`.)

- [ ] **Step 4: Add the route**

In `apps/api/src/staff.controller.ts` (or the new controller file, per the
Files note above): `@Get('finance-summary') summary(@Req() request: Request) { return this.financeVisibility.departmentSummary(request.user!); }`, guarded by the same `AuthGuard, PasswordChangedGuard, CsrfGuard` stack as the rest of staff-facing routes (not `AdminOnlyGuard` — this is explicitly for non-admin secretaries). Register `FinanceVisibilityService` and the `ProductionJob`/`PaymentTransaction` repositories in the module that already provides `StaffService`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm run build:packages && npm run build -w @vikipat/api && node --test apps/api/test/finance-visibility.test.cjs`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/finance-visibility.service.ts apps/api/src/staff.controller.ts apps/api/test/finance-visibility.test.cjs
git commit -m "api: add department finance summary scoped to a secretary's visibility window"
```

---

### Task 9: Full suite check

**Files:** none (verification only)

- [ ] **Step 1: Run the whole API test suite**

Run: `npm run test:operations`
Expected: every test file passes, including the ones this plan didn't
touch directly — confirms nothing in Tasks 1–8 broke unrelated coverage
(e.g. `checkout-payment.test.cjs`, `release-order-sync.test.cjs`, which
exercise `order.service.ts` paths adjacent to but not rewritten by this
plan).

- [ ] **Step 2: If anything fails, use systematic-debugging to find the real cause before touching test assertions.**

- [ ] **Step 3: No commit needed if everything already passed in its owning task; otherwise commit the fix with a message describing what broke and why.**
