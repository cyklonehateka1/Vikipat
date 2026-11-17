# Vikipat

A three-app TypeScript monorepo for a product showcase business in Ghana.

- `apps/storefront`: Customer-facing React product catalogue
- `apps/admin`: React inventory and catalogue dashboard
- `apps/api`: NestJS API for products, categories, and dashboard summaries

## Run locally

```bash
npm install
# Start PostgreSQL locally and configure apps/api/.env first.
npm run dev:store
npm run dev:admin
npm run dev:api
```

The storefront runs on port 5173, admin on 5174, and API on 3000.

## Admin login

Development credentials:

- Email: `hello@vikipat.com`
- Password: `ChangeMe@VP2026!`

The first login requires an immediate password change. The replacement must contain at least 12 characters with uppercase, lowercase, number, and symbol characters.

Copy `apps/api/.env.example` to `apps/api/.env` or provide equivalent environment variables before local development. Production startup requires a unique JWT secret of at least 64 characters, PostgreSQL credentials, and an explicit admin bootstrap password. Never deploy the development credentials.

The API uses PostgreSQL in every environment. Uploaded product images are stored in `apps/api/uploads` locally and in a persistent Docker volume in production.

## Production

There is one production environment. Nothing runs on Render, Cloudflare Pages or any other host.

| What | Where |
| --- | --- |
| Admin app | https://admin.vikipatmediasolutions.com |
| API | https://api.vikipatmediasolutions.com/api (health: `/api/health`) |
| Server | VPS `144.91.86.223`, user `deploy`, SSH key `~/.ssh/contabo_vps` |
| App directory | `/opt/vikipat` (Docker Compose: `api`, `web`, `postgres`, Caddy) |
| Secrets | `/opt/vikipat/.env.production` on the server only, template in `.env.production.example` |
| Backups | `/opt/vikipat-backups`, nightly at 02:17 UTC, kept 14 days |
| Media | Cloudflare R2 bucket `vikipat-media` |
| Email | Resend |
| Code | GitHub `cyklonehateka1/Vikipat`, branch `main` |

The storefront is live at https://vikipatmediasolutions.com and deploys with `./deploy/05-deploy-storefront.sh deploy@144.91.86.223`.

### Deploy

From the repository root, on `main`, with everything committed:

```bash
./deploy/03-deploy-backend.sh deploy@144.91.86.223   # API, runs migrations on start
./deploy/04-deploy-frontend.sh deploy@144.91.86.223  # admin app
```

Deploy the backend first whenever the admin app depends on new endpoints. Take a backup before any release that adds a migration:

```bash
ssh -i ~/.ssh/contabo_vps deploy@144.91.86.223 '/opt/vikipat/deploy/backup.sh'
```

### New server

`deploy/01-provision-vps.sh` (run as root once) installs Docker, the firewall and the nightly backup job. `deploy/02-setup-app.sh` creates `/opt/vikipat` and `.env.production`, then starts the stack.

### Operations

```bash
# Status and recent logs
ssh -i ~/.ssh/contabo_vps deploy@144.91.86.223 'cd /opt/vikipat && docker compose --env-file .env.production ps && docker compose --env-file .env.production logs --tail=100'

# List backups
ssh -i ~/.ssh/contabo_vps deploy@144.91.86.223 'ls -lh /opt/vikipat-backups'
```

Never commit `.env.production`.

## Staff access and operations

Sign in as an administrator and open **Staff access** to create an operational account. Choose an operations supervisor, designer, production operator, quality-control, or dispatch role. Supply a temporary password (12–72 characters with uppercase, lowercase, number, and symbol characters) and share it directly with the staff member. They must change it on first sign-in. No invitation email is sent.

Operational staff use the same sign-in page and open directly into Operations. All can read jobs and add internal notes; stage actions depend on role. Supervisors additionally release and assign jobs. Administrative pricing, finance, catalogue, settings, order editing, and staff management stay administrator-only. Changing a staff member's role or active status revokes their sessions. Existing administrator accounts cannot be changed through staff management.

The staff migration runs through the existing PostgreSQL migration setup. No production environment files need to be edited for these roles.

Verification:

```bash
npm run test:operations
npm run test:staff:integration
npm run build
```

The integration command requires PostgreSQL `initdb` and `pg_ctl` on `PATH` and permission to open localhost ports. It starts a temporary PostgreSQL cluster and API, tests actual HTTP routes, and removes its temporary data when finished. It uses an isolated API build directory and does not use existing databases or `.env` files.

## Checkout payment method and return URL

Online `POST /api/orders` requests must include `paymentMethod: "mobile_money"` exactly.
The checkout requires the customer to select Mobile Money explicitly; Card is disabled.
Paystack sessions expose only the `mobile_money` channel. Staff order/payment entry is unchanged.

Paystack returns customers to `/confirmation` on the required API environment variable
`STOREFRONT_URL`. Set it to the customer frontend base URL for each environment,
for example `STOREFRONT_URL=http://localhost:5173` locally. Docker Compose passes
this variable through from the deployment environment. There is no hardcoded
fallback; `API_PUBLIC_URL` and `PAYSTACK_CALLBACK_URL` do not control this redirect.
Already initialized Paystack sessions retain their old callback; create a new
checkout to use the corrected URL.
