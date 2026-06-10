# API Contract Draft

This is the future API shape for a production Revenue Atlas AI platform. The local MVP already implements a subset of these endpoints so demos can exercise production-shaped workflows.

## Auth and tenant context

All authenticated routes should resolve:

- `organization_id`
- `user_id`
- `role`
- `license_states`

## Leads

### `POST /api/leads/import`

Imports a CSV or mapped lead payload.

Required controls:

- Validate tenant access.
- Store import file metadata.
- Detect duplicates.
- Require source and consent mapping before campaign enrollment.
- Emit `lead_imported` audit events.

### `GET /api/leads`

Query leads by status, score, product, state, source, and assigned agent.


### `POST /api/leads/import-preview`

Parses CSV text, normalizes fields, scores preview records, and returns import quality metrics without mutating the lead book.

### `POST /api/leads/import-commit`

Commits normalized CSV leads, creates audit events, and returns updated lead metrics.

### `POST /api/leads/rescore`

Runs explainable scoring over the full lead book and stores score explanations.

### `POST /api/leads/:id/score`

Scores one lead and returns score, grade, positive signals, negative signals, blockers, and recommended next action.

### `PATCH /api/leads/:id`

Update lead status, notes, assignment, or next action.

## Enterprise summary

### `GET /api/enterprise/summary`

Returns executive rollout data for high-volume life insurance distribution teams:

- Agency targets.
- Projected weekly premium.
- Agent leaderboard.
- Campaign revenue plays.
- Appointment and premium target progress.
- Adoption risks and coaching needs.

## Industry resources

### `GET /api/resources/life-insurance`

Returns life-insurance-specific revenue tools:

- Lead revival playbooks.
- Objection handlers.
- Daily money tasks.
- Calculator metadata.

These resources are educational workflow tools, not legal, financial, tax, mortgage, or insurance advice.

## AI drafts

### `POST /api/leads/:id/drafts`

Creates an AI-assisted draft for one lead.

Required controls:

- Pull approved templates and disclosures.
- Exclude banned claims.
- Run risk classification.
- Store prompt template version.
- Emit `draft_created` audit event.

### `POST /api/drafts/:id/approve`

Approves a draft after required human checks.

Required controls:

- Confirm approver role.
- Confirm consent/source status.
- Confirm risky language checks.
- Store approval timestamp and approver identity.
- Emit `draft_approved` audit event.

## Communication

### `POST /api/drafts/:id/send`

Sends an approved draft through the configured channel.

Required controls:

- Block if draft is not approved.
- Block if the lead opted out.
- Apply rate limits and send windows.
- Emit `message_sent` audit event.

## Appointments

### `POST /api/appointments`

Creates or updates appointment state for a lead.

Statuses:

- `requested`
- `scheduled`
- `confirmed`
- `no_show`
- `completed`
- `closed`

## Reporting

### `GET /api/reports/weekly`

Returns weekly client metrics:

- Leads imported.
- Drafts created.
- Drafts approved.
- Messages sent.
- Replies.
- Appointments booked.
- No-shows recovered.
- Outcomes reported.

## Audit

### `GET /api/audit-events`

Exports audit events by date range, actor, entity, or event type.

## Campaigns, approvals, outcomes, and reports

### `POST /api/campaigns`

Creates a campaign draft for a segment and projected premium target.

### `POST /api/campaigns/:id/approve`

Marks a campaign approved for use with approved templates only.

### `GET /api/approvals`

Returns lead and campaign items that require consent, source, script, or compliance review.

### `POST /api/leads/:id/outcome`

Updates appointment/application/policy outcome fields and premium/commission estimates.

### `GET /api/reports/pilot`

Returns pilot proof metrics: imported leads, hot leads, blocked consent review, approved drafts, appointments, projected premium, top agents, campaigns, and compliance flags.

### `GET /api/reports/full`

Returns a full enterprise analysis: executive summary, conversion funnel, source analysis, campaign analysis, agent coaching plans, leadership actions, and compliance summary.

### `GET /api/analysis/sources`

Returns lead-source quality analysis with average score, blocked-review counts, appointment/placed counts, and recommended action by source.

### `GET /api/agents/:id/success-plan`

Returns an agent-specific daily action plan, activity score, coaching recommendations, and manager note.

## Copilot

### `POST /api/copilot/respond`

Generates page-aware guidance for the active user.

Required context:

- Current route/module.
- Selected lead.
- Current draft.
- Approval checklist state.
- Recent audit events.
- Tenant approved phrases and banned claims.
- User question or quick-prompt intent.

Required controls:

- Return advisory guidance only.
- Do not send outbound communication.
- Do not provide legal, financial, mortgage, tax, or insurance advice.
- Log `copilot_guidance_generated` when guidance informs a draft, approval, or appointment workflow.

## AI Calculator and Compliance Intelligence

### `POST /api/calculator/assist`

Accepts a natural-language calculator question plus current page assumptions and returns structured planning math.

Request fields:

- `question` — user text such as old-lead ROI, coverage-gap, or activity-target question.
- `inputs` — optional numeric assumptions from the calculator panel.
- `leadId` — optional active lead context.

Returns:

- `intent` — `lead-revival-roi`, `coverage-gap`, or `activity-target`.
- `answer` — plain-English answer.
- `calculation` — exact math steps.
- `nextActions` — production actions for the agent or manager.
- `complianceNotes` — guardrails explaining the math is not a quote, illustration, recommendation, or legal/compliance advice.

### `POST /api/compliance/review`

Reviews draft language before approval and returns risk flags.

Request fields:

- `text` — draft message or campaign copy.

Returns:

- `riskLevel` — `clear`, `low`, `medium`, or `high`.
- `flags` — detected risky patterns and safer replacements.
- `requiredActions` — review and rewrite requirements.
- `approvedLanguageAlternatives` — safer permission-based phrasing.

The approval endpoint must reject high-risk draft language until it is rewritten and routed through licensed/compliance review.
