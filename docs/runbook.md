# Revenue Atlas AI Personal CRM Runbook

## What now works

The project now has a runnable personal CRM and dialer workspace, not just static screens.

- `server/index.js` serves the CRM workspace, command center, docs, and API.
# Revenue Atlas AI MVP Runbook

## What now works

The project now has a runnable local MVP, not just static screens.

- `server/index.js` serves the landing page, command center, workbench, docs, and API.
- `data/seed.json` contains safe demo leads.
- `data/store.json` is created at runtime and persists local lead/audit changes.
- `assets/app.js` uses the API when available and falls back to local demo mode when opened as a static file.

## Run locally

```bash
npm start
```

Then open:

- `http://127.0.0.1:5000/` — personal CRM workspace.
- `http://127.0.0.1:5000/app.html` — personal CRM and dialer workspace.
- `http://127.0.0.1:5000/command-center.html` — daily personal command center.
- `http://127.0.0.1:5000/` — landing page.
- `http://127.0.0.1:5000/app.html` — Lead Revival Workbench.
- `http://127.0.0.1:5000/command-center.html` — Founder Command Center.

## API endpoints now available

- `GET /api/healthz` — health check.
- `GET /api/storage/status` — storage provider readiness, durability, tenant-safety, and production warning.
- `GET /api/status` / `GET /api/runtime/status` — runtime mode, storage, and live-outreach safety status.
- `GET /api/leads` — returns leads, metrics, audit events, and enterprise demo data.
- `POST /api/leads/import-preview` / `POST /api/leads/import-commit` — previews and commits CSV lead imports.
- `POST /api/leads/rescore` / `POST /api/leads/:id/score` — runs explainable lead scoring.
- `GET /api/enterprise/summary` — returns agency KPIs, agents, campaigns, leaderboard, and adoption risks.
- `POST /api/reset` — resets runtime store from seed data.
- `GET /api/resources/life-insurance` — returns industry playbooks, objection handlers, daily money tools, and calculators.
- `POST /api/leads/:id/draft` — generates a safe follow-up draft and logs it.
- `POST /api/leads/:id/approve` — approves a draft only when all approval checks are true.
- `POST /api/leads/:id/appointment` — marks a lead as appointment set and logs it.
- `POST /api/copilot/respond` — returns page-aware guidance from selected lead/draft/check context.
- `GET /api/approvals` — returns lead/campaign approval queues.
- `GET /api/reports/pilot` — returns pilot ROI/proof reporting.
- `GET /api/reports/full` — returns full enterprise production, source, campaign, coaching, and compliance analysis.
- `GET /api/analysis/sources` — diagnoses lead-source quality and recommendations.
- `GET /api/agents/:id/success-plan` — returns daily action and coaching plan for an agent.
- `GET /api/production/money-map` — returns the daily agent money map: priorities, call blocks, production math, and manager coaching.
- `POST /api/underwriting/navigator` — returns field-underwriting concerns, questions, documents, and safe positioning.
- `POST /api/protection/blueprint` — returns household protection gap planning math and a client conversation blueprint.
- `GET /api/placement/command-center` — returns placement, persistency, at-risk commission, pending cases, and alerts.
- `POST /api/sales/coach` — returns call objective, objection coaching, safe response ideas, questions, and after-call actions.

## Verify it works

```bash
npm test
```

The smoke test starts the API on a test port, resets seed data, reads leads, generates a draft, approves it with checks, marks an appointment, and verifies copilot context.

## Next production step

Use the JSON file store for personal testing, then switch to PostgreSQL before relying on it as the durable production database. The current API shape is intentionally close to the production API draft so this can be swapped without changing the product workflow.
Replace the JSON file store with PostgreSQL once there are real founding users. The current API shape is intentionally close to the production API draft so this can be swapped without changing the product workflow.

## AI calculator and compliance checks

- Use `POST /api/calculator/assist` to answer natural-language life-insurance math questions with structured assumptions, calculations, next actions, and compliance notes.
- Use `POST /api/compliance/review` before approving messages or campaigns. High-risk approval, savings, underwriting, investment, or false-urgency claims should be rewritten before use.
- The calculator is planning math only. It must not be used as a policy quote, illustration, underwriting result, recommendation, legal advice, tax advice, or final compliance approval.


## Agency Owner Control Tower

Owner-level production-control endpoints:

- `GET /api/owner/control-tower` — returns owner summary metrics, untouched hot-lead alerts, lead source ROI table, agent rescue queue, agent controls, and daily/weekly report payloads.
- `GET /api/owner/report?cadence=daily` — returns the daily owner report with wins, risks, alerts, and next actions.
- `GET /api/owner/report?cadence=weekly` — returns the weekly owner report for source-spend and rescue decisions.
- `POST /api/owner/rescue/:leadId/reassign` — reassigns an at-risk lead to an agent, changes the lead to `Rescue reassigned`, and logs the manager action.

## Postgres staging validation

Run `npm run db:smoke` with `DATABASE_URL` to validate the Postgres adapter. Set `REQUIRE_POSTGRES_SMOKE=true` in staging/CI so missing Postgres credentials or missing `psql` fail the check instead of skipping.
