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


## Daily Production OS endpoints

- `GET /api/production/money-map` — daily agent priorities, call blocks, target appointment math, suggested calls, and manager coaching.
- `POST /api/underwriting/navigator` — accepts `{ leadId, intake }` and returns underwriting concerns, questions, documents, safe positioning, and blocked phrases.
- `POST /api/protection/blueprint` — accepts `{ leadId, household }` and returns planning gap math, blueprint categories, call flow, client summary, and disclaimer.
- `GET /api/placement/command-center` — returns active applications, at-risk placements, projected annual premium, commission at risk, pending cases, alerts, and persistency plays.
- `POST /api/sales/coach` — accepts `{ leadId, notes }` and returns detected objection, call objective, safe opener, response ideas, discovery questions, after-call actions, and compliance notes.


## Agency owner control

```txt
GET /api/owner/control-tower
```

Returns owner-level operating data: summary metrics, untouched hot-lead alerts, source ROI, rescue queue, agent controls, and daily/weekly report payloads.

```txt
GET /api/owner/report?cadence=daily|weekly
```

Returns an owner report with headline, wins, risks, and next actions.

```txt
POST /api/owner/rescue/:leadId/reassign
```

Body:

```json
{
  "agentId": "agent-001"
}
```

Reassigns a rescue lead, updates the lead next action, and appends an audit event.


## Campaign Autopilot + Disposition Engine

```txt
GET /api/campaign-library
```

Returns campaign playbooks and supported call dispositions.

```txt
POST /api/leads/:id/campaign-preview
```

Body:

```json
{
  "playbookId": "speed-to-lead"
}
```

Returns the selected lead, campaign playbook, compliance checks, and next best action.

```txt
POST /api/leads/:id/disposition
```

Body:

```json
{
  "disposition": "Booked"
}
```

Updates lead status, score, last touch date, next action, disposition history, audit log, owner control tower, and returns the recommended campaign preview.


## Sequence activation, task queue, approvals, and integrations

```txt
GET /api/workflows
GET /api/tasks
```

Returns active sequence enrollments, workflow tasks, approval history, integration state, and workflow metrics.

```txt
POST /api/sequences/:id/approve
```

Body:

```json
{
  "role": "agent",
  "actor": "demo-agent"
}
```

Approves a sequence for the role. Supported roles are `agent`, `manager`, and `compliance`. When all required roles approve, the sequence becomes `Active` and pending tasks become `Due`.

```txt
POST /api/tasks/:id/complete
```

Completes the current task, appends completion history, and creates the next task from the sequence playbook when another step exists.

```txt
GET /api/integrations
POST /api/integrations/google-sheets/export
POST /api/integrations/gohighlevel/export
```

Stages import/export integration jobs for Google Sheets and GoHighLevel. Live outbound SMS remains blocked until opt-out, DNC, quiet hours, consent, and approvals are production-ready.


## Internal AI texting and appointment booking

```txt
GET /api/messaging/desk
```

Returns internal message drafts, sent-message simulation records, inbound replies, appointment records, open slots, and messaging metrics.

```txt
POST /api/leads/:id/message-draft
```

Creates a safe, permission-based client text draft for a lead. The draft includes compliance review and blocked reasons.

```txt
POST /api/messages/:id/send
```

Body:

```json
{
  "approved": true,
  "actor": "demo-agent"
}
```

Simulates an internal send only after licensed-human approval, consent/source verification, contact path availability, active sequence requirements, and compliance review.

```txt
POST /api/leads/:id/inbound-message
```

Records a simulated inbound reply and detects booking intent or stop/unsubscribe intent.

```txt
GET /api/appointments/slots
POST /api/leads/:id/book-appointment
```

Returns internal appointment slots and books a lead into an open slot, creating a confirmation task and audit event.


## Compliance/legal and ROI command APIs

### `GET /api/compliance/command-center`

Returns the compliance/legal team model, live messaging readiness status, control states, review queue counts, and next legal actions required before live SMS or enterprise rollout.

### `GET /api/roi/action-plan`

Returns the next highest-ROI owner and agent actions, estimated commission opportunity, lead-level instructions, owner controls, and compliance notes.


## Twilio live SMS adapter APIs

### `GET /api/integrations/twilio/status`

Returns whether Twilio credentials are configured, whether live SMS is enabled, the provider mode, required environment variables, and the safety note.

### `POST /api/messages/:id/send-live`

Attempts a gated live Twilio SMS send only when `TWILIO_LIVE_SMS_ENABLED=true`, Twilio credentials exist, the message has licensed-human approval, the lead is not suppressed, consent/source is verified, quiet-hours policy clears, and compliance review is not high risk.


## AI-powered dialer APIs

### `GET /api/dialer/queue`

Returns the prioritized call queue, Twilio Voice status, callable lead metrics, and dialer coaching.

### `GET /api/integrations/twilio/voice-status`

Returns Twilio Voice configuration and live dialing readiness.

### `GET /api/leads/:id/call-brief`

Returns objective, opener, discovery questions, likely objection, compliance reminder, and next-best action for the selected lead.

### `POST /api/leads/:id/dial-live`

Attempts a gated Twilio Voice call only when credentials, explicit live enablement, consent/source, suppression, quiet-hours, and agent approval checks pass.

### `POST /api/calls/:id/outcome`

Logs the call outcome and updates the lead's next action.


### `GET /api/dialer/next-best`

Returns the next best callable lead, call brief, queue metrics, voice status, and owner-proof command for a power dial block.

### `POST /api/leads/:id/call-outcome`

Logs a manual/power-dial call outcome for a lead and creates the next task from that outcome.


### `GET /api/dialer/revival-sprint?leadSpend=600&ageMonths=10`

Returns a licensed-agent old-lead revival sprint with recovery forecast, break-even policy target, sprint plan, call block, and compliance notes.


## New-agent success API

### `GET /api/agent/success-lock`

Returns the new-agent daily action plan, scoreboard targets, 14-day ramp, safe starter scripts, compliance guardrails, and manager coaching plan.


## Call script and objection assist APIs

### `GET /api/scripts/product-library`

Returns product script options and supported objections for the dialer.

### `POST /api/scripts/objection-response`

Returns a product-specific objection response, pivot question, next action, and compliance reminders.

## Storage and production hardening APIs

### `GET /api/storage/status`

Returns the active storage provider, readiness, durability, tenant-safety status, and warning language. `DB_PROVIDER=json` is demo/pilot mode. `DB_PROVIDER=postgres` uses the psql-backed core store adapter after the schema has been migrated.

### `GET /api/healthz`

Returns service health and includes the same storage status payload so Render and operators can see whether the service is running in JSON demo mode or pending Postgres mode.

### `GET /api/status` / `GET /api/runtime/status`

Returns runtime mode, storage status, and whether global live outreach is enabled.

### `GET /api/storage-status` / `GET /storage/status`

Aliases for `GET /api/storage/status` so browser/manual checks are easier during Render validation.
