# Job stages, material tracking and operations filter

## Why

Jobs always start at intake and walk a fixed stage list, whatever the customer actually brought. Assignment is free text. Materials are tracked apart from the pricing studio list, purchases do not become expenses, and material use per job is a freehand log. The owner needs to know, per material and per period, what was used, what was wasted and why, what it cost, and what the jobs it went into earned.

## Goals

- Each job gets its own ordered stage list when released, and starts at the first stage that applies.
- Assignment accepts only an active staff account.
- The Operations screen refreshes itself after changes, and never hides an active job.
- Materials are the pricing studio materials. A restock is a purchase with a required price, and every purchase creates an expense.
- Production cannot be completed without a material record: material, roll, quantity, wastage with a reason.
- A material report for today, week, month, year and all time: used, wasted by reason, cost, jobs involved, sales of those jobs, sales minus material cost.

## Non-goals

- A configurable workflow editor.
- Splitting a job's sales between its materials (sales are shown per job).
- Converting jobs already in production: they are cleared.

## Approach (chosen)

Per-job stage list stored on the job at release (`stagePlan`, ordered JSON array). Transitions are "next stage in the plan" plus the existing back/blocked/cancelled moves, still gated by the current stage permissions. The fixed per-department machines stay only as the source of the template a plan is built from.

Plan rules, large format: design, internal_review, client_review only when needsDesign; convert and print always; finishing only when finishing was chosen; deliver last. Customization and branding: design chain only when needsDesign; produce; deliver. Secretarial: in_progress, deliver.

## Operations filter

Active stages show every job, no date filter, ever. Only Delivered is filtered by date range: default last 7 days, plus today, 30 days, this month, all time, custom. Delivered shows "N shown, M older". Search by order number or customer ignores the date filter. Blocked and cancelled are never hidden by default.

## Materials

- A material item links to its pricing studio material. No separate list.
- Purchase: quantity, total price (required, above zero), date, supplier. Creates an expense row in the same transaction. Restocking adds a roll or count stock.
- Job material record: one or more lines (material, roll, quantity used, wastage quantity, wastage reason from fixed list: misprint, cutting error, machine fault, damaged roll, other; optional note). Required to leave the production stage. Stock and roll remaining go down by used plus wasted.
- Cost of a line is quantity times the roll's purchase price per unit.

## Data

Existing production jobs and their related rows are cleared in production after a backup and a second confirmation from the owner. New columns and tables arrive by migration.

## Left to the builder

Exact column names, report layout, and polling interval for the live refresh (a few seconds).
