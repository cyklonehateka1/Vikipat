# Vikipat: source of truth

Read this before any frontend, backend or deployment work. If anything here disagrees with older notes, docs or memory, this file wins.

## Code

- One branch: `main`. Work happens on `main` and is committed there. Do not leave work on side branches or worktrees.
- `apps/api`: NestJS API, PostgreSQL, TypeORM migrations in `apps/api/src/migrations` (registered in `app.module.ts`, run automatically on start).
- `apps/admin`: React admin app.
- `apps/storefront`: React customer storefront.
- `packages/domain` (roles and permissions), `packages/pricing-engine`.

## Production

- Storefront: https://vikipatmediasolutions.com (www redirects to it)
- Admin: https://admin.vikipatmediasolutions.com
- API: https://api.vikipatmediasolutions.com/api
- Both run on VPS `144.91.86.223` in `/opt/vikipat` (Docker Compose: api, postgres, and web, which is Caddy serving both the admin and storefront builds). SSH: `ssh -i ~/.ssh/contabo_vps deploy@144.91.86.223`.
- Not Render, not Cloudflare Pages, not `169.58.217.73`, not `vikipat.com`. Those are old and must not be used.

## Deploy

1. Commit everything on `main`.
2. If the release adds a migration: `ssh -i ~/.ssh/contabo_vps deploy@144.91.86.223 '/opt/vikipat/deploy/backup.sh'`
3. `./deploy/03-deploy-backend.sh deploy@144.91.86.223`
4. `./deploy/04-deploy-frontend.sh deploy@144.91.86.223` (rebuilds the web container, so admin and storefront both ship)
5. `./deploy/05-deploy-storefront.sh deploy@144.91.86.223` does the same, and also sets the storefront domain in `.env.production` and restarts the API.
6. Check `https://api.vikipatmediasolutions.com/api/health`, the admin site and the storefront.

## Verify before claiming done

- API: `npx tsc --noEmit -p apps/api`, then build `apps/api/dist` and run `node --test apps/api/test/*.test.cjs`.
- Admin: `npx tsc --noEmit -p apps/admin` and `npx vitest run` in `apps/admin`.
- UI changes: run it and look at it in a browser.

## Design

The approved admin design is the Artifact canvas https://claude.ai/artifact/XHUR4X3JHcK8YvT63dFoFx. UI changes follow it.
