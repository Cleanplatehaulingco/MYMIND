# Postgres Database Layer — Step 1A

Revenue Atlas AI is moving from a demo JSON store toward a real production database. Step 1A creates the Postgres foundation without breaking the current Render/demo flow.

## What this step adds

- A tenant-aware Postgres schema in `db/schema.sql`.
- A dependency-free migration runner in `scripts/migrate-postgres.js`.
- A `db:migrate` npm command.
- A `DATABASE_URL` environment variable placeholder.

## Why this matters

Agency owners will not trust production lead, call, message, compliance, appointment, or audit data to a flat JSON file. A real database gives us:

- Tenant separation by organization.
- Durable lead and customer records.
- Queryable owner reporting.
- Audit history for compliance review.
- Safer expansion into Twilio, dialer, appointment, and campaign automation.
- A path to backups, analytics, and role-scoped data access.

## Core tables

The initial schema includes:

- `organizations` — tenant/account boundary.
- `users` — platform, owner, manager, compliance, and agent identities.
- `leads` — scored lead records with consent, DNC, source, and assignment fields.
- `campaigns` — approved sequence templates and campaign metadata.
- `active_sequences` — per-lead campaign enrollment state.
- `tasks` — due actions after dispositions, calls, messages, appointments, and policy work.
- `messages` — outbound/inbound SMS and email record keeping.
- `calls` — dialer/call outcome records.
- `appointments` — booked, showed, no-showed, and canceled appointment tracking.
- `suppression_entries` — opt-out, DNC, complaint, and invalid-contact suppression records.
- `audit_events` — immutable-style compliance and operating event trail.

## How to run the migration

Set a production or staging Postgres URL:

```bash
export DATABASE_URL="postgres://user:password@host:5432/revenue_atlas"
```

Make sure the `psql` CLI is installed in the environment, then run:

```bash
npm run db:migrate
```

The migration runner intentionally does not require a Node package dependency. It shells out to `psql` so the project can keep running in environments where npm package installation is restricted.

## Step 1B status

Step 1B now adds a storage adapter boundary in `server/storage.js` and exposes `/api/storage/status`. The app still defaults to `DB_PROVIDER=json` so the working MVP remains stable, but the production runtime can now report whether it is in demo JSON mode or the pending Postgres mode.

## Current limitation

The Postgres schema, storage boundary, and psql-backed core store adapter now exist. The current adapter moves the complete core store in and out of Postgres for production hardening; the next refinement is narrower repository methods for high-volume endpoints.

## Recommended next Step 1D

Before moving to the next major production step, we should validate and refine the adapter:

1. Run `npm run db:migrate` against a staging Postgres database.
2. Run the app with `DB_PROVIDER=postgres` and perform reset/import/campaign/task/message/appointment smoke testing.
3. Add narrower repository methods for high-volume endpoints instead of loading the full store every request.
4. Force every Postgres query through `organization_id` as we split the adapter into endpoint-specific methods.
5. Add database-backed CI once staging credentials are available.

## Advice

Do not turn on live Twilio calling/texting for real leads until Step 1D staging validation proves the Postgres adapter is enforcing suppression, consent, DNC, quiet-hours, and audit data correctly.
