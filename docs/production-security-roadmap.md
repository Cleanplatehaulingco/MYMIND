# Production Security and Compliance Roadmap

Revenue Atlas now has the first auth/role foundation, but production launch should be staged.

## Added first

- Password-gated session login when `APP_LOGIN_PASSWORD` is set.
- Signed HTTP-only session cookie.
- `/api/auth/login`, `/api/auth/logout`, and `/api/me` endpoints.
- Default user roles: owner, manager, agent, compliance, admin.
- Default organization records to prepare for tenant separation.
- Dev mode stays unlocked when `APP_LOGIN_PASSWORD` is not configured so local tests and demos remain easy.

## Still required before full production SaaS

1. Replace JSON store with Postgres.
2. Add per-tenant database filtering and organization-scoped queries.
3. Add password hashing or SSO instead of one shared password.
4. Add encrypted secret storage for Twilio/API credentials.
5. Add role-permission enforcement on every sensitive action.
6. Add full DNC/opt-out import and suppression matching before live sends.
7. Add legal-approved Twilio SMS/Voice policy and call recording disclosures.
8. Add audit exports for compliance review.
9. Add privacy policy, terms, data retention policy, and business associate/vendor review if needed.

## Render auth settings

Set these environment variables before sharing a deployed app:

```txt
APP_LOGIN_PASSWORD=<strong private password>
SESSION_SECRET=<long random secret>
```

If `APP_LOGIN_PASSWORD` is missing, the API reports dev-unlocked mode and should not be treated as production.
