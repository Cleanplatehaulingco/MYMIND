# Revenue Atlas AI

Revenue Atlas AI is a personal life-insurance CRM and operating workspace for tracking my pipeline, schedule, follow-up, compliance notes, appointments, and book of business.

## 30-day north star

Use the CRM personally every day to protect the pipeline, revive old leads, book appointments, and track policy/book-of-business activity.

Everything that does not help manage my own pipeline, schedule, compliance-safe follow-up, and production stays secondary.

## Personal CRM focus

- Track personal leads and clients.
- Prioritize hot leads and no-shows.
- Manage appointments, callbacks, and policy follow-ups.
- Keep compliance-safe notes and approval logs.
- Review weekly production and book-of-business activity.

## Personal use case

Start narrow:

- My own life insurance pipeline
- Mortgage protection clients and prospects
- Final expense clients and prospects
- Existing policyholders, annual reviews, no-shows, callbacks, and old leads

## Launch assets in this repository

- `index.html` — lightweight redirect/entry page that opens the CRM workspace.
- `app.html` — personal CRM workspace for pipeline, schedule, follow-up, and book-of-business tracking.
- `command-center.html` — personal daily command center for lead follow-up and production focus.
- `docs/launch-plan.md` — 30/60/90-day execution plan.
- `docs/outreach-scripts.md` — prospecting, follow-up, and sales call scripts.
- `docs/founding-partner-intake.md` — legacy intake worksheet; keep secondary while the personal CRM is the main workspace.
- `docs/compliance-guardrails.md` — first-pass AI, messaging, consent, and approval guardrails.
- `docs/scoreboard.csv` — weekly validation scoreboard template.
- `docs/daily-operator-checklist.md` — daily operating loop and review checklist.
- `docs/demo-video-script.md` — personal walkthrough script.
- `docs/prospect-list-template.csv` — prospect tracker import template.
- `docs/parking-lot.md` — focus-protection list for ideas that wait.
- `docs/architecture/` — scalable platform blueprint, data model, and API contract drafts.
- `docs/lead-conversion-system.md` — source, scoring, prioritization, and old-lead maximization strategy.
- `docs/copilot-design.md` — page-aware copilot behavior, limits, and production design.
- `docs/runbook.md` — local MVP runbook and API endpoint guide.
- `data/life-insurance-resources.json` — industry-specific playbooks, objection handlers, daily tools, and calculator definitions.
- `docs/life-insurance-tools.md` — product principles for industry-specific money tools.
- `docs/enterprise-adoption-plan.md` — legacy expansion notes; not needed for daily personal CRM use.
- `docs/full-analysis-report.md` — full production analysis report design for agents and leaders.
- `docs/ai-calculator-and-compliance.md` — AI calculator, compliance review, and non-generic life-insurance product standards.
- `docs/daily-production-os.md` — five daily production tools for life insurance agents: money map, underwriting navigator, protection blueprint, placement command, and sales coach.
- `docs/agency-owner-gap-analysis.md` — agency-owner adoption gap analysis covering integrations, production ROI, compliance controls, rescue workflows, and rollout needs.
- `docs/agency-owner-control-tower.md` — source ROI, rescue queue, and owner report ideas adapted for personal production tracking.
- `docs/lead-champ-parity-roadmap.md` — roadmap for matching mature life-insurance CRM workflows with Revenue Atlas AI differentiation.
- `docs/campaign-autopilot-disposition-engine.md` — campaign library, call dispositions, sequence previews, and next-action automation guide.
- `docs/sequence-activation-task-queue.md` — active sequence enrollment, task queue, approval roles, task completion, and integration staging guide.
- `docs/internal-ai-texting-booking.md` — internal AI text drafting, send simulation, inbound reply detection, appointment slots, and booking workflow.
- `docs/ai-powered-dialer.md` — AI-powered call queue, call briefs, Twilio Voice gating, live dialing endpoint, and call outcome workflow.
- `docs/call-scripts-objection-assist.md` — product-switchable call scripts and objection assist workflow for live calls.
- `docs/compliance-legal-roi-command.md` — compliance/legal operating model, live messaging launch gates, and ROI action-plan command layer.
- `docs/render-deploy.md` — Render Web Service deployment guide and settings.
- `docs/production-security-roadmap.md` — auth/session foundation, roles, tenant roadmap, and production compliance/security checklist.
- `docs/postgres-database-layer.md` — Step 1A Postgres schema, migration command, tenant tables, and next repository-adapter work.
- `docs/storage-adapter-step-1b.md` — storage provider boundary, `/api/storage/status`, and psql-backed Postgres core store adapter status.
- `docs/postgres-staging-validation.md` — Step 1D Postgres smoke test, staging command, Render DB_PROVIDER guidance, and live-outreach pass criteria.
- `docs/test-to-live-promotion.md` — environment flags, status URLs, and promotion checklist for moving from demo/test to live safely.
- `docs/render-troubleshooting.md` — Render deploy failure fixes, including the missing `package.json` branch/commit issue.
- `docs/render-fix-now.md` — exact click-by-click fix for the `7060b13: Initialize repository` Render failure.
- `docs/conversion-playbook.md` — personal workflow, proof metrics, objections, and closeout script.

## Deploy on Render

Current internal CRM deployment marker: `internal-crm-no-landing-2026-07-11`. Check `/api/version` after deploy; if the marker is missing, Render is still on an older commit.


Choose **Web Service** in Render because Revenue Atlas AI runs a Node server and `/api/*` endpoints. Use `npm install` as the build command, `npm start` as the start command, `/api/healthz` as the health check path, and `DATA_PATH=/var/data/store.json` with a persistent disk mounted at `/var/data`. See `docs/render-deploy.md`.

If Render logs say `Could not read package.json` or `Deploy failed for 7060b13: Initialize repository`, Render is deploying the empty initial commit. Merge the app PR into `main` or set the service branch to the branch containing `package.json`, then redeploy. See `docs/render-fix-now.md` and `docs/render-troubleshooting.md`.

## Run the MVP

```bash
npm install   # optional: only needed for lint, type check, and the e2e test
npm start
```

Open `http://127.0.0.1:5000/` or `http://127.0.0.1:5000/app.html` for the personal CRM workspace,
and `http://127.0.0.1:5000/underwriting` for Carrier Navigator.

## Check it

```bash
npm test          # syntax check + 49 unit tests + CRM smoke test
npm run lint      # ESLint over the Carrier Navigator module
npm run typecheck # TypeScript checkJS over the engine
npm run format    # formatting conventions
npm run test:e2e  # Playwright workflow (needs npm install)
```

---

# Carrier Navigator

Carrier Navigator is the underwriting placement assistant inside Revenue Atlas AI.
An agent enters a client's age, state, build, tobacco use, diagnoses, medications,
and functional status, and it ranks where that client is **most likely to qualify** —
so you stop reading a cheat-sheet grid while somebody is on the phone.

> **Likely placement based on current field-underwriting guidelines. The carrier
> makes the final decision.**

It never promises approval, and it shows no approval percentage. Confidence
describes how complete the intake is, nothing more.

## Read this before using it with a client

**Everything shipped in the box is fictional.** The ten carrier names are real —
Americo, Transamerica, Royal Neighbors of America, Occidental Life, Aetna, AHL,
UHL, Baltimore Life, Mutual of Omaha, Liberty Bankers Life — but every product,
build chart, state list, and rule is invented so the workflow can be tested. Each
one renders with:

> Fictional demonstration data — not for client placement.

No legal issuing company name is filled in for any carrier, and AHL and UHL are
flagged as needing an administrator to confirm what those abbreviations stand for.
Carrier Navigator will not tell you whether a real diabetic client belongs with
Americo or Mutual of Omaha until you load verified guidelines. See
[docs/CARRIER_DATA_IMPORT.md](docs/CARRIER_DATA_IMPORT.md).

## Pages

| Route | Purpose |
| --- | --- |
| `/underwriting` | Dashboard: recent cases, cases missing information, cases needing review, guideline alerts, search |
| `/underwriting/new` | Guided intake — client, build, tobacco, conditions, medications, functional status, review |
| `/underwriting/cases/[caseId]` | Ranked results, "Why?" explanations, "Questions to ask next", comparison table, evaluation history |
| `/admin/carriers` | Carrier records, portal and e-app URLs, verification |
| `/admin/products` | Products, issue ages, face amounts, tobacco config, state availability |
| `/admin/build-charts` | Build-chart editor, CSV import with validation, verification |
| `/admin/rules` | No-code versioned rule builder and CSV import |
| `/admin/documents` | Carrier document registry and the extracted-rule draft review queue |

Administrator pages require the `owner`, `manager`, or `admin` role. Agents get
the case pages.

## Workflow

1. Open a lead or start a new case at `/underwriting/new`.
2. Complete the guided interview. Everything autosaves; the case is created on
   the first keystroke so an interrupted call loses nothing.
3. Press **Evaluate placement** (or `Alt+E`).
4. Read the ranked products. Each card shows status, likely benefit type, max
   face amount, tobacco class, every check, triggered rules with source pages,
   and what is missing.
5. Work the **Questions to ask next** panel. Answer one and the ranking
   recalculates immediately — no page change.
6. **Save to CRM** to attach the case to a lead. Only the placement outcome is
   written to the CRM note; health detail stays inside the underwriting case.
7. Open the carrier's e-application when an administrator has entered the URL.

**Quick Intake Mode** (`Alt+Q`) asks one question at a time — age and state,
height and weight, tobacco, knockout questions, diagnoses, condition follow-ups,
then placements. Built for talking and typing at once.

## Statuses

| Status | Colour | Meaning |
| --- | --- | --- |
| Likely Level | green | No stored rule downgrades this client |
| Likely Graded / Modified / Guaranteed Issue | yellow | A verified rule places them in that benefit type |
| Refer to Underwriter | orange | A rule says refer, or a classification is genuinely undecidable |
| Incomplete | yellow | A fact a rule needs has not been recorded |
| Likely Ineligible | red | A hard check or knockout rule fails |
| No verified rules | gray | Nothing is loaded, or health history was reported and no medical rules exist |

Colour is never the only signal — each chip carries a text label and a distinct
glyph, so the statuses survive colour-blindness and greyscale printing.

## What it will not do

- **Guess.** A condition nobody asked about is *unknown*, not "no". It becomes an
  open question, never a silent pass.
- **Infer a diagnosis from a medication.** A drug name prompts "what was this
  prescribed for?" instead.
- **Use BMI to decide anything.** BMI is shown for reference; carrier build
  charts decide build eligibility.
- **Rank by commission.** `rankResults` receives no compensation data and no
  model stores any. A better placement for the client is never hidden.
- **Let AI decide eligibility.** The AI intake assistant is feature-flagged, may
  only *propose* facts for agent review, and is not consulted by the engine.

## Demo data

Two demo cases are seeded:

- `org-demo-case-demo-level` — a complete intake that lands on likely-level
  results.
- `org-demo-case-demo-missing` — deliberately missing a heart-attack date, an
  oxygen pattern, and a tobacco quit date, so the missing-information flow is
  visible.

Two demo products (Mutual of Omaha, Liberty Bankers Life) ship with no rules and
no build chart so the gray "no verified rules" state is visible.

## Loading real carrier data

1. Enter carriers and legal issuing company names at `/admin/carriers`.
2. Enter products at `/admin/products`, leaving unverified fields blank.
3. Set state availability.
4. Import build charts at `/admin/build-charts` — validate, then verify against
   the source page.
5. Author rules at `/admin/rules` or import them. Everything imported is a draft
   until verified.
6. Register the source guides at `/admin/documents`.

CSV templates are in `docs/templates/` and downloadable from every admin page.

## Documentation

- [docs/UNDERWRITING_ENGINE.md](docs/UNDERWRITING_ENGINE.md) — how placement is decided, evaluation order, reproducibility
- [docs/RULE_AUTHORING.md](docs/RULE_AUTHORING.md) — operators, condition groups, versioning, worked examples
- [docs/SECURITY_AND_COMPLIANCE.md](docs/SECURITY_AND_COMPLIANCE.md) — what is implemented, known gaps, owner responsibilities
- [docs/CARRIER_DATA_IMPORT.md](docs/CARRIER_DATA_IMPORT.md) — replacing demo data with verified guidelines

## Security note

Carrier Navigator stores health information. **It is not automatically HIPAA
compliant, and no software can make your organization compliant.** Set
`APP_LOGIN_PASSWORD` and `SESSION_SECRET`, switch `DB_PROVIDER` to `postgres`,
and read [docs/SECURITY_AND_COMPLIANCE.md](docs/SECURITY_AND_COMPLIANCE.md)
before entering real client data. With `APP_LOGIN_PASSWORD` unset the server runs
unlocked in development mode.

## Database

```bash
DATABASE_URL=postgres://... npm run db:migrate
```

Applies `db/schema.sql` then `db/migrations/*.sql` in order. All files are
idempotent.

## Operating rule

AI drafts. Licensed humans approve. The system logs.
The engine decides placement deterministically. The carrier decides the policy.
