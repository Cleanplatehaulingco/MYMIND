# Storage Adapter Boundary — Step 1B

Step 1B introduces a storage boundary so Revenue Atlas AI can keep running in safe JSON demo mode while we prepare a Postgres runtime path.

## What changed

- `server/storage.js` now owns storage provider selection.
- `DB_PROVIDER=json` keeps the current demo/pilot JSON store working.
- `DB_PROVIDER=postgres` now uses the psql-backed adapter for core store collections after `db/schema.sql` has been migrated.
- `/api/healthz` now reports storage status.
- `/api/storage/status` exposes provider readiness for deploy checks.

## Why this matters

This prevents us from mixing production decisions into every endpoint. The app now has a single place to answer:

- Are we using demo JSON or production Postgres?
- Is storage durable enough for live outreach?
- Is tenant separation actually enforced?
- Should Twilio/live messaging remain blocked?

## Safe production rule

If storage status is not durable and tenant-safe, the product should stay in demo/pilot mode. Live client texting/calling should remain gated until Postgres repository methods are connected to consent, opt-out, DNC, quiet-hours, and audit tables.

## Step 1C status

The psql-backed adapter can now load and save the core store collections: organizations, users, leads, campaigns, active sequences, tasks, messages, calls, appointments, suppression entries, and audit events.

## Next Step 1D

Before live outreach, validate this against a real staging Postgres database and then add narrower query methods so high-volume reports do not load the full store every request.
