# Departments, Roles & Job Pipelines — Design

## Intent

The admin app currently has one flat role list (`operations_supervisor`,
`designer`, `production_operator`, `quality_control`, `dispatch`) and one
job type (large-format production, tracked per order item in
`production_jobs`). The client's actual business runs three departments —
Large Format, Customization & Branding, Secretarial Service — each with its
own process, plus stationery retail. Staff belong to a department but some
fill in for others on their day off. This design adds departments, replaces
the role list with the client's real roles, and gives each department its
own job pipeline with the right approval gates.

## Goals

- A staff member has one primary department and one role; both are set by
  the admin when the account is created or edited.
- The admin can mark a staff member as department-locked ("strict") or not,
  controlling whether they can be assigned work outside their own
  department.
- Secretaries get a per-staff financial-visibility window (7 or 30 days),
  set by the admin, covering their department's job payments and revenue
  totals.
- Large Format and Customization & Branding jobs follow a staged pipeline
  with a design step, an internal review gate, and a separate client
  approval gate, each able to send the job back to design.
- Customization & Branding jobs branch into a technique-specific checklist
  (dome, engraving, sublimation, direct UV, UVDTF, embroidery, DTF) at the
  "do the work" stage, without needing a different stage machine per
  technique.
- Secretarial Service jobs use a short flow (take job → in progress →
  delivered), since most of this work is same-day.
- Stationery sales stay exactly as they work today (plain product line
  items) — out of scope here.

## Non-goals / anti-goals

- No client-facing approval portal. Staff record client approval/rejection
  themselves, by phone/WhatsApp/in person.
- No per-line-item department split within one job — a job (= one order
  item, matching the current `production_jobs` model) belongs to exactly
  one department.
- Not migrating existing staff accounts' historical role data — there is
  no live non-admin staff account yet, so the old role enum is replaced
  outright rather than mapped forward. (Ruling — see below.)

## Constraints

- Builds on the existing schema: `User.role` (string column, no FK),
  `OrderItem.kind`, `ProductionJob` (1:1 with `OrderItem` via unique index
  on `orderItemId`), `ProductionJobActivity` (stage-change audit log),
  `packages/domain/src/permissions.ts` (role → permission list).
- Postgres via TypeORM migrations, matching the existing migration style
  in `apps/api/src/migrations/`.
- No framework/library additions — same NestJS + TypeORM + class-validator
  stack already in use.

## Ruling: replace the role enum, don't version it

The only account that exists today is the admin login created at deploy
time; `operations_supervisor`, `quality_control`, and `dispatch` have never
been assigned to a real staff member. Carrying both the old and new role
sets (or writing a migration to map old → new) would add real complexity
for a problem that doesn't exist yet. **Decision: `STAFF_ROLES` becomes
`['designer', 'office_assistant', 'secretary', 'production_operator']`,
full stop.** If this is wrong — if there's staff data somewhere I haven't
seen — the cost is: re-add the old roles and write a one-time mapping
migration. Low cost, easily reversible.

## Data model

### `Department` (new entity, new table `departments`)

```
id: uuid
code: string, unique         // 'large_format' | 'customization_branding' | 'secretarial'
name: string                 // display name, admin-editable
```

Seeded via migration with the three departments above. `code` is stable
and referenced by business logic; `name` is what the admin can rename.

### `User` — add three columns

```
departmentId: uuid | null     // null only for admin
strict: boolean, default true // true = can only act on own department's jobs
financeWindowDays: integer | null  // only meaningful when role = 'secretary'; 7 or 30
```

`role` stays a string column (unchanged type), values now drawn from the
new `STAFF_ROLES`.

### `packages/domain/src/permissions.ts` — replace role/permission tables

```ts
export const STAFF_ROLES = ['designer', 'office_assistant', 'secretary', 'production_operator'] as const;
export type StaffRole = typeof STAFF_ROLES[number];
export type Role = 'admin' | StaffRole;

export const PERMISSIONS = [
  'operations.read', 'orders.manage', 'payments.record',
  'jobs.design', 'jobs.review_internal', 'jobs.review_client',
  'jobs.produce', 'jobs.finish', 'jobs.deliver', 'jobs.assign',
] as const;
```

`admin` keeps all permissions. Each staff role keeps the permissions tied
to its normal work:
- `designer` → `jobs.design`, `jobs.review_internal`
- `production_operator` → `jobs.produce`, `jobs.finish`, `jobs.deliver`
- `office_assistant` → `orders.manage`, `jobs.deliver`
- `secretary` → `orders.manage`, `payments.record`, `jobs.review_client`

So the designer who made a piece self-reviews it at `internal_review`
(no second designer required), and the secretary who's been talking to
the client records `client_review`'s outcome after that conversation —
matching how the client actually runs these two gates today. Permission
checks stay role-based, exactly as today.
Department-scoping is a **separate** check, not folded into the permission
list (see below) — a `production_operator` either has `jobs.produce` or
doesn't; whether they can use it on *this* job is the strict/department
check.

### Department-scoped assignment check (new, small helper)

```ts
export function canActOnJob(user: {departmentId: string; strict: boolean}, job: {departmentId: string}): boolean {
  return !user.strict || user.departmentId === job.departmentId;
}
```

Called wherever a staff member is assigned to, or changes the stage of, a
job. Admin bypasses this check entirely (same as it bypasses permission
checks today).

### `OrderItem.kind` — extend

```
kind: 'large_format' | 'product' | 'custom' | 'customization' | 'secretarial'
```

`customization` and `secretarial` are the two new order-item kinds that
create a `ProductionJob` in their respective department, the same way
`large_format` already does.

### `ProductionJob` — add columns

```
departmentId: uuid                     // required, set at job creation from the order item kind
clientApprovalStatus: 'pending' | 'approved' | 'rejected', default 'pending'
internalApprovalStatus: 'pending' | 'approved' | 'rejected', default 'pending'
technique: string, default ''          // customization/branding only: 'dome' | 'engraving' | 'sublimation' | 'direct_uv' | 'uvdtf' | 'embroidery' | 'dtf' | ''
```

`stage` (existing column) carries the department-specific stage machine —
see below. `specification` (existing JSON text column) carries anything
stage-specific that doesn't need its own column: which secretarial
services were performed, which finishing options, transfer-handling
('we_press' | 'client_presses'), etc. — consistent with how `specification`
is already used for large-format jobs today.

### Finance visibility (secretary window) — query-level, no new table

When a `secretary` with `financeWindowDays` set requests payment/revenue
figures for their department, the API filters `PaymentTransaction` /
`ProductionJob` rows to `createdAt >= now() - financeWindowDays`. This is a
query constraint in the relevant controller/service, not a stored
permission — it reuses the existing `PaymentTransaction` and
`ProductionJob` tables.

## Stage machines

### Large Format (existing department, new stage set)

```
intake → design → internal_review → client_review → convert → print → finishing → deliver
```

- `internal_review` and `client_review` each resolve to `approved` or
  `rejected` (stored in `internalApprovalStatus` / `clientApprovalStatus`).
  A rejection at either gate moves `stage` back to `design` and resets that
  gate's status to `pending`; the other gate's prior status is left alone
  until it's reached again naturally.
- `finishing` is skippable: if the job's `specification` records no
  finishing option requested, a stage transition from `print` goes
  straight to `deliver`.
- This replaces the current `ProductionStage` union
  (`intake|artwork_review|proofing|production_ready|in_production|quality_check|ready|fulfilled|blocked|cancelled`)
  — those stages don't match the client's actual process steps (there's no
  "quality_check" or "blocked" in what the client described). **Ruling:**
  rename to match the client's stage list above; `blocked`/`cancelled` as
  escape hatches are still needed operationally, so they're kept as
  additional valid `stage` values a job can be force-set to, outside the
  normal forward sequence, cost if wrong: one more migration to add them
  back if the client actually wants a distinct hold state mid-pipeline.

### Customization & Branding (new department)

Two sub-types sharing one stage machine, distinguished by `serviceCode`
(souvenir vs. fabric) the same way large-format distinguishes materials
today:

```
intake → design → internal_review → client_review → produce → deliver
```

- `design` / `internal_review` / `client_review` behave exactly as in
  Large Format.
- `produce` is a single stage; what happens inside it is driven by
  `technique` and a checklist stored in `specification`, not by separate
  stages:
  - `dome`: print → die cut → apply dome gel
  - `engraving`: finishing only
  - `sublimation`: print sublimation paper → heat-press transfer → finishing
  - `direct_uv`: print on product → finishing
  - `uvdtf`: print on sticker → laminate → (transfer to product → finishing) if we handle transfer, else finishing only
  - `embroidery`: digitize design → embroider
  - `dtf`: convert design → print → (press onto fabric → finishing) if we press, else finishing only; also supports "client brings their own printed transfer and material"
  - Each checklist item is a boolean in `specification.checklist`, checked
    off by the production operator; the stage itself only advances from
    `produce` to `deliver` once every checklist item for the chosen
    technique is checked. This keeps "one stage per job" while still
    giving the production operator a real per-technique task list.

### Secretarial Service (new department)

```
intake → in_progress → deliver
```

- No design or approval gates — matches the "simple" decision.
- `specification.services`: array drawn from `['typing', 'printing',
  'editing', 'photocopy', 'scanning']`, multi-select at intake.
- `specification.finishing`: optional, drawn from `['coil', 'comb',
  'thermal', 'lamination']` ('hutment' from the client's notes — binding
  by heat-sealed strip — mapped to `'thermal'`; confirm the exact term
  with the client, this is my best reading of "hutment" and a wrong guess
  here only costs a label rename).

## Review Focus

Five places the spec implies behavior that no stage-machine test above
already pins down:

1. **Both approval gates rejected at once isn't possible, but a gate
   re-rejecting after a redo should still only reset that gate.** A job
   rejected at `client_review`, sent back to `design`, redone, and
   rejected again at `client_review` a second time must not silently
   carry over the first rejection's `internalApprovalStatus` — the task
   implementing the rejection transition tests this explicitly.
2. **A strict staff member assigned to a job, then their department
   changes.** If the admin edits a staff member's `departmentId` while
   they have open job assignments outside the new department, those
   assignments aren't silently invalidated — the job keeps its
   `assignedTo`, but a strict-user department-mismatch becomes visible
   (e.g. flagged in the job list) rather than silently blocking their
   existing work.
3. **A non-strict staff member working outside their home department
   doesn't get home-department permissions in the foreign department.**
   `canActOnJob` only answers "can touch this job"; the role's permission
   list (`jobs.design`, `jobs.produce`, etc.) still gates *what* they can
   do to it. A loose designer helping out in Secretarial Service can't
   suddenly print (`jobs.produce`) — they still only have `jobs.design`.
4. **Secretary with no `financeWindowDays` set.** Must see zero financial
   figures, not "unlimited" — `null`/unset is a closed window, not an open
   one.
5. **Customization & Branding job with an empty or unrecognized
   `technique`.** The `produce` stage's checklist-completion gate must not
   silently let the job advance (empty checklist = vacuously "complete").
   Require at least one checklist item before `produce → deliver` is
   allowed.

## Further rulings (from builder check)

- **Cross-department work discovery.** No new "browse other departments'
  jobs" screen for a non-strict staff member. They're assigned the same
  way everyone is today — the admin (or whoever already assigns jobs)
  picks them from the existing assignment screen, which now also lists
  staff outside the job's department when the job's department has no
  strict match, or when the admin explicitly widens the picker. Cost if
  wrong: add a self-serve "available cross-department jobs" queue later —
  additive, not a rework.
- **Where `OrderItem.kind` comes from.** Chosen the same way `large_format`
  vs. `product` vs. `custom` is chosen today: by which service/category the
  order-entry flow is building the line item from, not inferred from a new
  product-catalog field. `customization` and `secretarial` just add two
  more branches to that existing choice. No change to how order-entry
  decides a line's kind, only to the set of kinds it can produce.
- **`strict` is a plain per-person boolean, not role-scoped.** Any role,
  including `secretary`, can be set non-strict by the admin. Cost if
  wrong: add a role-based constraint later — cheap, since it's just an
  extra validation check on top of a field that already exists.

## What's left to the builder

- Exact DTO/validation shapes for the new fields (follows the existing
  `class-validator` patterns in `staff.dto.ts`).
- Exact admin-app UI for setting department/strict/financeWindowDays when
  creating/editing staff — follows the existing staff management screen's
  patterns.
- Exact wording of stage labels shown in the UI (the stage *codes* above
  are fixed; display strings are cosmetic).
- Whether `canActOnJob` is enforced in a NestJS guard/decorator or inline
  in each service method — follow whatever pattern `hasPermission` already
  uses in the codebase.
