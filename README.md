# Revenue Atlas AI

Revenue Atlas AI is the launch wedge for an AI revenue and compliance company serving high-trust financial sales teams, beginning with life insurance and mortgage protection agents.

## 30-day north star

Get **3 paying founding clients** for the **AI Lead Revival Sprint**.

Everything that does not directly help sell, onboard, or prove this first offer belongs in the parking lot until the first 3 clients pay.

## First offer

**AI Lead Revival Sprint** helps agents revive old leads, prioritize follow-up, draft compliant human-approved messages, and book more appointments from leads they already have.

Founding partner pricing:

- **$497 setup**
- **$297/month**
- First **5 founding partners only**

## First market

Start narrow:

- Life insurance agents
- Mortgage protection agents
- Final expense agents
- Small insurance agencies with stale leads

## Launch assets in this repository

- `index.html` — static landing page for the founding partner offer.
- `app.html` — interactive Lead Revival Workbench prototype for demos and product design.
- `command-center.html` — daily founder execution dashboard for the first validation sprint.
- `docs/launch-plan.md` — 30/60/90-day execution plan.
- `docs/outreach-scripts.md` — prospecting, follow-up, and sales call scripts.
- `docs/founding-partner-intake.md` — client onboarding intake questions.
- `docs/compliance-guardrails.md` — first-pass AI, messaging, consent, and approval guardrails.
- `docs/scoreboard.csv` — weekly validation scoreboard template.
- `docs/daily-operator-checklist.md` — daily operating loop and review checklist.
- `docs/demo-video-script.md` — 3-minute demo video script.
- `docs/prospect-list-template.csv` — prospect tracker import template.
- `docs/parking-lot.md` — focus-protection list for ideas that wait.
- `docs/architecture/` — scalable platform blueprint, data model, and API contract drafts.
- `docs/lead-conversion-system.md` — source, scoring, prioritization, and old-lead maximization strategy.
- `docs/copilot-design.md` — page-aware copilot behavior, limits, and production design.
- `docs/runbook.md` — local MVP runbook and API endpoint guide.
- `data/life-insurance-resources.json` — industry-specific playbooks, objection handlers, daily tools, and calculator definitions.
- `docs/life-insurance-tools.md` — product principles for industry-specific money tools.
- `docs/enterprise-adoption-plan.md` — rollout plan and KPIs for high-volume life insurance organizations.
- `docs/full-analysis-report.md` — full production analysis report design for agents and leaders.
- `docs/ai-calculator-and-compliance.md` — AI calculator, compliance review, and non-generic life-insurance product standards.
- `docs/render-deploy.md` — Render Web Service deployment guide and settings.
- `docs/render-troubleshooting.md` — Render deploy failure fixes, including the missing `package.json` branch/commit issue.
- `docs/render-fix-now.md` — exact click-by-click fix for the `7060b13: Initialize repository` Render failure.

## Deploy on Render

Choose **Web Service** in Render because Revenue Atlas AI runs a Node server and `/api/*` endpoints. Use `npm install` as the build command, `npm start` as the start command, `/api/healthz` as the health check path, and `DATA_PATH=/var/data/store.json` with a persistent disk mounted at `/var/data`. See `docs/render-deploy.md`.

If Render logs say `Could not read package.json` or `Deploy failed for 7060b13: Initialize repository`, Render is deploying the empty initial commit. Merge the app PR into `main` or set the service branch to the branch containing `package.json`, then redeploy. See `docs/render-fix-now.md` and `docs/render-troubleshooting.md`.

## Run the MVP

```bash
npm start
```

Open `http://127.0.0.1:5000/app.html` for the Lead Revival Workbench.

## Check it

```bash
npm test
```

## Operating rule

AI drafts. Licensed humans approve. The system logs.
