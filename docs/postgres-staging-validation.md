# Postgres Staging Validation — Step 1D

Step 1D proves Revenue Atlas AI can run against Postgres before we trust it with live outreach, paid pilots, or agency-owned production lead data.

## What this step adds

- `npm run db:smoke` runs a Postgres-backed smoke test.
- The smoke test runs `npm run db:migrate` logic first through `scripts/migrate-postgres.js`.
- The app boots with `DB_PROVIDER=postgres`.
- The test confirms storage status, reset, seeded leads, CSV import, workflow access, and owner control tower access.
- `REQUIRE_POSTGRES_SMOKE=true` makes missing `DATABASE_URL` or `psql` a hard failure for staging/CI.

## Local/demo behavior

If `DATABASE_URL` or `psql` is unavailable, `npm run db:smoke` skips safely unless `REQUIRE_POSTGRES_SMOKE=true` is set. This keeps local development usable in restricted environments while giving staging a strict validation path.

## Staging command

```bash
DATABASE_URL="postgres://user:password@host:5432/revenue_atlas" \
REQUIRE_POSTGRES_SMOKE=true \
npm run db:smoke
```

## Render setup

Keep the app in demo mode until Postgres validation passes:

```txt
DB_PROVIDER=json
```

After staging validation passes and the compliance gates are checked, switch production/staging to:

```txt
DB_PROVIDER=postgres
DATABASE_URL=<Render Postgres internal database URL>
```

## Pass criteria before live outreach

- Migration succeeds.
- `/api/storage/status` returns `provider=postgres` and `mode=postgres-psql-adapter`.
- `/api/reset` seeds data into Postgres.
- `/api/leads/import-commit` persists imported leads.
- Owner control tower and workflow endpoints still respond.
- Suppression, consent, DNC, quiet-hours, and audit event data survive restart testing.

## Next recommendation

After Step 1D passes in staging, split the full-store adapter into narrower repository methods so high-volume agency reports, dialer queues, message desks, and owner dashboards do not need to load the full database snapshot every request.
