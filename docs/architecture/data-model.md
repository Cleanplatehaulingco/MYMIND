# Data Model Draft

This draft defines the core objects Revenue Atlas AI will need when the prototype graduates into a multi-tenant product.

## Organization

Represents an agency, agent team, or partner.

Fields:

- `id`
- `name`
- `billing_status`
- `default_timezone`
- `compliance_contact_email`
- `created_at`

## User

Represents an owner, agent, admin, or auditor.

Fields:

- `id`
- `organization_id`
- `name`
- `email`
- `role`
- `license_states`
- `created_at`

## Lead

Represents a consumer/prospect record.

Fields:

- `id`
- `organization_id`
- `assigned_user_id`
- `full_name`
- `email`
- `phone`
- `state`
- `product_interest`
- `source`
- `source_received_at`
- `consent_status`
- `status`
- `score`
- `last_touch_at`
- `next_action`
- `notes`

## Campaign

Represents a structured follow-up workflow.

Fields:

- `id`
- `organization_id`
- `name`
- `product_interest`
- `channel`
- `status`
- `requires_approval`
- `created_by_user_id`

## MessageDraft

Represents an AI-assisted or human-written message draft.

Fields:

- `id`
- `organization_id`
- `lead_id`
- `campaign_id`
- `channel`
- `body`
- `risk_status`
- `approval_status`
- `approved_by_user_id`
- `approved_at`
- `created_at`

## ComplianceRule

Represents approved phrases, banned phrases, required disclosures, or workflow requirements.

Fields:

- `id`
- `organization_id`
- `scope`
- `rule_type`
- `content`
- `severity`
- `active`

## AuditEvent

Represents a durable event record.

Fields:

- `id`
- `organization_id`
- `actor_user_id`
- `entity_type`
- `entity_id`
- `event_type`
- `event_payload`
- `created_at`

## Appointment

Represents an appointment outcome.

Fields:

- `id`
- `organization_id`
- `lead_id`
- `assigned_user_id`
- `scheduled_at`
- `status`
- `outcome`
- `reported_revenue`
- `created_at`

## LeadScoreSnapshot

Represents the explainable score shown to the agent at a point in time.

Fields:

- `id`
- `organization_id`
- `lead_id`
- `score`
- `conversion_bucket`
- `positive_signals`
- `negative_signals`
- `recommended_next_action`
- `created_at`

## IntegrationConnection

Represents a CRM, spreadsheet, lead form, calendar, or communication integration.

Fields:

- `id`
- `organization_id`
- `provider`
- `connection_status`
- `last_sync_at`
- `sync_scope`
- `created_at`

## CopilotSession

Represents a page-aware assistant interaction.

Fields:

- `id`
- `organization_id`
- `user_id`
- `lead_id`
- `page_context`
- `question`
- `response_summary`
- `created_at`
