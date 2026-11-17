# Vikipat: source of truth

Read this before any frontend, backend or deployment work. If anything here disagrees with older notes, docs or memory, this file wins.

## Code

- One branch: `main`. Work happens on `main` and is committed there. Do not leave work on side branches or worktrees.
- `apps/api`: NestJS API, PostgreSQL, TypeORM migrations in `apps/api/src/migrations` (registered in `app.module.ts`, run automatically on start).
- `apps/admin`: React admin app (the only frontend in production).
- `apps/storefront`: not deployed. There is no public storefront.
- `packages/domain` (roles and permissions), `packages/pricing-engine`.

## Production

- Admin: https://admin.vikipatmediasolutions.com
- API: https://api.vikipatmediasolutions.com/api
- Both run on VPS `144.91.86.223` in `/opt/vikipat` (Docker Compose: api, web, postgres, Caddy). SSH: `ssh -i ~/.ssh/contabo_vps deploy@144.91.86.223`.
- Not Render, not Cloudflare Pages, not `169.58.217.73`, not `vikipat.com`. Those are old and must not be used.

## Deploy

1. Commit everything on `main`.
2. If the release adds a migration: `ssh -i ~/.ssh/contabo_vps deploy@144.91.86.223 '/opt/vikipat/deploy/backup.sh'`
3. `./deploy/03-deploy-backend.sh deploy@144.91.86.223`
4. `./deploy/04-deploy-frontend.sh deploy@144.91.86.223`
5. Check `https://api.vikipatmediasolutions.com/api/health` and the admin site.

## Verify before claiming done

- API: `npx tsc --noEmit -p apps/api`, then build `apps/api/dist` and run `node --test apps/api/test/*.test.cjs`.
- Admin: `npx tsc --noEmit -p apps/admin` and `npx vitest run` in `apps/admin`.
- UI changes: run it and look at it in a browser.

## Design

The approved admin design is the Artifact canvas https://claude.ai/artifact/XHUR4X3JHcK8YvT63dFoFx. UI changes follow it.
