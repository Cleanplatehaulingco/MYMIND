const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function readJSON(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJSON(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function sqlText(value) {
  if (value === undefined || value === null) return "NULL";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlNumber(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? String(number) : "0";
}

function sqlJson(value) {
  return `${sqlText(JSON.stringify(value || {}))}::jsonb`;
}

function sqlTimestamp(value) {
  return value ? `${sqlText(value)}::timestamptz` : "NULL";
}

class JsonStoreAdapter {
  constructor({ seedPath, storePath }) {
    this.provider = "json";
    this.seedPath = seedPath;
    this.storePath = storePath;
  }

  ensure() {
    if (!fs.existsSync(this.storePath)) {
      writeJSON(this.storePath, readJSON(this.seedPath));
    }
  }

  load() {
    this.ensure();
    return readJSON(this.storePath);
  }

  save(store) {
    writeJSON(this.storePath, store);
  }

  reset() {
    const seed = readJSON(this.seedPath);
    this.save(seed);
    return seed;
  }

  status() {
    return {
      provider: this.provider,
      mode: "demo-json",
      durable: false,
      tenantSafe: false,
      path: this.storePath,
      ready: true,
      warning: "JSON storage is for demos and pilots only. Use Postgres before production outreach."
    };
  }
}

class PostgresStoreAdapter {
  constructor({ seedPath, databaseUrl }) {
    this.provider = "postgres";
    this.seedPath = seedPath;
    this.databaseUrl = databaseUrl;
  }

  ensure() {
    if (!this.databaseUrl) throw new Error("DB_PROVIDER=postgres requires DATABASE_URL.");
    const check = this.run("SELECT 1;");
    if (!check.ok) throw new Error(check.error);
  }

  run(sql) {
    if (!this.databaseUrl) return { ok: false, error: "DATABASE_URL is required." };
    const result = spawnSync("psql", [this.databaseUrl, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-c", sql], { encoding: "utf8" });
    if (result.error) {
      return { ok: false, error: `Unable to execute psql: ${result.error.message}` };
    }
    if (result.status !== 0) {
      return { ok: false, error: (result.stderr || result.stdout || `psql exited with ${result.status}`).trim() };
    }
    return { ok: true, stdout: String(result.stdout || "").trim() };
  }

  load() {
    this.ensure();
    const seed = readJSON(this.seedPath);
    const query = `
      SELECT jsonb_build_object(
        'organizations', COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at) FROM organizations o), '[]'::jsonb),
        'users', COALESCE((SELECT jsonb_agg(to_jsonb(u) ORDER BY u.created_at) FROM users u), '[]'::jsonb),
        'leads', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', id, 'organizationId', organization_id, 'assignedAgent', assigned_user_id, 'name', name,
          'phone', phone, 'email', email, 'state', state, 'product', product, 'source', source,
          'status', status, 'score', score, 'consent', consent_status, 'consentText', consent_text,
          'lastTouch', last_touch_at, 'nextAction', next_action, 'notes', notes,
          'annualPremium', annual_premium, 'commissionEstimate', commission_estimate
        ) ORDER BY created_at) FROM leads), '[]'::jsonb),
        'campaigns', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', id, 'organizationId', organization_id, 'name', name, 'segment', segment,
          'status', status, 'complianceStatus', compliance_status, 'projectedPremium', projected_premium
        ) ORDER BY created_at) FROM campaigns), '[]'::jsonb),
        'activeSequences', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', id, 'organizationId', organization_id, 'leadId', lead_id, 'campaignId', campaign_id,
          'playbookId', playbook_id, 'status', status, 'currentStep', current_step,
          'nextDueAt', next_due_at, 'approvalStatus', approval_status, 'history', history
        ) ORDER BY created_at) FROM active_sequences), '[]'::jsonb),
        'tasks', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', id, 'organizationId', organization_id, 'leadId', lead_id, 'sequenceId', sequence_id,
          'ownerUserId', owner_user_id, 'channel', channel, 'title', title, 'status', status,
          'approvalStatus', approval_status, 'dueAt', due_at, 'completedAt', completed_at
        ) ORDER BY created_at) FROM tasks), '[]'::jsonb),
        'messages', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', id, 'organizationId', organization_id, 'leadId', lead_id, 'sequenceId', sequence_id,
          'direction', direction, 'channel', channel, 'status', status, 'text', body,
          'complianceReview', compliance_review, 'blockedReasons', blocked_reasons,
          'approvedBy', approved_by, 'sentAt', sent_at, 'providerSid', provider_sid
        ) ORDER BY created_at) FROM messages), '[]'::jsonb),
        'calls', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.started_at) FROM calls c), '[]'::jsonb),
        'appointments', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', id, 'organizationId', organization_id, 'leadId', lead_id, 'userId', user_id,
          'status', status, 'startsAt', starts_at, 'label', label
        ) ORDER BY created_at) FROM appointments), '[]'::jsonb),
        'suppressionEntries', COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at) FROM suppression_entries s), '[]'::jsonb),
        'auditEvents', COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'id', id, 'organizationId', organization_id, 'leadId', lead_id, 'actor', actor_user_id,
          'action', action, 'message', detail, 'metadata', metadata, 'timestamp', created_at
        ) ORDER BY created_at) FROM audit_events), '[]'::jsonb)
      )::text;
    `;
    const result = this.run(query);
    if (!result.ok) throw new Error(result.error);
    const databaseStore = result.stdout ? JSON.parse(result.stdout) : {};
    return { ...seed, ...databaseStore };
  }

  save(store) {
    this.ensure();
    const sql = this.serializeStore(store);
    const result = this.run(sql);
    if (!result.ok) throw new Error(result.error);
  }

  reset() {
    const seed = readJSON(this.seedPath);
    this.save(seed);
    return seed;
  }

  serializeStore(store) {
    const orgs = store.organizations?.length ? store.organizations : [{ id: store.agency?.id || "org-demo", name: store.agency?.name || "Demo Agency", status: "active" }];
    const users = store.users || [];
    const leads = store.leads || [];
    const campaigns = store.campaigns || [];
    const sequences = store.activeSequences || [];
    const tasks = store.tasks || [];
    const messages = store.messages || [];
    const calls = store.calls || [];
    const appointments = store.appointments || [];
    const suppressions = store.suppressionEntries || store.suppressions || [];
    const auditEvents = store.auditEvents || [];
    const values = [];

    values.push("BEGIN");
    values.push("DELETE FROM audit_events; DELETE FROM suppression_entries; DELETE FROM appointments; DELETE FROM calls; DELETE FROM messages; DELETE FROM tasks; DELETE FROM active_sequences; DELETE FROM campaigns; DELETE FROM leads; DELETE FROM users; DELETE FROM organizations;");

    for (const org of orgs) {
      values.push(`INSERT INTO organizations (id, name, status) VALUES (${sqlText(org.id || "org-demo")}, ${sqlText(org.name || "Demo Agency")}, ${sqlText(org.status || "active")});`);
    }
    for (const user of users) {
      values.push(`INSERT INTO users (id, organization_id, name, email, role, status) VALUES (${sqlText(user.id)}, ${sqlText(user.organizationId || user.organization_id || orgs[0].id)}, ${sqlText(user.name)}, ${sqlText(user.email || "")}, ${sqlText(user.role || "agent")}, ${sqlText(user.status || "active")});`);
    }
    for (const lead of leads) {
      values.push(`INSERT INTO leads (id, organization_id, assigned_user_id, name, phone, email, state, product, source, status, score, consent_status, consent_text, last_touch_at, next_action, notes, annual_premium, commission_estimate) VALUES (${sqlText(lead.id)}, ${sqlText(lead.organizationId || lead.organization_id || orgs[0].id)}, ${sqlText(lead.assignedAgent || lead.assignedUserId || lead.assigned_user_id || null)}, ${sqlText(lead.name)}, ${sqlText(lead.phone || "")}, ${sqlText(lead.email || "")}, ${sqlText(lead.state || "")}, ${sqlText(lead.product || "")}, ${sqlText(lead.source || "")}, ${sqlText(lead.status || "New")}, ${sqlNumber(lead.score)}, ${sqlText(lead.consent || lead.consentStatus || "Needs review")}, ${sqlText(lead.consentText || "")}, ${sqlTimestamp(lead.lastTouch || lead.lastTouchAt)}, ${sqlText(lead.nextAction || "")}, ${sqlText(lead.notes || "")}, ${sqlNumber(lead.annualPremium)}, ${sqlNumber(lead.commissionEstimate)});`);
    }
    for (const campaign of campaigns) {
      values.push(`INSERT INTO campaigns (id, organization_id, name, segment, status, compliance_status, projected_premium) VALUES (${sqlText(campaign.id)}, ${sqlText(campaign.organizationId || orgs[0].id)}, ${sqlText(campaign.name)}, ${sqlText(campaign.segment || "")}, ${sqlText(campaign.status || "Draft")}, ${sqlText(campaign.complianceStatus || "Draft - needs approval")}, ${sqlNumber(campaign.projectedPremium)});`);
    }
    for (const sequence of sequences) {
      values.push(`INSERT INTO active_sequences (id, organization_id, lead_id, campaign_id, playbook_id, status, current_step, next_due_at, approval_status, history) VALUES (${sqlText(sequence.id)}, ${sqlText(sequence.organizationId || orgs[0].id)}, ${sqlText(sequence.leadId)}, ${sqlText(sequence.campaignId || null)}, ${sqlText(sequence.playbookId || "manual")}, ${sqlText(sequence.status || "Needs approval")}, ${sqlNumber(sequence.currentStep)}, ${sqlTimestamp(sequence.nextDueAt)}, ${sqlText(sequence.approvalStatus || "Needs approval")}, ${sqlJson(sequence.history || [])});`);
    }
    for (const task of tasks) {
      values.push(`INSERT INTO tasks (id, organization_id, lead_id, sequence_id, owner_user_id, channel, title, status, approval_status, due_at, completed_at) VALUES (${sqlText(task.id)}, ${sqlText(task.organizationId || orgs[0].id)}, ${sqlText(task.leadId || null)}, ${sqlText(task.sequenceId || null)}, ${sqlText(task.ownerUserId || task.owner || null)}, ${sqlText(task.channel || "Call")}, ${sqlText(task.title || task.action || "Follow up")}, ${sqlText(task.status || "Due")}, ${sqlText(task.approvalStatus || "Needs licensed review")}, ${sqlTimestamp(task.dueAt || task.due)}, ${sqlTimestamp(task.completedAt)});`);
    }
    for (const message of messages) {
      values.push(`INSERT INTO messages (id, organization_id, lead_id, sequence_id, direction, channel, status, body, compliance_review, blocked_reasons, approved_by, sent_at, provider_sid) VALUES (${sqlText(message.id)}, ${sqlText(message.organizationId || orgs[0].id)}, ${sqlText(message.leadId || null)}, ${sqlText(message.sequenceId || null)}, ${sqlText(message.direction || "outbound")}, ${sqlText(message.channel || "SMS")}, ${sqlText(message.status || "Draft")}, ${sqlText(message.body || message.text || "")}, ${sqlJson(message.complianceReview || {})}, ${sqlJson(message.blockedReasons || [])}, ${sqlText(message.approvedBy || null)}, ${sqlTimestamp(message.sentAt)}, ${sqlText(message.providerSid || null)});`);
    }
    for (const call of calls) {
      values.push(`INSERT INTO calls (id, organization_id, lead_id, user_id, phone, status, outcome, notes, provider_sid, started_at, completed_at) VALUES (${sqlText(call.id)}, ${sqlText(call.organizationId || orgs[0].id)}, ${sqlText(call.leadId || null)}, ${sqlText(call.userId || call.actor || null)}, ${sqlText(call.phone || "")}, ${sqlText(call.status || "Logged")}, ${sqlText(call.outcome || "")}, ${sqlText(call.notes || "")}, ${sqlText(call.providerSid || null)}, ${sqlTimestamp(call.startedAt || call.timestamp || new Date().toISOString())}, ${sqlTimestamp(call.completedAt)});`);
    }
    for (const appointment of appointments) {
      values.push(`INSERT INTO appointments (id, organization_id, lead_id, user_id, status, starts_at, label) VALUES (${sqlText(appointment.id)}, ${sqlText(appointment.organizationId || orgs[0].id)}, ${sqlText(appointment.leadId || null)}, ${sqlText(appointment.userId || appointment.agentId || null)}, ${sqlText(appointment.status || "Booked")}, ${sqlTimestamp(appointment.startsAt || appointment.time)}, ${sqlText(appointment.label || appointment.title || "Life insurance review")});`);
    }
    for (const entry of suppressions) {
      values.push(`INSERT INTO suppression_entries (id, organization_id, lead_id, value, channel, reason) VALUES (${sqlText(entry.id)}, ${sqlText(entry.organizationId || orgs[0].id)}, ${sqlText(entry.leadId || null)}, ${sqlText(entry.value || entry.phone || entry.email)}, ${sqlText(entry.channel || "SMS")}, ${sqlText(entry.reason || "suppressed")});`);
    }
    for (const event of auditEvents) {
      values.push(`INSERT INTO audit_events (id, organization_id, lead_id, actor_user_id, action, detail, metadata, created_at) VALUES (${sqlText(event.id)}, ${sqlText(event.organizationId || orgs[0].id)}, ${sqlText(event.leadId || null)}, ${sqlText(event.actor || event.actorUserId || null)}, ${sqlText(event.action)}, ${sqlText(event.message || event.detail || "")}, ${sqlJson(event.metadata || {})}, ${sqlTimestamp(event.timestamp || event.createdAt || new Date().toISOString())});`);
    }
    values.push("COMMIT");
    return values.join("\n");
  }

  status() {
    return {
      provider: this.provider,
      mode: "postgres-psql-adapter",
      durable: true,
      tenantSafe: true,
      ready: Boolean(this.databaseUrl),
      hasDatabaseUrl: Boolean(this.databaseUrl),
      warning: "Postgres adapter can load/save core store collections through psql. Use staging validation before live outreach."
    };
  }
}

function createStorage({ provider, seedPath, storePath, databaseUrl }) {
  const normalized = String(provider || "json").toLowerCase();
  if (normalized === "postgres") return new PostgresStoreAdapter({ seedPath, databaseUrl });
  return new JsonStoreAdapter({ seedPath, storePath });
}

module.exports = { createStorage, readJSON, writeJSON };
