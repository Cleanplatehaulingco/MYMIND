# Revenue Atlas AI Platform Blueprint

## Product thesis

Revenue Atlas AI should become the AI revenue operating layer for high-trust financial sales teams. The first wedge is lead revival for life insurance, final expense, and mortgage protection agents. The long-term platform combines appointment growth, human-approved AI workflows, compliance-aware messaging, and auditable lead operations.

## North-star workflow

1. Import existing leads from CSV, CRM export, form submissions, or partner APIs.
2. Normalize identity, source, consent, product interest, state, and lead status.
3. Score the lead based on recency, intent, engagement, product fit, and prior no-show activity.
4. Generate the next best action and draft a message.
5. Run compliance checks against approved phrases, banned phrases, consent status, and client-specific rules.
6. Require licensed human approval before any outbound workflow.
7. Send through approved channels only after consent and approval are recorded.
8. Track replies, appointments, no-shows, outcomes, and audit history.
9. Produce weekly owner/agency reports.

## Scalable system modules

### 1. Tenant and identity layer

- Organizations, agents, admins, and auditors.
- Role-based permissions for import, approval, send, billing, and reporting.
- Agency-level templates with agent-level overrides.

### 2. Lead intelligence layer

- CSV, CRM, Google Sheets, Meta lead form, calendar, dialer, and referral imports.
- Deduplication and field normalization.
- Lead source and consent tracking.
- Explainable lead score and next-best-action engine.
- Top-conversion buckets for no-shows, recent inquiries, engaged non-bookers, referrals, and detailed old leads.
- Segmentation by product, state, age, status, source, consent, no-show history, and engagement.

### 3. AI orchestration layer

- Prompt templates versioned by product and channel.
- Retrieval from approved phrase libraries, client scripts, disclosures, and product context.
- Draft generation only; no autonomous advice or unsupervised claims.
- Risk classifier before approval.

### 4. Human approval layer

- Approval queue.
- Required checklist before send.
- Message diff and version history.
- Approver identity and timestamp.
- Campaign-level and message-level locks.

### 5. Communication layer

- Email, SMS, and later voice integrations.
- Opt-out handling and suppression lists.
- Send windows and rate limits.
- No direct outbound activation until compliance controls are implemented.

### 6. Audit and compliance layer

- Immutable event log for imports, edits, draft creation, approvals, sends, opt-outs, and appointments.
- Exportable campaign logs.
- Client-provided required disclosures.
- Banned claim library.
- State/product/carrier-specific rule overrides.

### 7. Analytics and reporting layer

- Replies generated.
- Appointments booked.
- No-shows recovered.
- Lead source performance.
- Top-converting buckets and campaigns.
- Time-to-first-touch.
- Agent activity.
- Revenue attribution where the client reports outcomes.

### 8. Page-aware copilot layer

- Reads the active page, selected lead, draft, approval checks, and recent audit events.
- Explains what is happening and recommends next best actions.
- Coaches the agent through sales-call prep and old-lead reactivation.
- Remains advisory and cannot send messages or bypass human approval.

## Initial technical architecture

For the first paid sprint, keep the system simple but shaped like the future platform:

- Static demo prototype for sales calls.
- Manual CSV intake.
- Structured spreadsheet or lightweight database for first clients.
- Human-approved message templates.
- Weekly report generated from tracked outcomes.
- Audit log exported per client.

## Production architecture target

- Frontend: React or Next.js dashboard.
- API: Node/TypeScript service with clear domain modules.
- Database: PostgreSQL for tenants, leads, campaigns, approvals, and events.
- Queue: background jobs for imports, scoring, report generation, and outbound scheduling.
- Object storage: CSV imports, exports, and report artifacts.
- AI gateway: centralized prompt, provider, policy, logging, and cost controls.
- Observability: structured logs, metrics, tracing, and alerting.
- Security: tenant isolation, encryption at rest, secret manager, least-privilege roles, and audit exports.

## Design principle

Do not build enterprise complexity before revenue, but every MVP artifact should map to a production-grade module. This keeps the first version fast while preventing architectural dead ends.
