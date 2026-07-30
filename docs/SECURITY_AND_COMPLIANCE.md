# Carrier Navigator — security and compliance

Carrier Navigator stores health information: diagnoses, dates, medications,
hospitalizations, and functional limitations for named, phone-reachable people.
That is among the most sensitive data a small agency will ever hold.

## This software is not automatically HIPAA compliant

**No software makes an organization HIPAA compliant.** Compliance is a property
of your organization — its contracts, hosting, access control, training,
policies, and breach procedures — not of a codebase. Nothing in this repository
should be read as a compliance attestation.

Whether HIPAA even applies to your agency depends on your role and your business
relationships, and that is a question for a lawyer who knows your setup. State
insurance privacy law, and state general privacy law, may apply regardless of the
HIPAA answer. **Get qualified legal advice before putting real client health
information into this system.**

The section at the end lists what remains the owner's responsibility.

---

## What is implemented

### Authentication and sessions

- Shared-password login with an HMAC-SHA256 signed session cookie
  (`server/index.js`), compared with `crypto.timingSafeEqual`.
- Cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, 12-hour expiry, with the
  expiry also carried inside the signed payload so an unexpired cookie cannot
  outlive its session.
- Authentication is enforced for **every** underwriting endpoint. The module is
  mounted after the shared auth gate, so no handler can be reached
  unauthenticated.

Set `APP_LOGIN_PASSWORD` and a long random `SESSION_SECRET`. **When
`APP_LOGIN_PASSWORD` is unset the server runs unlocked in a development mode
that grants owner access to anyone who can reach it.** Never deploy without it.

### Roles

| Role | Underwriting cases | Carrier guidelines |
| --- | --- | --- |
| `owner`, `manager`, `admin` | read/write | read/write |
| `agent` | read/write | no access |
| `compliance` | no case access | no access |

Enforced server-side in `routes.js` (`CASE_ROLES`, `ADMIN_ROLES`). The UI hides
what a role cannot use, but the server is the gate.

### Organization isolation

Every underwriting record carries `organizationId`. Reads go through
`store.collection()`, which filters by organization; writes go through
`store.update()`, which will not touch a row belonging to another tenant. The
organization is taken from the authenticated session, never from a request body.
Seeded identifiers are organization-scoped so two tenants cannot share a record
ID. A unit test asserts that one tenant cannot read, evaluate, or update
another's case.

### Server-side validation

All writes pass through `validate.js` — typed, length-bounded, enum- and
date-checked. Failures return `422` with per-field issues. The client is never
trusted to have validated anything. Request bodies are capped at 1 MB, CSV
uploads at 2 MB.

### Audit logging

`underwriting_audit_log` records case views, case changes, condition changes,
recorded answers, evaluations, CRM saves, deletions, and every carrier, product,
chart, rule, and settings change — with actor, role, organization, entity, and
timestamp.

**The audit trail deliberately contains no health information.** Entries say "a
structured medical condition entry was added or updated", not which condition. A
log that carries diagnoses becomes a second copy of the sensitive data, usually
with weaker access control than the database.

### Health information in logs

`validate.js` exports `redactForLog()`, which replaces known PHI and PII keys with
`[redacted]` before anything reaches a log line. The error path in `routes.js`
logs a redacted shape and the error message only — never the request body.

### Health information in URLs

Case identifiers appear in paths (`/underwriting/cases/case-abc123`). Nothing
medical does. Case search is a **POST**, so client names and phone numbers never
land in a URL, an access log, or a `Referer` header.

### Rate limiting

Fixed-window, per user: evaluations 120/min, AI transcript parsing 20/min, CSV
imports 10/min. The upstream CRM already rate-limits login.

**Limitation:** the limiter is in-memory and per-process. Behind more than one
instance each process keeps its own counters. Move to a shared store before
scaling out.

### Deletion and retention

Deletion is soft everywhere — records are marked `deletedAt` and filtered from
reads. An audited underwriting decision can always be reconstructed. **There is no
automatic purge.** Defining and implementing a retention schedule is the owner's
responsibility (below).

### Call recordings and transcripts

Not stored. This version accepts a transcript for the mock AI parser and returns
proposals; it never persists the transcript. Keep it that way until you have a
retention policy, a consent posture, and state-by-state recording-consent advice.

### AI boundary

The AI intake assistant is feature-flagged off by default and structurally
advisory. It may propose facts, recognise medication names, list unanswered
questions, and draft notes. It **cannot** decide eligibility, activate rules,
confirm facts without agent review, or promise approval — enforced by the absence
of any code path, not by a flag. See `server/underwriting/ai-assistant.js`.

### Extracted document text

Text extracted from a carrier PDF never becomes an active rule. Proposals enter a
draft review queue where an administrator compares them against the source page.
Approval creates a **draft** version, which still needs a separate verification
step before it affects a placement.

---

## Known gaps in this MVP

Be direct with yourself about these before going live:

1. **Shared-password authentication.** One password for everyone. No per-user
   credentials, no MFA, no password rotation, no lockout. The audit trail records
   whatever role the person selected at login, so attribution is weak.
2. **JSON file storage by default.** `DB_PROVIDER=json` writes a plain file with
   no encryption at rest and no concurrency control. Use Postgres before storing
   real client health data.
3. **No encryption at rest inside the application.** Rely on your database and
   disk-level encryption.
4. **No automated retention or purge.**
5. **In-memory rate limiting**, per process.
6. **No CSRF token.** Mitigated by `SameSite=Lax` and JSON-only request bodies,
   which blocks the classic cross-site form post. Add tokens if you introduce
   HTML form posts or need `SameSite=None`.
7. **No field-level encryption** for diagnoses or medications.
8. **No automated backup or restore procedure.**
9. **Client-side session expiry is not enforced by an idle timer** — the cookie
   simply expires after 12 hours.

---

## Owner responsibilities

Software cannot do these for you.

### Legal and contractual

- [ ] Determine with counsel whether HIPAA applies to your agency and in what
      role.
- [ ] Execute Business Associate Agreements where required — including with your
      hosting provider — before real health data is entered.
- [ ] Review state insurance privacy law and state general privacy law for every
      state you write in.
- [ ] Write a privacy notice covering what health data you collect, why, how long
      you keep it, and who can see it.
- [ ] Confirm your consent posture for collecting health information by phone.

### Hosting and infrastructure

- [ ] Set `APP_LOGIN_PASSWORD` and a long random `SESSION_SECRET`. Never deploy
      unlocked.
- [ ] Set `DB_PROVIDER=postgres` with a `DATABASE_URL` before storing real data.
- [ ] Enforce HTTPS end to end; enable HSTS.
- [ ] Enable encryption at rest for the database and any disk.
- [ ] Configure automated backups **and rehearse a restore**.
- [ ] Restrict database network access to the application.
- [ ] Keep Node and dependencies patched.

### Access control and operations

- [ ] Replace the shared password with per-user accounts before more than one
      person uses it.
- [ ] Add MFA for administrator roles.
- [ ] Review the audit log on a schedule; define what an anomaly looks like.
- [ ] Off-board promptly — rotate the shared password whenever anyone leaves.
- [ ] Keep the number of people with administrator access small.

### Data governance

- [ ] Define a retention schedule and implement the purge; soft-deleted records
      persist indefinitely today.
- [ ] Define a subject-access and deletion-request procedure.
- [ ] Decide whether health data may be exported, and control the export path.
- [ ] Keep health information out of the CRM notes field. The "Save to CRM" flow
      writes only the placement outcome, and it should stay that way.

### Underwriting accuracy

- [ ] Replace every demo rule with verified carrier guidelines before any client
      use. Demo data is fictional and labelled as such throughout.
- [ ] Enter the legal issuing company name for every carrier — AHL and UHL ship
      flagged as needing confirmation.
- [ ] Assign an owner for keeping guidelines current, and re-verify when a
      carrier publishes an update.
- [ ] Train agents that results are *likely placement*, never approval.

### Incident response

- [ ] Write a breach response plan including notification timelines.
- [ ] Know who to call: counsel, carriers, state regulators, affected clients.
- [ ] Test it.

---

## Reporting a vulnerability

Contact the repository owner directly. Do not open a public issue containing
details of an unpatched vulnerability.
