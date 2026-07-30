"use strict";

/**
 * Carrier Navigator — HTTP API.
 *
 * Mounted by server/index.js AFTER the shared authentication gate, so every
 * handler here already has an authenticated user. Three things are enforced on
 * top of that:
 *   - organization scoping on every read and write (never trust a body's orgId)
 *   - role gates: agents may run cases, only admins/owners may change guidelines
 *   - audit entries for every case view, case change, and rule change
 */

const store = require("./store");
const engine = require("./engine");
const csv = require("./csv");
const dates = require("./dates");
const aiAssistant = require("./ai-assistant");
const buildChartLib = require("./build-charts");
const { seedDemoData } = require("./seed");
const { CONDITIONS, FUNCTIONAL_FIELDS, TOBACCO_PRODUCTS, searchConditions, CONDITION_BY_KEY } = require("./conditions");
const { ValidationError, createValidator, redactForLog } = require("./validate");

const ADMIN_ROLES = new Set(["admin", "owner", "manager"]);
const CASE_ROLES = new Set(["admin", "owner", "manager", "agent"]);

// ---------------------------------------------------------------------------
// Rate limiting
// ---------------------------------------------------------------------------

/**
 * In-memory fixed-window limiter for expensive or sensitive endpoints.
 * Single-process only — documented in docs/SECURITY_AND_COMPLIANCE.md as
 * needing a shared store before running more than one instance.
 */
const rateBuckets = new Map();

function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1 };
  }
  if (bucket.count >= limit) {
    return { allowed: false, remaining: 0, retryAfterSeconds: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  bucket.count += 1;
  return { allowed: true, remaining: limit - bucket.count };
}

// Keeps the limiter from growing unbounded in a long-lived process.
setInterval(() => {
  const now = Date.now();
  rateBuckets.forEach((bucket, key) => {
    if (now > bucket.resetAt) rateBuckets.delete(key);
  });
}, 60_000).unref();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function orgOf(user) {
  return user.organizationId || "org-demo";
}

function isAdmin(user) {
  return ADMIN_ROLES.has(user.role);
}

function ensureSeeded(storeData, organizationId) {
  const carriers = store.collection(storeData, "carriers", organizationId);
  if (!carriers.length) seedDemoData(storeData, organizationId);
}

function clientLabel(client) {
  if (!client) return "Unknown client";
  return `${client.firstName || ""} ${client.lastName || ""}`.trim() || "Unnamed client";
}

/** Case summary for lists. Carries no diagnoses — only counts and status. */
function caseSummary(storeData, record, organizationId) {
  const client = record.clientId ? store.findById(storeData, "clients", record.clientId, organizationId) : null;
  const conditionCount = store.collection(storeData, "medicalConditions", organizationId)
    .filter((row) => row.caseId === record.id && row.presence !== "none").length;
  return {
    id: record.id,
    status: record.status,
    clientId: record.clientId,
    clientName: clientLabel(client),
    clientPhone: client ? client.phone : "",
    state: client ? client.state : "",
    age: client ? dates.ageOn(client.dateOfBirth, dates.todayISO()) : null,
    requestedFaceAmount: record.requestedFaceAmount,
    monthlyBudget: record.monthlyBudget,
    conditionCount,
    openQuestionCount: record.openQuestionCount === undefined ? null : record.openQuestionCount,
    topPlacement: record.topPlacement || null,
    lastEvaluatedAt: record.lastEvaluatedAt || null,
    needsAdminReview: record.needsAdminReview === true,
    demo: record.demo === true,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

function sendValidationError(sendJSON, res, error) {
  if (error instanceof ValidationError) {
    sendJSON(res, 422, { error: "Validation failed", issues: error.issues });
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Case writes
// ---------------------------------------------------------------------------

function upsertChild(storeData, collectionName, caseId, organizationId, payload, idPrefix) {
  const existing = store.collection(storeData, collectionName, organizationId).find((row) => row.caseId === caseId);
  if (existing) return store.update(storeData, collectionName, existing.id, organizationId, payload);
  return store.insert(storeData, collectionName, {
    id: store.newId(idPrefix),
    organizationId,
    caseId,
    ...payload,
    createdAt: store.nowISO()
  });
}

function validateClientPayload(body) {
  return createValidator(body)
    .string("firstName", { max: 80 })
    .string("lastName", { max: 80 })
    .string("phone", { max: 40 })
    .date("dateOfBirth")
    .state("state")
    .enum("sex", ["male", "female", "unspecified"])
    .string("leadId", { max: 80 })
    .result();
}

function validateBuildPayload(body) {
  return createValidator(body)
    .number("heightFeet", { min: 0, max: 8, integer: true })
    .number("heightInches", { min: 0, max: 11, integer: true })
    .number("weightPounds", { min: 1, max: 1200 })
    .boolean("recentUnexplainedWeightLoss")
    .number("weightLossPounds", { min: 0, max: 500 })
    .boolean("amputation")
    .string("amputationNote", { max: 500 })
    .result();
}

function validateConditionPayload(body) {
  const payload = createValidator(body)
    .string("conditionKey", { required: true, max: 60 })
    .enum("presence", ["present", "historical", "none"], { required: true })
    .date("diagnosisDate")
    .date("lastEpisodeDate")
    .date("lastHospitalizationDate")
    .string("treatment", { max: 500 })
    .string("medication", { max: 300 })
    .string("currentStatus", { max: 80 })
    .array("complications", { maxLength: 30 })
    .string("notes", { max: 2000 })
    .object("approximateDates")
    .result();
  if (!CONDITION_BY_KEY.has(payload.conditionKey)) {
    throw new ValidationError([{ field: "conditionKey", message: `Unknown condition "${payload.conditionKey}".` }]);
  }
  return payload;
}

// ---------------------------------------------------------------------------
// Route table
// ---------------------------------------------------------------------------

/**
 * @param {object} context { req, res, url, user, storeData, saveStore, sendJSON, sendText, parseBody }
 * @returns {boolean} true when the request was handled
 */
function routeUnderwriting(context) {
  const { req, res, url, user, storeData, saveStore, sendJSON, parseBody } = context;
  const path = url.pathname;
  if (!path.startsWith("/api/underwriting") && !path.startsWith("/api/admin/")) return false;

  const organizationId = orgOf(user);
  ensureSeeded(storeData, organizationId);

  const method = req.method;
  const match = (pattern) => {
    const regex = new RegExp(`^${pattern}$`);
    return regex.exec(path);
  };

  const requireCaseRole = () => {
    if (!CASE_ROLES.has(user.role)) {
      sendJSON(res, 403, { error: "This role cannot access underwriting cases." });
      return false;
    }
    return true;
  };
  const requireAdmin = () => {
    if (!isAdmin(user)) {
      sendJSON(res, 403, { error: "Administrator access is required to change carrier guidelines." });
      return false;
    }
    return true;
  };

  const withBody = (handler) => {
    parseBody(req)
      .then((body) => handler(body))
      .catch((error) => {
        if (sendValidationError(sendJSON, res, error)) return;
        // Bodies can contain health information, so only a redacted shape is logged.
        console.error("[underwriting] request failed", { path, issue: error.message, body: redactForLog({}) });
        sendJSON(res, 400, { error: error.message });
      });
  };

  // === Reference data ======================================================

  if (method === "GET" && path === "/api/underwriting/bootstrap") {
    const data = store.root(storeData);
    sendJSON(res, 200, {
      disclaimer: engine.PLACEMENT_DISCLAIMER,
      demoNotice: store.DEMO_NOTICE,
      conditions: CONDITIONS,
      functionalFields: FUNCTIONAL_FIELDS,
      tobaccoProducts: TOBACCO_PRODUCTS,
      results: engine.RESULTS,
      resultLabels: engine.RESULT_LABELS,
      resultColors: engine.RESULT_COLORS,
      settings: data.settings,
      aiAssistant: { enabled: aiAssistant.isEnabled(storeData), boundaries: aiAssistant.ASSISTANT_CAPABILITIES },
      role: user.role,
      isAdmin: isAdmin(user)
    });
    return true;
  }

  if (method === "GET" && path === "/api/underwriting/conditions") {
    sendJSON(res, 200, { conditions: searchConditions(url.searchParams.get("query") || "") });
    return true;
  }

  const templateMatch = match("/api/underwriting/templates/([a-zA-Z]+)");
  if (method === "GET" && templateMatch) {
    const template = csv.renderTemplate(templateMatch[1]);
    if (!template) {
      sendJSON(res, 404, { error: `No CSV template named "${templateMatch[1]}".` });
      return true;
    }
    res.writeHead(200, {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${template.filename}"`,
      "cache-control": "no-store"
    });
    res.end(template.csv);
    return true;
  }

  // === Dashboard ===========================================================

  if (method === "GET" && path === "/api/underwriting/dashboard") {
    if (!requireCaseRole()) return true;
    const cases = store.collection(storeData, "cases", organizationId);
    const summaries = cases.map((record) => caseSummary(storeData, record, organizationId));
    const sorted = [...summaries].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    sendJSON(res, 200, {
      disclaimer: engine.PLACEMENT_DISCLAIMER,
      demoNotice: store.DEMO_NOTICE,
      recentCases: sorted.slice(0, 25),
      casesWithMissingInformation: sorted.filter((item) => Number(item.openQuestionCount) > 0),
      casesNeedingAdminReview: sorted.filter((item) => item.needsAdminReview),
      guidelineAlerts: store.collection(storeData, "guidelineAlerts", organizationId).filter((alert) => !alert.acknowledgedAt),
      counts: {
        total: summaries.length,
        missingInformation: summaries.filter((item) => Number(item.openQuestionCount) > 0).length,
        needingReview: summaries.filter((item) => item.needsAdminReview).length,
        evaluated: summaries.filter((item) => item.lastEvaluatedAt).length
      }
    });
    return true;
  }

  // Search is POST so client names and phone numbers never appear in a URL or
  // an access log. No medical field is searchable by design.
  if (method === "POST" && path === "/api/underwriting/search") {
    if (!requireCaseRole()) return true;
    withBody((body) => {
      const query = String(body.query || "").trim().toLowerCase();
      if (!query) {
        sendJSON(res, 200, { results: [] });
        return;
      }
      const carriers = store.collection(storeData, "carriers", organizationId);
      const products = store.collection(storeData, "products", organizationId);
      const matchingCarrierIds = new Set(carriers
        .filter((carrier) => `${carrier.displayName} ${carrier.abbreviation}`.toLowerCase().includes(query))
        .map((carrier) => carrier.id));
      const matchingProductIds = new Set(products
        .filter((product) => matchingCarrierIds.has(product.carrierId) || String(product.name).toLowerCase().includes(query))
        .map((product) => product.id));

      const digits = query.replace(/\D/g, "");
      const results = store.collection(storeData, "cases", organizationId)
        .map((record) => ({ record, summary: caseSummary(storeData, record, organizationId) }))
        .filter(({ record, summary }) => {
          if (summary.id.toLowerCase().includes(query)) return true;
          if (summary.clientName.toLowerCase().includes(query)) return true;
          if (digits && String(summary.clientPhone).replace(/\D/g, "").includes(digits)) return true;
          if (summary.topPlacement && `${summary.topPlacement.carrierName} ${summary.topPlacement.productName}`.toLowerCase().includes(query)) return true;
          // Fall back to matching any carrier or product in the stored evaluation.
          const evaluation = record.lastEvaluationId
            ? store.findById(storeData, "evaluations", record.lastEvaluationId, organizationId)
            : null;
          if (evaluation) {
            return evaluation.productEvaluations.some((item) => matchingProductIds.has(item.productId));
          }
          return false;
        })
        .map((entry) => entry.summary);
      sendJSON(res, 200, { results });
    });
    return true;
  }

  // === Cases ===============================================================

  if (method === "POST" && path === "/api/underwriting/cases") {
    if (!requireCaseRole()) return true;
    withBody((body) => {
      const clientPayload = validateClientPayload(body.client || {});
      const casePayload = createValidator(body)
        .number("requestedFaceAmount", { min: 0, max: 100_000_000 })
        .number("monthlyBudget", { min: 0, max: 1_000_000 })
        .string("leadId", { max: 80 })
        .result();

      let clientId = body.clientId;
      if (clientId) {
        const existing = store.findById(storeData, "clients", clientId, organizationId);
        if (!existing) {
          sendJSON(res, 404, { error: "Client not found." });
          return;
        }
        store.update(storeData, "clients", clientId, organizationId, clientPayload);
      } else {
        const client = store.insert(storeData, "clients", {
          id: store.newId("client"),
          organizationId,
          leadId: casePayload.leadId || null,
          ...clientPayload,
          createdAt: store.nowISO()
        });
        clientId = client.id;
      }

      const record = store.insert(storeData, "cases", {
        id: store.newId("case"),
        organizationId,
        clientId,
        leadId: casePayload.leadId || null,
        status: "in-progress",
        requestedFaceAmount: casePayload.requestedFaceAmount === undefined ? null : casePayload.requestedFaceAmount,
        monthlyBudget: casePayload.monthlyBudget === undefined ? null : casePayload.monthlyBudget,
        conditionScreening: { screenedAll: false, screenedKeys: [] },
        createdBy: user.id,
        createdAt: store.nowISO(),
        updatedAt: store.nowISO()
      });

      store.auditUnderwriting(storeData, {
        action: "underwriting.case.created",
        actorId: user.id,
        actorRole: user.role,
        organizationId,
        entityType: "underwritingCase",
        entityId: record.id,
        detail: "Case created."
      });
      saveStore(storeData);
      sendJSON(res, 201, { case: record, clientId });
    });
    return true;
  }

  const caseMatch = match("/api/underwriting/cases/([^/]+)");
  if (caseMatch) {
    const caseId = decodeURIComponent(caseMatch[1]);
    if (!requireCaseRole()) return true;
    const bundle = store.caseBundle(storeData, caseId, organizationId);
    if (!bundle) {
      sendJSON(res, 404, { error: "Case not found." });
      return true;
    }

    if (method === "GET") {
      store.auditUnderwriting(storeData, {
        action: "underwriting.case.viewed",
        actorId: user.id,
        actorRole: user.role,
        organizationId,
        entityType: "underwritingCase",
        entityId: caseId,
        detail: "Case opened."
      });
      saveStore(storeData);
      const evaluation = bundle.case.lastEvaluationId
        ? store.findById(storeData, "evaluations", bundle.case.lastEvaluationId, organizationId)
        : null;
      sendJSON(res, 200, {
        ...bundle,
        disclaimer: engine.PLACEMENT_DISCLAIMER,
        evaluation: evaluation
          ? { ...evaluation, snapshot: undefined }
          : null
      });
      return true;
    }

    if (method === "PATCH") {
      withBody((body) => {
        if (body.case) {
          const casePayload = createValidator(body.case)
            .number("requestedFaceAmount", { min: 0, max: 100_000_000 })
            .number("monthlyBudget", { min: 0, max: 1_000_000 })
            .enum("status", ["in-progress", "ready", "submitted", "closed"])
            .string("leadId", { max: 80 })
            .boolean("needsAdminReview")
            .object("conditionScreening")
            .result();
          store.update(storeData, "cases", caseId, organizationId, casePayload);
        }
        if (body.client && bundle.case.clientId) {
          store.update(storeData, "clients", bundle.case.clientId, organizationId, validateClientPayload(body.client));
        }
        if (body.build) upsertChild(storeData, "builds", caseId, organizationId, validateBuildPayload(body.build), "build");
        if (body.tobacco) {
          const tobaccoPayload = createValidator(body.tobacco)
            .boolean("neverUsed")
            .object("products")
            .date("lastUsedDate")
            .boolean("lastUsedDateApproximate")
            .string("frequency", { max: 200 })
            .result();
          upsertChild(storeData, "tobaccoHistories", caseId, organizationId, tobaccoPayload, "tobacco");
        }
        if (body.functional) {
          const validator = createValidator(body.functional);
          FUNCTIONAL_FIELDS.forEach((field) => validator.boolean(field.key));
          upsertChild(storeData, "functionalStatuses", caseId, organizationId, validator.result(), "func");
        }

        store.auditUnderwriting(storeData, {
          action: "underwriting.case.updated",
          actorId: user.id,
          actorRole: user.role,
          organizationId,
          entityType: "underwritingCase",
          entityId: caseId,
          detail: `Updated sections: ${Object.keys(body).join(", ") || "none"}.`
        });
        saveStore(storeData);
        sendJSON(res, 200, store.caseBundle(storeData, caseId, organizationId));
      });
      return true;
    }

    if (method === "DELETE") {
      store.softDelete(storeData, "cases", caseId, organizationId);
      store.auditUnderwriting(storeData, {
        action: "underwriting.case.deleted",
        actorId: user.id,
        actorRole: user.role,
        organizationId,
        entityType: "underwritingCase",
        entityId: caseId,
        detail: "Case soft-deleted; the record is retained for audit."
      });
      saveStore(storeData);
      sendJSON(res, 200, { ok: true, softDeleted: true });
      return true;
    }
  }

  // --- case sub-resources ---------------------------------------------------

  const conditionsMatch = match("/api/underwriting/cases/([^/]+)/conditions");
  if (method === "POST" && conditionsMatch) {
    if (!requireCaseRole()) return true;
    const caseId = decodeURIComponent(conditionsMatch[1]);
    if (!store.findById(storeData, "cases", caseId, organizationId)) {
      sendJSON(res, 404, { error: "Case not found." });
      return true;
    }
    withBody((body) => {
      const payload = validateConditionPayload(body);
      const existing = store.collection(storeData, "medicalConditions", organizationId)
        .find((row) => row.caseId === caseId && row.conditionKey === payload.conditionKey);
      const record = existing
        ? store.update(storeData, "medicalConditions", existing.id, organizationId, payload)
        : store.insert(storeData, "medicalConditions", {
          id: store.newId("cond"),
          organizationId,
          caseId,
          ...payload,
          createdAt: store.nowISO()
        });

      // Structured follow-up answers arrive with the condition.
      if (body.answers && typeof body.answers === "object") {
        Object.keys(body.answers).forEach((questionKey) => {
          const value = body.answers[questionKey];
          const existingAnswer = store.collection(storeData, "conditionAnswers", organizationId)
            .find((row) => row.conditionId === record.id && row.questionKey === questionKey);
          if (value === null || value === "") {
            if (existingAnswer) store.softDelete(storeData, "conditionAnswers", existingAnswer.id, organizationId);
            return;
          }
          if (existingAnswer) store.update(storeData, "conditionAnswers", existingAnswer.id, organizationId, { value });
          else {
            store.insert(storeData, "conditionAnswers", {
              id: store.newId("ans"),
              organizationId,
              conditionId: record.id,
              questionKey,
              value,
              createdAt: store.nowISO()
            });
          }
        });
      }

      store.auditUnderwriting(storeData, {
        action: "underwriting.case.condition_updated",
        actorId: user.id,
        actorRole: user.role,
        organizationId,
        entityType: "underwritingCase",
        entityId: caseId,
        detail: "A structured medical condition entry was added or updated."
      });
      saveStore(storeData);
      sendJSON(res, 200, store.caseBundle(storeData, caseId, organizationId));
    });
    return true;
  }

  const conditionDeleteMatch = match("/api/underwriting/cases/([^/]+)/conditions/([^/]+)");
  if (method === "DELETE" && conditionDeleteMatch) {
    if (!requireCaseRole()) return true;
    const [, rawCaseId, rawConditionId] = conditionDeleteMatch;
    const caseId = decodeURIComponent(rawCaseId);
    store.softDelete(storeData, "medicalConditions", decodeURIComponent(rawConditionId), organizationId);
    store.auditUnderwriting(storeData, {
      action: "underwriting.case.condition_removed",
      actorId: user.id,
      actorRole: user.role,
      organizationId,
      entityType: "underwritingCase",
      entityId: caseId,
      detail: "A structured medical condition entry was removed."
    });
    saveStore(storeData);
    sendJSON(res, 200, store.caseBundle(storeData, caseId, organizationId));
    return true;
  }

  // Answering one missing question from the results page.
  const answerMatch = match("/api/underwriting/cases/([^/]+)/answer");
  if (method === "POST" && answerMatch) {
    if (!requireCaseRole()) return true;
    const caseId = decodeURIComponent(answerMatch[1]);
    if (!store.findById(storeData, "cases", caseId, organizationId)) {
      sendJSON(res, 404, { error: "Case not found." });
      return true;
    }
    withBody((body) => {
      const payload = createValidator(body).string("field", { required: true, max: 200 }).result();
      const applied = applyFactAnswer(storeData, caseId, organizationId, payload.field, body.value);
      if (applied.error) {
        sendJSON(res, 400, { error: applied.error });
        return;
      }
      store.auditUnderwriting(storeData, {
        action: "underwriting.case.answer_recorded",
        actorId: user.id,
        actorRole: user.role,
        organizationId,
        entityType: "underwritingCase",
        entityId: caseId,
        detail: `Answer recorded for ${payload.field}.`
      });
      // Recalculate immediately so the agent sees updated rankings without a
      // second round trip while still on the phone.
      const evaluation = store.runEvaluation(storeData, caseId, organizationId, user);
      saveStore(storeData);
      sendJSON(res, 200, {
        bundle: store.caseBundle(storeData, caseId, organizationId),
        evaluation: { ...evaluation, snapshot: undefined }
      });
    });
    return true;
  }

  const medicationsMatch = match("/api/underwriting/cases/([^/]+)/medications");
  if (method === "POST" && medicationsMatch) {
    if (!requireCaseRole()) return true;
    const caseId = decodeURIComponent(medicationsMatch[1]);
    withBody((body) => {
      const payload = createValidator(body)
        .string("name", { required: true, max: 160 })
        .string("dosage", { max: 80 })
        .string("frequency", { max: 80 })
        .string("reasonPrescribed", { max: 200 })
        .date("startDate")
        .date("endDate")
        .boolean("active")
        .boolean("reasonUnknown")
        .result();
      const record = store.insert(storeData, "medications", {
        id: store.newId("med"),
        organizationId,
        caseId,
        active: payload.active === undefined ? true : payload.active,
        reasonUnknown: payload.reasonUnknown === true,
        ...payload,
        createdAt: store.nowISO()
      });
      saveStore(storeData);
      // A medication name never implies a diagnosis. When the reason is unknown
      // the agent gets a question instead of an inferred condition.
      sendJSON(res, 201, {
        medication: record,
        followUpQuestion: record.reasonUnknown || !record.reasonPrescribed
          ? `This medication can be prescribed for multiple reasons. What condition was ${record.name} prescribed for?`
          : null
      });
    });
    return true;
  }

  const medicationDeleteMatch = match("/api/underwriting/cases/([^/]+)/medications/([^/]+)");
  if (method === "DELETE" && medicationDeleteMatch) {
    if (!requireCaseRole()) return true;
    store.softDelete(storeData, "medications", decodeURIComponent(medicationDeleteMatch[2]), organizationId);
    saveStore(storeData);
    sendJSON(res, 200, store.caseBundle(storeData, decodeURIComponent(medicationDeleteMatch[1]), organizationId));
    return true;
  }

  // === Evaluation ==========================================================

  const evaluateMatch = match("/api/underwriting/cases/([^/]+)/evaluate");
  if (method === "POST" && evaluateMatch) {
    if (!requireCaseRole()) return true;
    const caseId = decodeURIComponent(evaluateMatch[1]);
    const limit = rateLimit(`evaluate:${user.id}`, 120, 60_000);
    if (!limit.allowed) {
      sendJSON(res, 429, { error: "Too many evaluations. Try again shortly.", retryAfterSeconds: limit.retryAfterSeconds });
      return true;
    }
    withBody((body) => {
      const asOf = body.asOf && /^\d{4}-\d{2}-\d{2}$/.test(body.asOf) ? body.asOf : dates.todayISO();
      const evaluation = store.runEvaluation(storeData, caseId, organizationId, user, { asOf });
      if (!evaluation) {
        sendJSON(res, 404, { error: "Case not found." });
        return;
      }
      saveStore(storeData);
      sendJSON(res, 200, { evaluation: { ...evaluation, snapshot: undefined } });
    });
    return true;
  }

  const evaluationsMatch = match("/api/underwriting/cases/([^/]+)/evaluations");
  if (method === "GET" && evaluationsMatch) {
    if (!requireCaseRole()) return true;
    const caseId = decodeURIComponent(evaluationsMatch[1]);
    const history = store.collection(storeData, "evaluations", organizationId)
      .filter((row) => row.caseId === caseId)
      .map((row) => ({
        id: row.id,
        asOf: row.asOf,
        calculatedAt: row.calculatedAt,
        calculatedBy: row.calculatedBy,
        summary: row.summary,
        ruleVersionsUsed: row.ruleVersionsUsed,
        topPlacement: row.productEvaluations.length
          ? { carrierName: row.productEvaluations[0].carrierName, productName: row.productEvaluations[0].productName, status: row.productEvaluations[0].status }
          : null
      }))
      .sort((a, b) => String(b.calculatedAt).localeCompare(String(a.calculatedAt)));
    sendJSON(res, 200, { evaluations: history });
    return true;
  }

  const reproduceMatch = match("/api/underwriting/evaluations/([^/]+)/reproduce");
  if (method === "GET" && reproduceMatch) {
    if (!requireCaseRole()) return true;
    const evaluation = store.findById(storeData, "evaluations", decodeURIComponent(reproduceMatch[1]), organizationId);
    if (!evaluation) {
      sendJSON(res, 404, { error: "Evaluation not found." });
      return true;
    }
    const reproduced = store.reproduceEvaluation(evaluation);
    sendJSON(res, 200, {
      original: { summary: evaluation.summary, calculatedAt: evaluation.calculatedAt, results: evaluation.productEvaluations },
      reproduced: { summary: reproduced.summary, results: reproduced.results },
      // Compares placement outcomes; `calculatedAt` naturally differs between runs.
      identical: JSON.stringify(evaluation.productEvaluations) === JSON.stringify(reproduced.results),
      ruleVersionsUsed: evaluation.ruleVersionsUsed
    });
    return true;
  }

  const saveToCrmMatch = match("/api/underwriting/cases/([^/]+)/save-to-crm");
  if (method === "POST" && saveToCrmMatch) {
    if (!requireCaseRole()) return true;
    const caseId = decodeURIComponent(saveToCrmMatch[1]);
    withBody((body) => {
      const bundle = store.caseBundle(storeData, caseId, organizationId);
      if (!bundle) {
        sendJSON(res, 404, { error: "Case not found." });
        return;
      }
      const leadId = body.leadId || bundle.case.leadId;
      const lead = (storeData.leads || []).find((row) => row.id === leadId);
      if (!lead) {
        sendJSON(res, 404, { error: "CRM lead not found. Select a lead to attach this case to." });
        return;
      }
      const evaluation = bundle.case.lastEvaluationId
        ? store.findById(storeData, "evaluations", bundle.case.lastEvaluationId, organizationId)
        : null;
      const top = evaluation && evaluation.productEvaluations.length ? evaluation.productEvaluations[0] : null;

      // The CRM note carries the placement outcome only — no diagnoses. Health
      // detail stays inside the underwriting case, behind its own audit trail.
      const note = top
        ? `Carrier Navigator: likely placement ${engine.RESULT_LABELS[top.status]} with ${top.carrierName} — ${top.productName}. ${engine.PLACEMENT_DISCLAIMER}`
        : `Carrier Navigator: underwriting case ${caseId} saved. No evaluation has been run yet.`;

      lead.underwritingCaseId = caseId;
      lead.notes = `${lead.notes ? `${lead.notes}\n` : ""}${note}`;
      lead.nextAction = top ? `Review ${top.carrierName} placement and confirm application details` : lead.nextAction;
      store.update(storeData, "cases", caseId, organizationId, { leadId, status: "ready" });
      if (bundle.case.clientId) store.update(storeData, "clients", bundle.case.clientId, organizationId, { leadId });

      store.auditUnderwriting(storeData, {
        action: "underwriting.case.saved_to_crm",
        actorId: user.id,
        actorRole: user.role,
        organizationId,
        entityType: "underwritingCase",
        entityId: caseId,
        detail: `Case attached to CRM lead ${leadId}.`
      });
      saveStore(storeData);
      sendJSON(res, 200, { ok: true, leadId, note });
    });
    return true;
  }

  // === AI intake assistant (feature-flagged, advisory only) =================

  if (method === "POST" && path === "/api/underwriting/ai/parse-transcript") {
    if (!requireCaseRole()) return true;
    const limit = rateLimit(`ai:${user.id}`, 20, 60_000);
    if (!limit.allowed) {
      sendJSON(res, 429, { error: "Too many transcript parses. Try again shortly.", retryAfterSeconds: limit.retryAfterSeconds });
      return true;
    }
    withBody((body) => {
      const payload = createValidator(body).string("transcript", { required: true, max: 40000 }).result();
      const proposal = aiAssistant.parseTranscript(storeData, payload.transcript);
      // Proposals are returned to the agent for review. Nothing is written to
      // the case here, and nothing reaches the rule engine.
      sendJSON(res, 200, proposal);
    });
    return true;
  }

  // === Administrator endpoints =============================================

  return routeAdmin({ ...context, path, method, match, organizationId, requireAdmin, withBody });
}

/**
 * Applies a single answer addressed by fact path, used by the results page's
 * "click a missing question and answer it" flow.
 */
function applyFactAnswer(storeData, caseId, organizationId, field, value) {
  const parts = String(field).split(".");

  if (parts[0] === "client") {
    const record = store.findById(storeData, "cases", caseId, organizationId);
    if (!record || !record.clientId) return { error: "Case has no client." };
    const key = parts[1] === "age" ? "dateOfBirth" : parts[1];
    store.update(storeData, "clients", record.clientId, organizationId, { [key]: value });
    return { ok: true };
  }

  if (parts[0] === "case") {
    store.update(storeData, "cases", caseId, organizationId, { [parts[1]]: value });
    return { ok: true };
  }

  if (parts[0] === "build") {
    upsertChild(storeData, "builds", caseId, organizationId, { [parts[1]]: value }, "build");
    return { ok: true };
  }

  if (parts[0] === "tobacco") {
    const key = parts[1];
    const existing = store.collection(storeData, "tobaccoHistories", organizationId).find((row) => row.caseId === caseId);
    if (key === "anyUse") {
      upsertChild(storeData, "tobaccoHistories", caseId, organizationId, { neverUsed: value === false }, "tobacco");
      return { ok: true };
    }
    if (["cigarettes", "cigars", "pipe", "chewingTobacco", "nicotineReplacement", "vaping", "marijuana"].includes(key)) {
      const products = { ...((existing && existing.products) || {}), [key]: value };
      upsertChild(storeData, "tobaccoHistories", caseId, organizationId, { products }, "tobacco");
      return { ok: true };
    }
    upsertChild(storeData, "tobaccoHistories", caseId, organizationId, { [key]: value }, "tobacco");
    return { ok: true };
  }

  if (parts[0] === "functional") {
    upsertChild(storeData, "functionalStatuses", caseId, organizationId, { [parts[1]]: value }, "func");
    return { ok: true };
  }

  if (parts[0] === "condition") {
    const conditionKey = parts[1];
    if (!CONDITION_BY_KEY.has(conditionKey)) return { error: `Unknown condition "${conditionKey}".` };
    let record = store.collection(storeData, "medicalConditions", organizationId)
      .find((row) => row.caseId === caseId && row.conditionKey === conditionKey);
    if (!record) {
      record = store.insert(storeData, "medicalConditions", {
        id: store.newId("cond"),
        organizationId,
        caseId,
        conditionKey,
        presence: "none",
        complications: [],
        approximateDates: {},
        createdAt: store.nowISO()
      });
    }
    if (parts[2] === "answers") {
      const questionKey = parts[3];
      const existingAnswer = store.collection(storeData, "conditionAnswers", organizationId)
        .find((row) => row.conditionId === record.id && row.questionKey === questionKey);
      if (existingAnswer) store.update(storeData, "conditionAnswers", existingAnswer.id, organizationId, { value });
      else {
        store.insert(storeData, "conditionAnswers", {
          id: store.newId("ans"),
          organizationId,
          conditionId: record.id,
          questionKey,
          value,
          createdAt: store.nowISO()
        });
      }
      return { ok: true };
    }
    if (parts[2] === "present" || parts[2] === "active") {
      store.update(storeData, "medicalConditions", record.id, organizationId, { presence: value === true ? "present" : "none" });
      return { ok: true };
    }
    store.update(storeData, "medicalConditions", record.id, organizationId, { [parts[2]]: value });
    return { ok: true };
  }

  return { error: `Field "${field}" cannot be answered directly.` };
}

// ---------------------------------------------------------------------------
// Administrator routes
// ---------------------------------------------------------------------------

function routeAdmin(context) {
  const { res, user, storeData, saveStore, sendJSON, path, method, match, organizationId, requireAdmin, withBody } = context;

  const audit = (action, entityType, entityId, detail) => store.auditUnderwriting(storeData, {
    action, actorId: user.id, actorRole: user.role, organizationId, entityType, entityId, detail
  });

  // --- carriers -------------------------------------------------------------
  if (path === "/api/admin/carriers") {
    if (!requireAdmin()) return true;
    if (method === "GET") {
      sendJSON(res, 200, { carriers: store.collection(storeData, "carriers", organizationId) });
      return true;
    }
    if (method === "POST") {
      withBody((body) => {
        const payload = createValidator(body)
          .string("abbreviation", { required: true, max: 20 })
          .string("displayName", { required: true, max: 120 })
          .string("legalName", { max: 200 })
          .string("logoUrl", { max: 500 })
          .string("agentPortalUrl", { max: 500 })
          .string("eApplicationUrl", { max: 500 })
          .string("contractingNotes", { max: 4000 })
          .string("adminNotes", { max: 4000 })
          .number("preferredOrder", { min: 0, max: 999, integer: true })
          .boolean("enabled")
          .result();
        const record = store.insert(storeData, "carriers", {
          id: store.newId("carrier"),
          organizationId,
          enabled: payload.enabled === undefined ? true : payload.enabled,
          verificationStatus: "unverified",
          legalNameNeedsConfirmation: !payload.legalName,
          ...payload,
          createdAt: store.nowISO()
        });
        audit("underwriting.carrier.created", "carrier", record.id, `Carrier ${record.displayName} created.`);
        saveStore(storeData);
        sendJSON(res, 201, { carrier: record });
      });
      return true;
    }
  }

  const carrierMatch = match("/api/admin/carriers/([^/]+)");
  if (carrierMatch && (method === "PATCH" || method === "DELETE")) {
    if (!requireAdmin()) return true;
    const carrierId = decodeURIComponent(carrierMatch[1]);
    if (method === "DELETE") {
      store.softDelete(storeData, "carriers", carrierId, organizationId);
      audit("underwriting.carrier.deleted", "carrier", carrierId, "Carrier soft-deleted.");
      saveStore(storeData);
      sendJSON(res, 200, { ok: true, softDeleted: true });
      return true;
    }
    withBody((body) => {
      const payload = createValidator(body)
        .string("displayName", { max: 120 })
        .string("legalName", { max: 200 })
        .string("logoUrl", { max: 500 })
        .string("agentPortalUrl", { max: 500 })
        .string("eApplicationUrl", { max: 500 })
        .string("contractingNotes", { max: 4000 })
        .string("adminNotes", { max: 4000 })
        .number("preferredOrder", { min: 0, max: 999, integer: true })
        .boolean("enabled")
        .enum("verificationStatus", ["verified", "unverified"])
        .result();
      const existing = store.findById(storeData, "carriers", carrierId, organizationId);
      if (!existing) {
        sendJSON(res, 404, { error: "Carrier not found." });
        return;
      }
      // A carrier cannot be marked verified while its legal name is unknown —
      // that is exactly the fact an administrator has to supply.
      const legalName = payload.legalName === undefined ? existing.legalName : payload.legalName;
      if (payload.verificationStatus === "verified" && !legalName) {
        sendJSON(res, 422, { error: "Enter the legal issuing company name before marking this carrier verified." });
        return;
      }
      if (payload.legalName !== undefined) payload.legalNameNeedsConfirmation = !payload.legalName;
      const record = store.update(storeData, "carriers", carrierId, organizationId, payload);
      audit("underwriting.carrier.updated", "carrier", carrierId, `Carrier updated: ${Object.keys(payload).join(", ")}.`);
      saveStore(storeData);
      sendJSON(res, 200, { carrier: record });
    });
    return true;
  }

  // --- products -------------------------------------------------------------
  if (path === "/api/admin/products") {
    if (!requireAdmin()) return true;
    if (method === "GET") {
      sendJSON(res, 200, {
        products: store.collection(storeData, "products", organizationId),
        stateAvailability: store.collection(storeData, "stateAvailability", organizationId),
        carriers: store.collection(storeData, "carriers", organizationId)
      });
      return true;
    }
    if (method === "POST") {
      withBody((body) => {
        const payload = createValidator(body)
          .string("carrierId", { required: true, max: 80 })
          .string("name", { required: true, max: 200 })
          .string("issuingCompany", { max: 200 })
          .string("productType", { max: 120 })
          .number("minIssueAge", { min: 0, max: 120, integer: true })
          .number("maxIssueAge", { min: 0, max: 120, integer: true })
          .number("minFaceAmount", { min: 0, max: 100_000_000 })
          .number("maxFaceAmount", { min: 0, max: 100_000_000 })
          .array("benefitTypes", { maxLength: 10 })
          .array("tobaccoClasses", { maxLength: 10 })
          .object("tobaccoConfig")
          .enum("defaultBenefitType", engine.RESULTS)
          .string("eApplicationUrl", { max: 500 })
          .date("effectiveDate")
          .date("expirationDate")
          .boolean("active")
          .result();
        if (payload.minIssueAge !== undefined && payload.maxIssueAge !== undefined && payload.minIssueAge > payload.maxIssueAge) {
          sendJSON(res, 422, { error: "Minimum issue age cannot exceed maximum issue age." });
          return;
        }
        if (payload.minFaceAmount !== undefined && payload.maxFaceAmount !== undefined && payload.minFaceAmount > payload.maxFaceAmount) {
          sendJSON(res, 422, { error: "Minimum face amount cannot exceed maximum face amount." });
          return;
        }
        if (!store.findById(storeData, "carriers", payload.carrierId, organizationId)) {
          sendJSON(res, 404, { error: "Carrier not found." });
          return;
        }
        const record = store.insert(storeData, "products", {
          id: store.newId("product"),
          organizationId,
          active: payload.active === undefined ? true : payload.active,
          verificationStatus: "unverified",
          ...payload,
          createdAt: store.nowISO()
        });
        audit("underwriting.product.created", "carrierProduct", record.id, `Product ${record.name} created.`);
        saveStore(storeData);
        sendJSON(res, 201, { product: record });
      });
      return true;
    }
  }

  const productMatch = match("/api/admin/products/([^/]+)");
  if (productMatch && (method === "PATCH" || method === "DELETE")) {
    if (!requireAdmin()) return true;
    const productId = decodeURIComponent(productMatch[1]);
    if (method === "DELETE") {
      store.softDelete(storeData, "products", productId, organizationId);
      audit("underwriting.product.deleted", "carrierProduct", productId, "Product soft-deleted.");
      saveStore(storeData);
      sendJSON(res, 200, { ok: true, softDeleted: true });
      return true;
    }
    withBody((body) => {
      const payload = createValidator(body)
        .string("name", { max: 200 })
        .string("issuingCompany", { max: 200 })
        .string("productType", { max: 120 })
        .number("minIssueAge", { min: 0, max: 120, integer: true })
        .number("maxIssueAge", { min: 0, max: 120, integer: true })
        .number("minFaceAmount", { min: 0, max: 100_000_000 })
        .number("maxFaceAmount", { min: 0, max: 100_000_000 })
        .array("benefitTypes", { maxLength: 10 })
        .array("tobaccoClasses", { maxLength: 10 })
        .object("tobaccoConfig")
        .enum("defaultBenefitType", engine.RESULTS)
        .string("eApplicationUrl", { max: 500 })
        .date("effectiveDate")
        .date("expirationDate")
        .boolean("active")
        .enum("verificationStatus", ["verified", "unverified"])
        .result();
      const record = store.update(storeData, "products", productId, organizationId, payload);
      if (!record) {
        sendJSON(res, 404, { error: "Product not found." });
        return;
      }
      audit("underwriting.product.updated", "carrierProduct", productId, `Product updated: ${Object.keys(payload).join(", ")}.`);
      saveStore(storeData);
      sendJSON(res, 200, { product: record });
    });
    return true;
  }

  const productStatesMatch = match("/api/admin/products/([^/]+)/states");
  if (method === "POST" && productStatesMatch) {
    if (!requireAdmin()) return true;
    const productId = decodeURIComponent(productStatesMatch[1]);
    withBody((body) => {
      const payload = createValidator(body).array("states", { required: true, maxLength: 60 }).result();
      const wanted = new Set(payload.states.map((state) => String(state).toUpperCase()));
      store.collection(storeData, "stateAvailability", organizationId)
        .filter((row) => row.productId === productId)
        .forEach((row) => store.softDelete(storeData, "stateAvailability", row.id, organizationId));
      wanted.forEach((state) => {
        store.insert(storeData, "stateAvailability", {
          id: store.newId("state"),
          organizationId,
          productId,
          state,
          available: true,
          verified: true,
          createdAt: store.nowISO()
        });
      });
      audit("underwriting.product.states_updated", "carrierProduct", productId, `State availability set to ${wanted.size} states.`);
      saveStore(storeData);
      sendJSON(res, 200, { productId, states: [...wanted] });
    });
    return true;
  }

  // --- build charts ---------------------------------------------------------
  if (path === "/api/admin/build-charts") {
    if (!requireAdmin()) return true;
    if (method === "GET") {
      sendJSON(res, 200, {
        charts: store.collection(storeData, "buildCharts", organizationId),
        rows: store.collection(storeData, "buildChartRows", organizationId),
        products: store.collection(storeData, "products", organizationId)
      });
      return true;
    }
    if (method === "POST") {
      withBody((body) => {
        const payload = createValidator(body)
          .string("productId", { required: true, max: 80 })
          .string("name", { required: true, max: 200 })
          .date("effectiveDate")
          .date("expirationDate")
          .string("sourceDocumentId", { max: 80 })
          .string("sourcePage", { max: 80 })
          .string("amputationAdjustmentNotes", { max: 2000 })
          .result();
        const record = store.insert(storeData, "buildCharts", {
          id: store.newId("chart"),
          organizationId,
          status: "draft",
          ...payload,
          createdAt: store.nowISO()
        });
        audit("underwriting.build_chart.created", "buildChart", record.id, `Build chart ${record.name} created as draft.`);
        saveStore(storeData);
        sendJSON(res, 201, { chart: record });
      });
      return true;
    }
  }

  const chartRowsMatch = match("/api/admin/build-charts/([^/]+)/rows");
  if (method === "POST" && chartRowsMatch) {
    if (!requireAdmin()) return true;
    const chartId = decodeURIComponent(chartRowsMatch[1]);
    const chart = store.findById(storeData, "buildCharts", chartId, organizationId);
    if (!chart) {
      sendJSON(res, 404, { error: "Build chart not found." });
      return true;
    }
    withBody((body) => {
      const payload = createValidator(body).array("rows", { required: true, maxLength: 500 }).result();
      const rows = payload.rows.map((row) => ({
        id: store.newId("chartrow"),
        organizationId,
        chartId,
        heightInches: Number(row.heightInches),
        minWeight: row.minWeight === "" || row.minWeight === undefined ? null : Number(row.minWeight),
        maxWeight: row.maxWeight === "" || row.maxWeight === undefined ? null : Number(row.maxWeight),
        ageMin: row.ageMin === "" || row.ageMin === undefined ? null : Number(row.ageMin),
        ageMax: row.ageMax === "" || row.ageMax === undefined ? null : Number(row.ageMax),
        sex: buildChartLib.normalizeSex(row.sex),
        tobaccoClass: buildChartLib.normalizeTobaccoClass(row.tobaccoClass),
        priority: Number(row.priority || 0),
        sourcePage: row.sourcePage || chart.sourcePage || null,
        status: "draft",
        createdAt: store.nowISO()
      }));
      const validation = buildChartLib.validateChartRows(chart, rows);
      if (validation.errors.length) {
        sendJSON(res, 422, { error: "Build chart rows are invalid.", issues: validation.errors, warnings: validation.warnings });
        return;
      }
      store.collection(storeData, "buildChartRows", organizationId)
        .filter((row) => row.chartId === chartId)
        .forEach((row) => store.softDelete(storeData, "buildChartRows", row.id, organizationId));
      rows.forEach((row) => store.insert(storeData, "buildChartRows", row));
      audit("underwriting.build_chart.rows_replaced", "buildChart", chartId, `${rows.length} rows saved as draft.`);
      saveStore(storeData);
      sendJSON(res, 200, { chartId, rows, warnings: validation.warnings });
    });
    return true;
  }

  const chartVerifyMatch = match("/api/admin/build-charts/([^/]+)/verify");
  if (method === "POST" && chartVerifyMatch) {
    if (!requireAdmin()) return true;
    const chartId = decodeURIComponent(chartVerifyMatch[1]);
    const chart = store.findById(storeData, "buildCharts", chartId, organizationId);
    if (!chart) {
      sendJSON(res, 404, { error: "Build chart not found." });
      return true;
    }
    const rows = store.collection(storeData, "buildChartRows", organizationId).filter((row) => row.chartId === chartId);
    const candidate = { ...chart, status: "verified" };
    const rowValidation = buildChartLib.validateChartRows(candidate, rows);
    const dateValidation = buildChartLib.validateChartEffectiveDates(candidate, store.collection(storeData, "buildCharts", organizationId));
    const errors = [...rowValidation.errors, ...dateValidation.errors];
    if (errors.length) {
      sendJSON(res, 422, { error: "This chart cannot be verified yet.", issues: errors, warnings: rowValidation.warnings });
      return true;
    }
    store.update(storeData, "buildCharts", chartId, organizationId, { status: "verified", verifiedAt: store.nowISO(), verifiedBy: user.id });
    rows.forEach((row) => store.update(storeData, "buildChartRows", row.id, organizationId, { status: "verified" }));
    audit("underwriting.build_chart.verified", "buildChart", chartId, `Build chart verified with ${rows.length} rows.`);
    saveStore(storeData);
    sendJSON(res, 200, { ok: true, chartId, warnings: rowValidation.warnings });
    return true;
  }

  if (method === "POST" && path === "/api/admin/build-charts/import") {
    if (!requireAdmin()) return true;
    const limit = rateLimit(`import:${user.id}`, 10, 60_000);
    if (!limit.allowed) {
      sendJSON(res, 429, { error: "Too many imports. Try again shortly.", retryAfterSeconds: limit.retryAfterSeconds });
      return true;
    }
    withBody((body) => {
      const payload = createValidator(body).string("csv", { required: true, max: 2_000_000 }).result();
      const products = store.collection(storeData, "products", organizationId);
      const carriers = store.collection(storeData, "carriers", organizationId);
      const resolveProductId = (abbreviation, productName) => {
        const carrier = carriers.find((row) => String(row.abbreviation).toLowerCase() === String(abbreviation).trim().toLowerCase());
        if (!carrier) return null;
        const product = products.find((row) => row.carrierId === carrier.id && String(row.name).toLowerCase() === String(productName).trim().toLowerCase());
        return product ? product.id : null;
      };
      const parsed = csv.parseBuildChartCSV(payload.csv, { resolveProductId });
      if (parsed.errors.length || body.previewOnly === true) {
        sendJSON(res, parsed.errors.length ? 422 : 200, {
          preview: true,
          charts: parsed.charts.length,
          rows: parsed.rows.length,
          issues: parsed.errors,
          warnings: parsed.warnings
        });
        return;
      }
      // Imports land as DRAFT. A human verifies them against the source page.
      const created = [];
      parsed.charts.forEach((chart) => {
        const record = store.insert(storeData, "buildCharts", {
          id: store.newId("chart"),
          organizationId,
          status: "draft",
          importedAt: store.nowISO(),
          importedBy: user.id,
          ...chart,
          createdAt: store.nowISO()
        });
        parsed.rows
          .filter((row) => row.__chartName === chart.name)
          .forEach((row) => {
            const { __chartName, __line, ...rest } = row;
            store.insert(storeData, "buildChartRows", {
              id: store.newId("chartrow"),
              organizationId,
              chartId: record.id,
              ...rest,
              createdAt: store.nowISO()
            });
          });
        created.push(record.id);
      });
      audit("underwriting.build_chart.imported", "buildChart", created.join(","), `${created.length} draft charts imported from CSV.`);
      saveStore(storeData);
      sendJSON(res, 201, { imported: created.length, chartIds: created, status: "draft", warnings: parsed.warnings });
    });
    return true;
  }

  // --- rules ----------------------------------------------------------------
  if (path === "/api/admin/rules") {
    if (!requireAdmin()) return true;
    if (method === "GET") {
      sendJSON(res, 200, {
        rules: store.collection(storeData, "rules", organizationId),
        versions: store.collection(storeData, "ruleVersions", organizationId),
        products: store.collection(storeData, "products", organizationId),
        carriers: store.collection(storeData, "carriers", organizationId),
        operators: require("./operators").OPERATORS,
        results: engine.RESULTS
      });
      return true;
    }
    if (method === "POST") {
      withBody((body) => {
        const payload = createValidator(body)
          .string("carrierId", { required: true, max: 80 })
          .string("productId", { required: true, max: 80 })
          .string("name", { required: true, max: 200 })
          .string("category", { max: 60 })
          .number("priority", { min: 0, max: 1000, integer: true })
          .result();
        const rule = store.insert(storeData, "rules", {
          id: store.newId("rule"),
          organizationId,
          active: true,
          category: payload.category || "medical",
          priority: payload.priority === undefined ? 0 : payload.priority,
          ...payload,
          createdAt: store.nowISO()
        });
        const draft = store.createRuleDraft(storeData, rule.id, organizationId, body, user);
        audit("underwriting.rule.created", "underwritingRule", rule.id, `Rule ${rule.name} created with draft v${draft.version}.`);
        saveStore(storeData);
        sendJSON(res, 201, { rule, version: draft });
      });
      return true;
    }
  }

  const ruleVersionsMatch = match("/api/admin/rules/([^/]+)/versions");
  if (method === "POST" && ruleVersionsMatch) {
    if (!requireAdmin()) return true;
    withBody((body) => {
      // Editing a verified rule always creates a NEW DRAFT. The verified version
      // keeps serving evaluations until an administrator verifies the draft, so
      // historical case results never change underneath an agent.
      const draft = store.createRuleDraft(storeData, decodeURIComponent(ruleVersionsMatch[1]), organizationId, body, user);
      if (!draft) {
        sendJSON(res, 404, { error: "Rule not found." });
        return;
      }
      saveStore(storeData);
      sendJSON(res, 201, { version: draft });
    });
    return true;
  }

  const ruleVersionVerifyMatch = match("/api/admin/rule-versions/([^/]+)/verify");
  if (method === "POST" && ruleVersionVerifyMatch) {
    if (!requireAdmin()) return true;
    const result = store.verifyRuleVersion(storeData, decodeURIComponent(ruleVersionVerifyMatch[1]), organizationId, user);
    if (!result) {
      sendJSON(res, 404, { error: "Rule version not found." });
      return true;
    }
    if (result.error) {
      sendJSON(res, 422, { error: result.error });
      return true;
    }
    saveStore(storeData);
    sendJSON(res, 200, { version: result });
    return true;
  }

  const ruleVersionRetireMatch = match("/api/admin/rule-versions/([^/]+)/retire");
  if (method === "POST" && ruleVersionRetireMatch) {
    if (!requireAdmin()) return true;
    const versionId = decodeURIComponent(ruleVersionRetireMatch[1]);
    const record = store.update(storeData, "ruleVersions", versionId, organizationId, { status: "retired", retiredAt: store.nowISO() });
    if (!record) {
      sendJSON(res, 404, { error: "Rule version not found." });
      return true;
    }
    audit("underwriting.rule.retired", "underwritingRuleVersion", versionId, `Rule version v${record.version} retired.`);
    saveStore(storeData);
    sendJSON(res, 200, { version: record });
    return true;
  }

  if (method === "POST" && path === "/api/admin/rules/import") {
    if (!requireAdmin()) return true;
    const limit = rateLimit(`import:${user.id}`, 10, 60_000);
    if (!limit.allowed) {
      sendJSON(res, 429, { error: "Too many imports. Try again shortly.", retryAfterSeconds: limit.retryAfterSeconds });
      return true;
    }
    withBody((body) => {
      const payload = createValidator(body).string("csv", { required: true, max: 2_000_000 }).result();
      const carriers = store.collection(storeData, "carriers", organizationId);
      const products = store.collection(storeData, "products", organizationId);
      const resolveCarrierId = (abbreviation) => {
        const carrier = carriers.find((row) => String(row.abbreviation).toLowerCase() === String(abbreviation).trim().toLowerCase());
        return carrier ? carrier.id : null;
      };
      const parsed = csv.parseRulesCSV(payload.csv, {
        resolveCarrierId,
        resolveProductId: (abbreviation, productName) => {
          const carrierId = resolveCarrierId(abbreviation);
          if (!carrierId) return null;
          const product = products.find((row) => row.carrierId === carrierId && String(row.name).toLowerCase() === String(productName).trim().toLowerCase());
          return product ? product.id : null;
        }
      });
      if (parsed.errors.length || body.previewOnly === true) {
        sendJSON(res, parsed.errors.length ? 422 : 200, { preview: true, drafts: parsed.drafts.length, issues: parsed.errors });
        return;
      }
      const created = [];
      parsed.drafts.forEach((draft) => {
        const rule = store.insert(storeData, "rules", {
          id: store.newId("rule"),
          organizationId,
          carrierId: draft.carrierId,
          productId: draft.productId,
          name: draft.name,
          category: draft.category,
          priority: draft.priority,
          active: true,
          createdAt: store.nowISO()
        });
        const version = store.createRuleDraft(storeData, rule.id, organizationId, draft, user);
        created.push({ ruleId: rule.id, versionId: version.id });
      });
      audit("underwriting.rule.imported", "underwritingRule", created.map((item) => item.ruleId).join(","), `${created.length} rules imported as drafts.`);
      saveStore(storeData);
      // Imported rules are inert until an administrator verifies each version.
      sendJSON(res, 201, { imported: created.length, created, status: "draft" });
    });
    return true;
  }

  // --- source documents -----------------------------------------------------
  if (path === "/api/admin/documents") {
    if (!requireAdmin()) return true;
    if (method === "GET") {
      sendJSON(res, 200, {
        documents: store.collection(storeData, "sourceDocuments", organizationId),
        citations: store.collection(storeData, "sourceCitations", organizationId),
        draftQueue: store.collection(storeData, "draftRuleQueue", organizationId)
      });
      return true;
    }
    if (method === "POST") {
      withBody((body) => {
        const payload = createValidator(body)
          .string("carrierId", { required: true, max: 80 })
          .string("productId", { max: 80 })
          .string("name", { required: true, max: 200 })
          .string("documentType", { max: 80 })
          .date("publicationDate")
          .date("effectiveDate")
          .date("expirationDate")
          .enum("visibility", ["public", "agent-only", "proprietary", "internal"], { required: true })
          .string("fileName", { max: 200 })
          .string("sourcePageReferences", { max: 2000 })
          .string("reviewedBy", { max: 120 })
          .date("reviewedAt")
          .boolean("current")
          .result();
        const record = store.insert(storeData, "sourceDocuments", {
          id: store.newId("doc"),
          organizationId,
          current: payload.current === undefined ? true : payload.current,
          superseded: false,
          uploadedBy: user.id,
          ...payload,
          createdAt: store.nowISO()
        });
        audit("underwriting.document.created", "sourceDocument", record.id, `Document ${record.name} registered (${record.visibility}).`);
        saveStore(storeData);
        sendJSON(res, 201, { document: record });
      });
      return true;
    }
  }

  const documentMatch = match("/api/admin/documents/([^/]+)");
  if (method === "PATCH" && documentMatch) {
    if (!requireAdmin()) return true;
    withBody((body) => {
      const payload = createValidator(body)
        .string("name", { max: 200 })
        .string("documentType", { max: 80 })
        .date("publicationDate")
        .date("effectiveDate")
        .date("expirationDate")
        .enum("visibility", ["public", "agent-only", "proprietary", "internal"])
        .string("sourcePageReferences", { max: 2000 })
        .string("reviewedBy", { max: 120 })
        .date("reviewedAt")
        .boolean("current")
        .boolean("superseded")
        .result();
      const record = store.update(storeData, "sourceDocuments", decodeURIComponent(documentMatch[1]), organizationId, payload);
      if (!record) {
        sendJSON(res, 404, { error: "Document not found." });
        return;
      }
      audit("underwriting.document.updated", "sourceDocument", record.id, `Document updated: ${Object.keys(payload).join(", ")}.`);
      saveStore(storeData);
      sendJSON(res, 200, { document: record });
    });
    return true;
  }

  // --- extracted-rule draft review queue ------------------------------------
  if (method === "GET" && path === "/api/admin/draft-queue") {
    if (!requireAdmin()) return true;
    sendJSON(res, 200, {
      queue: store.collection(storeData, "draftRuleQueue", organizationId),
      // Restated in the payload so no client can present extractions as active.
      policy: "Text extracted from a carrier PDF never becomes an active rule automatically. Each proposal must be compared with its source page and approved by an administrator."
    });
    return true;
  }

  const draftDecisionMatch = match("/api/admin/draft-queue/([^/]+)/(approve|reject)");
  if (method === "POST" && draftDecisionMatch) {
    if (!requireAdmin()) return true;
    const [, rawId, decision] = draftDecisionMatch;
    const entry = store.findById(storeData, "draftRuleQueue", decodeURIComponent(rawId), organizationId);
    if (!entry) {
      sendJSON(res, 404, { error: "Draft queue entry not found." });
      return true;
    }
    if (decision === "reject") {
      store.update(storeData, "draftRuleQueue", entry.id, organizationId, { status: "rejected", decidedBy: user.id, decidedAt: store.nowISO() });
      audit("underwriting.draft_queue.rejected", "draftRuleQueue", entry.id, "Extracted rule proposal rejected.");
      saveStore(storeData);
      sendJSON(res, 200, { ok: true, status: "rejected" });
      return true;
    }
    // Approval creates a DRAFT rule version. A second, explicit verify step is
    // still required before it affects any placement.
    const rule = store.insert(storeData, "rules", {
      id: store.newId("rule"),
      organizationId,
      carrierId: entry.carrierId,
      productId: entry.productId,
      name: entry.proposedRule.name,
      category: entry.proposedRule.category || "medical",
      priority: entry.proposedRule.priority || 0,
      active: true,
      createdAt: store.nowISO()
    });
    const version = store.createRuleDraft(storeData, rule.id, organizationId, entry.proposedRule, user);
    store.update(storeData, "draftRuleQueue", entry.id, organizationId, {
      status: "approved-as-draft",
      decidedBy: user.id,
      decidedAt: store.nowISO(),
      createdRuleId: rule.id,
      createdVersionId: version.id
    });
    audit("underwriting.draft_queue.approved", "draftRuleQueue", entry.id, `Approved into draft rule version ${version.id}. Still requires verification.`);
    saveStore(storeData);
    sendJSON(res, 201, { ok: true, status: "approved-as-draft", ruleId: rule.id, versionId: version.id });
    return true;
  }

  // --- settings -------------------------------------------------------------
  if (path === "/api/admin/underwriting-settings") {
    if (!requireAdmin()) return true;
    if (method === "GET") {
      sendJSON(res, 200, { settings: store.root(storeData).settings });
      return true;
    }
    if (method === "PATCH") {
      withBody((body) => {
        const payload = createValidator(body)
          .boolean("preferredCarrierOrderEnabled")
          .boolean("commissionRankingEnabled")
          .boolean("aiIntakeAssistantEnabled")
          .result();
        const settings = store.root(storeData).settings;
        Object.assign(settings, payload);
        audit("underwriting.settings.updated", "settings", "underwriting", `Settings updated: ${Object.keys(payload).join(", ")}.`);
        saveStore(storeData);
        sendJSON(res, 200, { settings });
      });
      return true;
    }
  }

  if (method === "GET" && path === "/api/admin/underwriting-audit") {
    if (!requireAdmin()) return true;
    const log = store.collection(storeData, "auditLog", organizationId);
    sendJSON(res, 200, { entries: log.slice(-200).reverse() });
    return true;
  }

  return false;
}

module.exports = { rateLimit, routeUnderwriting };
