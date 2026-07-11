# Test-to-Live Promotion Plan

Revenue Atlas AI should stay in a test environment while we build the best demo product, validate Postgres, and prove compliance controls. This does not make the code messy if we keep test/live behavior behind environment flags.

## Environment flags

Use these in Render while testing:

```txt
APP_ENV=test
LIVE_OUTREACH_ENABLED=false
DB_PROVIDER=json
```

After Postgres validation passes, staging can use:

```txt
APP_ENV=staging
LIVE_OUTREACH_ENABLED=false
DB_PROVIDER=postgres
DATABASE_URL=<Render internal Postgres URL>
```

Only after legal/compliance review, opt-out/DNC suppression, consent checks, quiet hours, and audit logging are validated should production use:

```txt
APP_ENV=production
LIVE_OUTREACH_ENABLED=true
DB_PROVIDER=postgres
```

## Status URLs

These should be checked after every deploy:

- `/api/healthz`
- `/api/status`
- `/api/runtime/status`
- `/api/version`
- `/api/storage/status`
- `/api/storage-status`

The extra aliases are intentional so Render/browser checks are easier and a mistyped storage status URL does not look like the app is broken.

## Promotion rule

Build and sell from the test/demo product first. Promote to live only when:

1. Login is enabled with `APP_LOGIN_PASSWORD` and `SESSION_SECRET`.
2. `DB_PROVIDER=postgres` passes `npm run db:smoke` in staging.
3. Live outreach remains globally disabled until the legal/compliance checklist is complete.
4. Twilio SMS and voice are enabled only after `LIVE_OUTREACH_ENABLED=true` plus provider-specific flags are enabled.
5. Suppression, DNC, opt-out, consent/source, quiet-hours, and audit logs survive restart testing.

## Why this keeps code clean

The app does not need separate codebases for demo and live. It needs one codebase with environment-driven gates. Test mode and live mode use the same workflows, but live mode requires stronger settings before any real outbound action can happen.

## Deployment marker

The current status-alias build returns `deploymentMarker=status-aliases-2026-06-14` from `/api/status`, `/api/runtime/status`, `/api/healthz`, and `/api/version`. If Render does not return that marker, it is deploying an older commit.
