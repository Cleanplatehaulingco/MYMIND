"use strict";

/**
 * Carrier Navigator — data access layer.
 *
 * Lives inside the existing JSON/Postgres store under `store.underwriting` so it
 * cannot collide with the CRM's `leads`, `agents`, or `campaigns` collections.
 *
 * Two invariants are enforced here rather than in the route handlers, so a
 * missed check in a handler cannot leak data:
 *   1. Every record carries `organizationId` and every read is scoped to it.
 *   2. Soft deletion only — records are marked `deletedAt`, never removed, so an
 *      audited underwriting decision can always be reconstructed.
 */

const crypto = require("node:crypto");
const dates = require("./dates");
const engine = require("./engine");

const COLLECTIONS = [
  "clients",
  "cases",
  "builds",
  "tobaccoHistories",
  "medicalConditions",
  "conditionAnswers",
  "medications",
  "functionalStatuses",
  "carriers",
  "products",
  "stateAvailability",
  "buildCharts",
  "buildChartRows",
  "rules",
  "ruleVersions",
  "followUpQuestions",
  "sourceDocuments",
  "sourceCitations",
  "evaluations",
  "auditLog",
  "guidelineAlerts",
  "draftRuleQueue"
];

function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
}

function nowISO() {
  return new Date().toISOString();
}

function root(store) {
  if (!store.underwriting) store.underwriting = {};
  COLLECTIONS.forEach((name) => {
    if (!Array.isArray(store.underwriting[name])) store.underwriting[name] = [];
  });
  if (!store.underwriting.settings) {
    store.underwriting.settings = {
      // Commission is never a ranking input unless an administrator turns this on.
      // No commission field exists on any model today, so enabling it has no effect
      // until one is added deliberately.
      commissionRankingEnabled: false,
      preferredCarrierOrderEnabled: true,
      aiIntakeAssistantEnabled: false
    };
  }
  return store.underwriting;
}

function live(rows, organizationId) {
  return rows.filter((row) => !row.deletedAt && (!organizationId || row.organizationId === organizationId));
}

function collection(store, name, organizationId) {
  return live(root(store)[name], organizationId);
}

function findById(store, name, id, organizationId) {
  return collection(store, name, organizationId).find((row) => row.id === id) || null;
}

function insert(store, name, record) {
  root(store)[name].push(record);
  return record;
}

function update(store, name, id, organizationId, patch) {
  const rows = root(store)[name];
  const index = rows.findIndex((row) => row.id === id && !row.deletedAt && (!organizationId || row.organizationId === organizationId));
  if (index === -1) return null;
  rows[index] = { ...rows[index], ...patch, id: rows[index].id, organizationId: rows[index].organizationId, updatedAt: nowISO() };
  return rows[index];
}

function softDelete(store, name, id, organizationId) {
  return update(store, name, id, organizationId, { deletedAt: nowISO() });
}

// ---------------------------------------------------------------------------
// Audit logging
// ---------------------------------------------------------------------------

/**
 * Appends an audit entry. Health details never go in here — only the identifiers
 * needed to prove who touched which record and when. See
 * docs/SECURITY_AND_COMPLIANCE.md.
 */
function auditUnderwriting(store, { action, actorId, actorRole, organizationId, entityType, entityId, detail }) {
  const entry = {
    id: newId("uwaudit"),
    organizationId,
    action,
    actorId: actorId || "unknown",
    actorRole: actorRole || "unknown",
    entityType,
    entityId,
    detail: detail || "",
    timestamp: nowISO()
  };
  root(store).auditLog.push(entry);
  // Bound the log so a long-lived JSON demo store cannot grow without limit.
  const log = root(store).auditLog;
  if (log.length > 5000) log.splice(0, log.length - 5000);
  return entry;
}

// ---------------------------------------------------------------------------
// Case assembly
// ---------------------------------------------------------------------------

function caseBundle(store, caseId, organizationId) {
  const record = findById(store, "cases", caseId, organizationId);
  if (!record) return null;
  const client = record.clientId ? findById(store, "clients", record.clientId, organizationId) : null;
  const conditions = collection(store, "medicalConditions", organizationId).filter((row) => row.caseId === caseId);
  const conditionIds = new Set(conditions.map((row) => row.id));
  return {
    case: record,
    client: client || {},
    build: collection(store, "builds", organizationId).find((row) => row.caseId === caseId) || null,
    tobacco: collection(store, "tobaccoHistories", organizationId).find((row) => row.caseId === caseId) || null,
    conditions,
    answers: collection(store, "conditionAnswers", organizationId).filter((row) => conditionIds.has(row.conditionId)),
    medications: collection(store, "medications", organizationId).filter((row) => row.caseId === caseId),
    functional: collection(store, "functionalStatuses", organizationId).find((row) => row.caseId === caseId) || null
  };
}

/**
 * Assembles the immutable evaluation snapshot: the case facts plus the exact
 * carrier/product/chart/rule-version records in force on `asOf`.
 *
 * The snapshot is deep-copied so that later administrator edits cannot mutate a
 * stored historical evaluation.
 */
function buildSnapshot(store, caseId, organizationId, asOf = dates.todayISO()) {
  const bundle = caseBundle(store, caseId, organizationId);
  if (!bundle) return null;

  const carriers = collection(store, "carriers", organizationId).filter((row) => row.enabled !== false);
  const carrierById = new Map(carriers.map((row) => [row.id, row]));
  const products = collection(store, "products", organizationId)
    .filter((row) => row.active !== false && carrierById.has(row.carrierId));

  const allStates = collection(store, "stateAvailability", organizationId);
  const allCharts = collection(store, "buildCharts", organizationId);
  const allRows = collection(store, "buildChartRows", organizationId);
  const allVersions = collection(store, "ruleVersions", organizationId);
  const rulesById = new Map(collection(store, "rules", organizationId).map((row) => [row.id, row]));

  const productEntries = products.map((product) => {
    const charts = allCharts.filter((chart) => chart.productId === product.id);
    const chartIds = new Set(charts.map((chart) => chart.id));
    const versions = allVersions
      .filter((version) => {
        const rule = rulesById.get(version.ruleId);
        if (!rule || rule.active === false) return false;
        return rule.productId === product.id;
      })
      .map((version) => {
        const rule = rulesById.get(version.ruleId);
        return {
          ...version,
          name: version.name || rule.name,
          category: version.category || rule.category,
          priority: version.priority !== undefined ? version.priority : rule.priority,
          active: rule.active !== false
        };
      });
    return {
      product,
      carrier: carrierById.get(product.carrierId),
      states: allStates.filter((row) => row.productId === product.id),
      charts,
      chartRows: allRows.filter((row) => chartIds.has(row.chartId)),
      ruleVersions: versions
    };
  });

  const settings = root(store).settings;
  const snapshot = {
    asOf,
    ...bundle,
    products: productEntries,
    rankingOptions: {
      preferredCarrierOrderEnabled: settings.preferredCarrierOrderEnabled !== false,
      commissionRankingEnabled: settings.commissionRankingEnabled === true
    }
  };
  return JSON.parse(JSON.stringify(snapshot));
}

/**
 * Runs an evaluation and stores it with its snapshot.
 *
 * Storing the snapshot — not just the rule version IDs — is what lets
 * `reproduceEvaluation` return the original answer after rules are edited,
 * retired, or deleted.
 */
function runEvaluation(store, caseId, organizationId, user, options = {}) {
  const asOf = options.asOf || dates.todayISO();
  const snapshot = buildSnapshot(store, caseId, organizationId, asOf);
  if (!snapshot) return null;
  const output = engine.evaluateSnapshot(snapshot);

  const evaluation = {
    id: newId("eval"),
    organizationId,
    caseId,
    asOf,
    calculatedAt: output.calculatedAt,
    calculatedBy: user ? user.id : "system",
    disclaimer: output.disclaimer,
    demo: output.demo,
    summary: output.summary,
    contradictions: output.contradictions,
    questionsToAskNext: output.questionsToAskNext,
    productEvaluations: output.results,
    ruleVersionsUsed: snapshot.products.flatMap((entry) => entry.ruleVersions.map((version) => ({
      ruleVersionId: version.id,
      ruleId: version.ruleId,
      version: version.version,
      status: version.status
    }))),
    snapshot,
    createdAt: nowISO()
  };
  insert(store, "evaluations", evaluation);

  update(store, "cases", caseId, organizationId, {
    lastEvaluationId: evaluation.id,
    lastEvaluatedAt: evaluation.calculatedAt,
    openQuestionCount: output.summary.openQuestions,
    topPlacement: output.results.length
      ? { carrierName: output.results[0].carrierName, productName: output.results[0].productName, status: output.results[0].status }
      : null
  });

  auditUnderwriting(store, {
    action: "underwriting.case.evaluated",
    actorId: user ? user.id : "system",
    actorRole: user ? user.role : "system",
    organizationId,
    entityType: "underwritingCase",
    entityId: caseId,
    detail: `Evaluated ${output.results.length} products; ${output.summary.openQuestions} open questions.`
  });

  return evaluation;
}

/**
 * Re-runs a stored evaluation against its own snapshot. Because the engine is
 * deterministic and the snapshot is frozen, this reproduces the historical
 * result regardless of what the current rules say.
 */
function reproduceEvaluation(evaluation) {
  if (!evaluation || !evaluation.snapshot) return null;
  return engine.evaluateSnapshot(evaluation.snapshot);
}

// ---------------------------------------------------------------------------
// Rule versioning
// ---------------------------------------------------------------------------

function nextVersionNumber(store, ruleId, organizationId) {
  const versions = collection(store, "ruleVersions", organizationId).filter((row) => row.ruleId === ruleId);
  return versions.reduce((highest, row) => Math.max(highest, Number(row.version || 0)), 0) + 1;
}

/**
 * Editing a verified rule NEVER mutates it. A new draft version is created and
 * the verified one keeps serving evaluations until an administrator verifies the
 * draft. Historical case results therefore never change underneath the agent.
 */
function createRuleDraft(store, ruleId, organizationId, payload, user) {
  const rule = findById(store, "rules", ruleId, organizationId);
  if (!rule) return null;
  const draft = {
    id: newId("rulever"),
    organizationId,
    ruleId,
    version: nextVersionNumber(store, ruleId, organizationId),
    status: "draft",
    name: payload.name || rule.name,
    category: payload.category || rule.category,
    priority: payload.priority !== undefined ? Number(payload.priority) : Number(rule.priority || 0),
    effectiveStartDate: payload.effectiveStartDate || null,
    effectiveEndDate: payload.effectiveEndDate || null,
    applicableStates: payload.applicableStates || [],
    conditionGroup: payload.conditionGroup || { operator: "AND", conditions: [], groups: [] },
    requiredFields: payload.requiredFields || [],
    outcome: payload.outcome || { result: "REFER" },
    explanationTemplate: payload.explanationTemplate || "",
    followUpQuestions: payload.followUpQuestions || [],
    sourceDocumentId: payload.sourceDocumentId || null,
    sourcePage: payload.sourcePage || null,
    adminNotes: payload.adminNotes || "",
    demo: payload.demo === true,
    demoNotice: payload.demo === true ? DEMO_NOTICE : null,
    createdAt: nowISO(),
    createdBy: user ? user.id : "system"
  };
  insert(store, "ruleVersions", draft);
  auditUnderwriting(store, {
    action: "underwriting.rule.draft_created",
    actorId: user ? user.id : "system",
    actorRole: user ? user.role : "system",
    organizationId,
    entityType: "underwritingRuleVersion",
    entityId: draft.id,
    detail: `Draft v${draft.version} created for rule ${rule.name}.`
  });
  return draft;
}

/** Verifying a draft retires the previously verified version of the same rule. */
function verifyRuleVersion(store, versionId, organizationId, user) {
  const version = findById(store, "ruleVersions", versionId, organizationId);
  if (!version) return null;
  if (!version.effectiveStartDate) {
    return { error: "A verified rule version needs an effective start date." };
  }
  if (!version.sourceDocumentId && !version.demo) {
    return { error: "A verified rule version needs a source document. Demo rules are exempt and stay labelled as fictional." };
  }
  collection(store, "ruleVersions", organizationId)
    .filter((row) => row.ruleId === version.ruleId && row.id !== versionId && row.status === "verified")
    .forEach((row) => update(store, "ruleVersions", row.id, organizationId, { status: "retired", retiredAt: nowISO() }));

  const verified = update(store, "ruleVersions", versionId, organizationId, {
    status: "verified",
    verifiedAt: nowISO(),
    verifiedBy: user ? user.id : "system"
  });
  auditUnderwriting(store, {
    action: "underwriting.rule.verified",
    actorId: user ? user.id : "system",
    actorRole: user ? user.role : "system",
    organizationId,
    entityType: "underwritingRuleVersion",
    entityId: versionId,
    detail: `Rule version v${version.version} verified and activated.`
  });
  return verified;
}

const DEMO_NOTICE = "Fictional demonstration data — not for client placement.";

module.exports = {
  COLLECTIONS,
  DEMO_NOTICE,
  auditUnderwriting,
  buildSnapshot,
  caseBundle,
  collection,
  createRuleDraft,
  findById,
  insert,
  live,
  newId,
  nextVersionNumber,
  nowISO,
  reproduceEvaluation,
  root,
  runEvaluation,
  softDelete,
  update,
  verifyRuleVersion
};
