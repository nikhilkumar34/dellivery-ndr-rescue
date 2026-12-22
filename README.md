# Dellivery NDR Rescue

This pilot will help a customer correct a failed cash-on-delivery shipment through a WhatsApp-style web chat. The operations desk will see each conversation and can take over before a shipment goes back to the brand.

**Phase 0 · Discovery and setup.** This checkout contains the pilot decisions, acceptance criteria, synthetic test cases and a PostgreSQL migration. The application, worker and live endpoints are planned for subsequent phases.

- [Discovery note](docs/discovery.md) covers the current workflow, scope, success measures and open decisions.
- [Acceptance matrix](docs/test-matrix.md) maps the rubric to test cases, expected outcomes and live evidence.

## Run the setup checks

Use Node.js 24 or later, npm and Git in a cloned checkout. These tests need no network credentials or pilot data.

```sh
npm ci
npm test
```

The checks cover the synthetic scenario set and Git exclusions. They do not test the planned chat agent.

## Initialize a development database

Use an empty PostgreSQL database dedicated to this project. The setup was tested on PostgreSQL 17. With PostgreSQL command-line tools and an account that can create databases, run the following in PowerShell.

```powershell
createdb ndr_rescue_dev
Copy-Item -LiteralPath .env.example -Destination .env
```

Set `DATABASE_URL` in the new `.env` to match your database role and host. Skip the copy if you already have a local `.env`. A process-level `DATABASE_URL` takes precedence. Leave the TMS key blank and evaluation routes disabled for these checks.

```sh
npm run db:migrate
npm run db:migrate
```

The first run creates the `ndr` schema and records the migration in `public.pgmigrations`. The second should report no pending migrations. Application tables come next.

## First integration milestone

The proposed Next.js web app and polling worker will share PostgreSQL state and one conversation service. The service will validate customer changes, save a confirmed action before sending it, and check the TMS timeline when a response is lost. The first live test must show one booking after duplicate confirmation and a lost response.

Keep the original pilot pack, environment files and raw traces outside version control. Use the fabricated records under [tests/fixtures](tests/fixtures) for public examples. Never paste customer details, secrets or unredacted API responses into issues or CI output.
