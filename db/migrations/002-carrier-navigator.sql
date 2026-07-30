-- ---------------------------------------------------------------------------
-- Carrier Navigator — underwriting placement schema.
--
-- Applied on top of db/schema.sql by `npm run db:migrate`. Idempotent, so it is
-- safe to re-run.
--
-- Design notes that matter for correctness:
--   * Every tenant-owned table carries organization_id and is indexed on it.
--   * Rule content lives in underwriting_rule_versions, never in the parent
--     rule row, so editing a rule creates a new version and historical case
--     results stay reproducible.
--   * case_evaluations stores the full immutable snapshot used to produce a
--     result, which is what lets an old evaluation be reproduced byte-for-byte
--     after guidelines change.
--   * Deletion is soft (deleted_at) so an audited underwriting decision can
--     always be reconstructed.
-- ---------------------------------------------------------------------------

-- --- clients and cases ------------------------------------------------------

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  lead_id TEXT REFERENCES leads(id) ON DELETE SET NULL,
  first_name TEXT,
  last_name TEXT,
  phone TEXT,
  date_of_birth DATE,
  state TEXT,
  sex TEXT,
  demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS underwriting_cases (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
  lead_id TEXT REFERENCES leads(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'in-progress',
  requested_face_amount NUMERIC(12, 2),
  monthly_budget NUMERIC(10, 2),
  -- Records which conditions were explicitly screened. Anything not screened
  -- stays UNKNOWN to the engine rather than being treated as a denial.
  condition_screening JSONB NOT NULL DEFAULT '{"screenedAll": false, "screenedKeys": []}'::jsonb,
  needs_admin_review BOOLEAN NOT NULL DEFAULT false,
  open_question_count INTEGER,
  last_evaluation_id TEXT,
  last_evaluated_at TIMESTAMPTZ,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS client_builds (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL REFERENCES underwriting_cases(id) ON DELETE CASCADE,
  height_feet INTEGER,
  height_inches INTEGER,
  weight_pounds NUMERIC(6, 2),
  recent_unexplained_weight_loss BOOLEAN,
  weight_loss_pounds NUMERIC(6, 2),
  amputation BOOLEAN,
  amputation_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  UNIQUE (case_id)
);

CREATE TABLE IF NOT EXISTS tobacco_histories (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL REFERENCES underwriting_cases(id) ON DELETE CASCADE,
  never_used BOOLEAN,
  products JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_used_date DATE,
  last_used_date_approximate BOOLEAN NOT NULL DEFAULT false,
  frequency TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  UNIQUE (case_id)
);

CREATE TABLE IF NOT EXISTS medical_conditions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL REFERENCES underwriting_cases(id) ON DELETE CASCADE,
  condition_key TEXT NOT NULL,
  -- 'present' | 'historical' | 'none'. Absence of a row means UNKNOWN.
  presence TEXT NOT NULL DEFAULT 'present',
  diagnosis_date DATE,
  last_episode_date DATE,
  last_hospitalization_date DATE,
  treatment TEXT,
  medication TEXT,
  current_status TEXT,
  complications JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  approximate_dates JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  UNIQUE (case_id, condition_key)
);

CREATE TABLE IF NOT EXISTS condition_answers (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  condition_id TEXT NOT NULL REFERENCES medical_conditions(id) ON DELETE CASCADE,
  question_key TEXT NOT NULL,
  value JSONB,
  approximate BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  UNIQUE (condition_id, question_key)
);

CREATE TABLE IF NOT EXISTS medications (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL REFERENCES underwriting_cases(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  dosage TEXT,
  frequency TEXT,
  reason_prescribed TEXT,
  start_date DATE,
  end_date DATE,
  active BOOLEAN NOT NULL DEFAULT true,
  -- A medication name never implies a diagnosis; this flags "ask the client".
  reason_unknown BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS functional_statuses (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL REFERENCES underwriting_cases(id) ON DELETE CASCADE,
  needs_help_bathing BOOLEAN,
  needs_help_dressing BOOLEAN,
  needs_help_eating BOOLEAN,
  needs_help_toileting BOOLEAN,
  needs_help_transferring BOOLEAN,
  needs_help_walking BOOLEAN,
  uses_wheelchair BOOLEAN,
  uses_walker BOOLEAN,
  bedbound BOOLEAN,
  home_healthcare BOOLEAN,
  assisted_living BOOLEAN,
  nursing_home BOOLEAN,
  hospice BOOLEAN,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  UNIQUE (case_id)
);

-- --- carriers, products, and guidelines -------------------------------------

CREATE TABLE IF NOT EXISTS carriers (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  abbreviation TEXT NOT NULL,
  display_name TEXT NOT NULL,
  -- Blank means the legal issuing entity is unconfirmed. The application never
  -- guesses it; the admin UI blocks verification until a human enters it.
  legal_name TEXT NOT NULL DEFAULT '',
  legal_name_needs_confirmation BOOLEAN NOT NULL DEFAULT true,
  logo_url TEXT,
  agent_portal_url TEXT,
  e_application_url TEXT,
  contracting_notes TEXT,
  admin_notes TEXT,
  enabled BOOLEAN NOT NULL DEFAULT true,
  verification_status TEXT NOT NULL DEFAULT 'unverified',
  preferred_order INTEGER,
  demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  UNIQUE (organization_id, abbreviation)
);

CREATE TABLE IF NOT EXISTS carrier_products (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  carrier_id TEXT NOT NULL REFERENCES carriers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  issuing_company TEXT,
  product_type TEXT,
  min_issue_age INTEGER,
  max_issue_age INTEGER,
  min_face_amount NUMERIC(12, 2),
  max_face_amount NUMERIC(12, 2),
  benefit_types JSONB NOT NULL DEFAULT '[]'::jsonb,
  tobacco_classes JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- { lookbackMonths, marijuanaTreatedAs }. A NULL lookback means any recorded
  -- use classifies as tobacco.
  tobacco_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  default_benefit_type TEXT NOT NULL DEFAULT 'LEVEL',
  e_application_url TEXT,
  effective_date DATE,
  expiration_date DATE,
  active BOOLEAN NOT NULL DEFAULT true,
  verification_status TEXT NOT NULL DEFAULT 'unverified',
  demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS product_state_availability (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES carrier_products(id) ON DELETE CASCADE,
  state CHAR(2) NOT NULL,
  available BOOLEAN NOT NULL DEFAULT true,
  verified BOOLEAN NOT NULL DEFAULT false,
  notes TEXT,
  demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  UNIQUE (product_id, state)
);

CREATE TABLE IF NOT EXISTS source_documents (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  carrier_id TEXT NOT NULL REFERENCES carriers(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES carrier_products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  document_type TEXT,
  file_name TEXT,
  publication_date DATE,
  effective_date DATE,
  expiration_date DATE,
  visibility TEXT NOT NULL CHECK (visibility IN ('public', 'agent-only', 'proprietary', 'internal')),
  source_page_references TEXT,
  current BOOLEAN NOT NULL DEFAULT true,
  superseded BOOLEAN NOT NULL DEFAULT false,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_by TEXT,
  reviewed_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS build_charts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES carrier_products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'verified', 'retired')),
  effective_date DATE,
  expiration_date DATE,
  source_document_id TEXT REFERENCES source_documents(id) ON DELETE SET NULL,
  source_page TEXT,
  amputation_adjustment_notes TEXT,
  verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS build_chart_rows (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  chart_id TEXT NOT NULL REFERENCES build_charts(id) ON DELETE CASCADE,
  height_inches INTEGER NOT NULL,
  min_weight NUMERIC(6, 2),
  max_weight NUMERIC(6, 2),
  age_min INTEGER,
  age_max INTEGER,
  sex TEXT NOT NULL DEFAULT 'any',
  tobacco_class TEXT NOT NULL DEFAULT 'any',
  -- Overlapping rows are only permitted when priority explicitly breaks the tie.
  priority INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'verified', 'retired')),
  source_page TEXT,
  demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  CHECK (min_weight IS NULL OR max_weight IS NULL OR min_weight <= max_weight),
  CHECK (age_min IS NULL OR age_max IS NULL OR age_min <= age_max)
);

-- --- rules and versions -----------------------------------------------------

CREATE TABLE IF NOT EXISTS underwriting_rules (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  carrier_id TEXT NOT NULL REFERENCES carriers(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES carrier_products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'medical',
  priority INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);

-- The immutable content of a rule. Editing a verified rule inserts a new draft
-- row here; the verified row is never mutated, so historical case results stand.
CREATE TABLE IF NOT EXISTS underwriting_rule_versions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  rule_id TEXT NOT NULL REFERENCES underwriting_rules(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'verified', 'retired')),
  name TEXT NOT NULL,
  category TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  effective_start_date DATE,
  effective_end_date DATE,
  applicable_states JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- Nested AND/OR condition group; see docs/RULE_AUTHORING.md for the shape.
  condition_group JSONB NOT NULL DEFAULT '{"operator":"AND","conditions":[],"groups":[]}'::jsonb,
  required_fields JSONB NOT NULL DEFAULT '[]'::jsonb,
  outcome JSONB NOT NULL DEFAULT '{"result":"REFER"}'::jsonb,
  explanation_template TEXT,
  follow_up_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_document_id TEXT REFERENCES source_documents(id) ON DELETE SET NULL,
  source_page TEXT,
  admin_notes TEXT,
  demo BOOLEAN NOT NULL DEFAULT false,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  retired_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ,
  UNIQUE (rule_id, version)
);

-- At most one verified version per rule at a time.
CREATE UNIQUE INDEX IF NOT EXISTS idx_rule_versions_single_verified
  ON underwriting_rule_versions(rule_id)
  WHERE status = 'verified' AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS source_citations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES source_documents(id) ON DELETE CASCADE,
  rule_version_id TEXT REFERENCES underwriting_rule_versions(id) ON DELETE CASCADE,
  chart_id TEXT REFERENCES build_charts(id) ON DELETE CASCADE,
  page TEXT,
  excerpt TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

-- Extracted-rule proposals wait here. Nothing here is active; an administrator
-- compares each proposal with its source page and approves it into a DRAFT
-- version, which still requires a separate verification step.
CREATE TABLE IF NOT EXISTS draft_rule_queue (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  carrier_id TEXT REFERENCES carriers(id) ON DELETE CASCADE,
  product_id TEXT REFERENCES carrier_products(id) ON DELETE CASCADE,
  document_id TEXT REFERENCES source_documents(id) ON DELETE SET NULL,
  source_page TEXT,
  source_excerpt TEXT,
  proposed_rule JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  decided_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_rule_id TEXT REFERENCES underwriting_rules(id) ON DELETE SET NULL,
  created_version_id TEXT REFERENCES underwriting_rule_versions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

-- --- evaluations ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS case_evaluations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  case_id TEXT NOT NULL REFERENCES underwriting_cases(id) ON DELETE CASCADE,
  as_of DATE NOT NULL,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  calculated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  disclaimer TEXT NOT NULL,
  demo BOOLEAN NOT NULL DEFAULT false,
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  contradictions JSONB NOT NULL DEFAULT '[]'::jsonb,
  questions_to_ask_next JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- The frozen inputs: case facts plus the exact carrier, product, chart, and
  -- rule-version records in force at evaluation time. Re-running the engine
  -- against this reproduces the historical result exactly.
  snapshot JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS product_evaluations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  evaluation_id TEXT NOT NULL REFERENCES case_evaluations(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  carrier_id TEXT NOT NULL,
  rank INTEGER NOT NULL,
  status TEXT NOT NULL,
  benefit_type TEXT,
  tobacco_class TEXT,
  max_face_amount NUMERIC(12, 2),
  completeness_percent INTEGER,
  missing_information JSONB NOT NULL DEFAULT '[]'::jsonb,
  explanations JSONB NOT NULL DEFAULT '[]'::jsonb,
  checks JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS triggered_rules (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  product_evaluation_id TEXT NOT NULL REFERENCES product_evaluations(id) ON DELETE CASCADE,
  rule_id TEXT NOT NULL,
  rule_version_id TEXT NOT NULL,
  rule_name TEXT NOT NULL,
  result TEXT NOT NULL,
  matched_because TEXT,
  source_document_id TEXT,
  source_page TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS follow_up_questions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  rule_version_id TEXT REFERENCES underwriting_rule_versions(id) ON DELETE CASCADE,
  field TEXT,
  question_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS guideline_alerts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  severity TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  acknowledged_at TIMESTAMPTZ,
  acknowledged_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Separate from audit_events: underwriting access is logged on its own trail and
-- deliberately carries no diagnoses, medications, or free-text health notes.
CREATE TABLE IF NOT EXISTS underwriting_audit_log (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  actor_id TEXT,
  actor_role TEXT,
  entity_type TEXT,
  entity_id TEXT,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- --- indexes ----------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_clients_org_name ON clients(organization_id, last_name, first_name);
CREATE INDEX IF NOT EXISTS idx_clients_org_phone ON clients(organization_id, phone);
CREATE INDEX IF NOT EXISTS idx_cases_org_created ON underwriting_cases(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_org_status ON underwriting_cases(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_cases_org_review ON underwriting_cases(organization_id, needs_admin_review) WHERE needs_admin_review;
CREATE INDEX IF NOT EXISTS idx_conditions_case ON medical_conditions(case_id, condition_key);
CREATE INDEX IF NOT EXISTS idx_medications_case ON medications(case_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_carriers_org ON carriers(organization_id, enabled);
CREATE INDEX IF NOT EXISTS idx_products_org_carrier ON carrier_products(organization_id, carrier_id, active);
CREATE INDEX IF NOT EXISTS idx_state_availability_product ON product_state_availability(product_id, state);
CREATE INDEX IF NOT EXISTS idx_build_charts_product_status ON build_charts(product_id, status, effective_date DESC);
CREATE INDEX IF NOT EXISTS idx_build_chart_rows_lookup ON build_chart_rows(chart_id, height_inches);
CREATE INDEX IF NOT EXISTS idx_rules_org_product ON underwriting_rules(organization_id, product_id, active);
CREATE INDEX IF NOT EXISTS idx_rule_versions_status ON underwriting_rule_versions(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_rule_versions_effective ON underwriting_rule_versions(effective_start_date, effective_end_date);
CREATE INDEX IF NOT EXISTS idx_rule_versions_rule ON underwriting_rule_versions(rule_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_evaluations_case ON case_evaluations(case_id, calculated_at DESC);
CREATE INDEX IF NOT EXISTS idx_product_evaluations_status ON product_evaluations(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_product_evaluations_eval ON product_evaluations(evaluation_id, rank);
CREATE INDEX IF NOT EXISTS idx_documents_org_carrier ON source_documents(organization_id, carrier_id, current);
CREATE INDEX IF NOT EXISTS idx_uw_audit_org_created ON underwriting_audit_log(organization_id, created_at DESC);
