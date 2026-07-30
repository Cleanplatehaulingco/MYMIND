"use strict";

/**
 * Carrier Navigator — deterministic placement engine.
 *
 * This is ordinary application code. No language model participates in any
 * eligibility decision: the same snapshot always yields byte-identical results,
 * which is what makes a stored evaluation reproducible months later.
 *
 * The engine consumes an immutable SNAPSHOT (case facts + the exact carrier,
 * product, build-chart, and rule-version records in force at evaluation time)
 * and returns a ranked list of product evaluations. Because the snapshot is
 * stored alongside the result, re-running it reproduces the historical outcome
 * even after an administrator publishes new rule versions.
 *
 * Deliberate non-goals:
 *   - No approval probability. Confidence reflects how COMPLETE the intake is,
 *     nothing more.
 *   - No invented rules. A product with no verified rule returns
 *     NO_VERIFIED_RULE, never a default pass.
 */

const dates = require("./dates");
const { buildFacts, detectContradictions, factLabel, factValue } = require("./facts");
const { describeCondition, evaluateCondition, UNKNOWN } = require("./operators");
const buildCharts = require("./build-charts");

const RESULTS = [
  "LEVEL",
  "GRADED",
  "MODIFIED",
  "GUARANTEED_ISSUE",
  "REFER",
  "INCOMPLETE",
  "INELIGIBLE",
  "NO_VERIFIED_RULE"
];

/**
 * Ranking and severity order. Lower index = better placement for the client and
 * also = less restrictive. Combining rule outcomes takes the WORST (max) index,
 * which is what makes a hard ineligibility override a level eligibility.
 */
const RESULT_ORDER = {
  LEVEL: 0,
  GRADED: 1,
  MODIFIED: 2,
  GUARANTEED_ISSUE: 3,
  REFER: 4,
  INCOMPLETE: 5,
  INELIGIBLE: 6,
  NO_VERIFIED_RULE: 7
};

const RESULT_LABELS = {
  LEVEL: "Likely Level",
  GRADED: "Likely Graded",
  MODIFIED: "Likely Modified",
  GUARANTEED_ISSUE: "Guaranteed Issue",
  REFER: "Refer to Underwriter",
  INCOMPLETE: "Incomplete",
  INELIGIBLE: "Likely Ineligible",
  NO_VERIFIED_RULE: "No verified rules available"
};

/** Accessible status colors. Never used as the only signal — labels always accompany them. */
const RESULT_COLORS = {
  LEVEL: "green",
  GRADED: "yellow",
  MODIFIED: "yellow",
  GUARANTEED_ISSUE: "yellow",
  REFER: "orange",
  INCOMPLETE: "yellow",
  INELIGIBLE: "red",
  NO_VERIFIED_RULE: "gray"
};

const PLACEMENT_DISCLAIMER =
  "Likely placement based on current field-underwriting guidelines. The carrier makes the final decision.";

function severity(result) {
  return RESULT_ORDER[result] === undefined ? RESULT_ORDER.NO_VERIFIED_RULE : RESULT_ORDER[result];
}

function worst(a, b) {
  return severity(a) >= severity(b) ? a : b;
}

// ---------------------------------------------------------------------------
// Condition groups
// ---------------------------------------------------------------------------

/**
 * Evaluates a nested condition group.
 *
 * AND: false if any child is false; UNKNOWN if any child is UNKNOWN and none
 *      are false; true otherwise.
 * OR:  true if any child is true; UNKNOWN if any child is UNKNOWN and none
 *      are true; false otherwise.
 *
 * Short-circuiting is intentional in the definite direction only — an AND group
 * with a definite false is false regardless of unknown siblings, so the agent is
 * not asked questions that cannot change the answer.
 */
function evaluateGroup(group, facts, asOf, collected) {
  if (!group) return { result: true, missingFields: [], matched: [] };
  const operator = String(group.operator || "AND").toUpperCase() === "OR" ? "OR" : "AND";
  const children = [];

  (group.conditions || []).forEach((condition) => {
    const actual = factValue(facts, condition.field);
    const result = evaluateCondition(condition, actual, asOf);
    if (result === UNKNOWN) {
      collected.missingFields.add(condition.field);
    }
    children.push({
      result,
      describe: describeCondition(condition, factLabel(facts, condition.field)),
      field: condition.field,
      actual
    });
  });

  (group.groups || []).forEach((child) => {
    const nested = evaluateGroup(child, facts, asOf, collected);
    children.push({ result: nested.result, describe: nested.describe, nested: true });
  });

  let result;
  if (operator === "AND") {
    if (children.some((child) => child.result === false)) result = false;
    else if (children.some((child) => child.result === UNKNOWN)) result = UNKNOWN;
    else result = true;
  } else {
    if (children.some((child) => child.result === true)) result = true;
    else if (children.some((child) => child.result === UNKNOWN)) result = UNKNOWN;
    else result = false;
  }

  const joiner = operator === "AND" ? " and " : " or ";
  const describe = children.map((child) => child.describe).filter(Boolean).join(joiner);
  return { result, describe, children, operator };
}

// ---------------------------------------------------------------------------
// Rule versions
// ---------------------------------------------------------------------------

/** Only verified, non-retired versions inside their effective window are ever applied. */
function isVersionEffective(version, asOf, state) {
  if (!version) return false;
  if (version.status !== "verified") return false;
  if (version.active === false) return false;
  const now = dates.parseDate(asOf);
  if (!now) return false;
  const start = dates.parseDate(version.effectiveStartDate);
  if (start && now.getTime() < start.getTime()) return false;
  const end = dates.parseDate(version.effectiveEndDate);
  if (end && now.getTime() > end.getTime()) return false;
  const states = version.applicableStates || [];
  // An empty state list means the rule applies in every state the product sells in.
  if (states.length && state && !states.map((item) => String(item).toUpperCase()).includes(String(state).toUpperCase())) {
    return false;
  }
  return true;
}

/** Fills {{field}} placeholders in an explanation template with recorded values. */
function renderExplanation(template, facts, fallback) {
  if (!template) return fallback;
  return String(template).replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (match, path) => {
    const value = factValue(facts, path);
    if (value === undefined || value === null || value === "") return "(not recorded)";
    return Array.isArray(value) ? value.join(", ") : String(value);
  });
}

// ---------------------------------------------------------------------------
// Product-level hard checks
// ---------------------------------------------------------------------------

function checkState(product, states, facts) {
  const state = factValue(facts, "client.state");
  if (!state) {
    return { key: "state", status: "incomplete", missingFields: ["client.state"], explanation: "The client's state has not been recorded, so state availability cannot be checked." };
  }
  const verified = (states || []).filter((row) => row.productId === product.id && row.verified !== false);
  if (!verified.length) {
    return { key: "state", status: "no-verified-rule", missingFields: [], explanation: "No verified state availability list is stored for this product." };
  }
  const match = verified.find((row) => String(row.state).toUpperCase() === String(state).toUpperCase());
  if (!match || match.available === false) {
    return { key: "state", status: "fail", missingFields: [], explanation: `This product is not recorded as available in ${state}.` };
  }
  return { key: "state", status: "pass", missingFields: [], explanation: `This product is recorded as available in ${state}.` };
}

function checkAge(product, facts) {
  const age = factValue(facts, "client.age");
  if (age === undefined || age === null) {
    return { key: "age", status: "incomplete", missingFields: ["client.dateOfBirth"], explanation: "The client's date of birth is missing, so issue age cannot be checked." };
  }
  const min = product.minIssueAge;
  const max = product.maxIssueAge;
  if (min === null || min === undefined || max === null || max === undefined) {
    return { key: "age", status: "no-verified-rule", missingFields: [], explanation: "No verified issue-age range is stored for this product." };
  }
  if (age < Number(min)) {
    return { key: "age", status: "fail", missingFields: [], explanation: `Age ${age} is below this product's verified minimum issue age of ${min}.` };
  }
  if (age > Number(max)) {
    return { key: "age", status: "fail", missingFields: [], explanation: `Age ${age} is above this product's verified maximum issue age of ${max}.` };
  }
  return { key: "age", status: "pass", missingFields: [], explanation: `Client is within the verified issue-age range (${min}–${max}).` };
}

function checkFaceAmount(product, facts) {
  const requested = factValue(facts, "case.requestedFaceAmount");
  const min = product.minFaceAmount;
  const max = product.maxFaceAmount;
  if (min === null || min === undefined || max === null || max === undefined) {
    return { key: "faceAmount", status: "no-verified-rule", missingFields: [], explanation: "No verified face-amount range is stored for this product." };
  }
  if (requested === undefined || requested === null) {
    return { key: "faceAmount", status: "incomplete", missingFields: ["case.requestedFaceAmount"], explanation: "The requested coverage amount has not been recorded." };
  }
  const amount = Number(requested);
  if (amount > Number(max)) {
    return {
      key: "faceAmount",
      status: "fail",
      missingFields: [],
      explanation: `The requested $${amount.toLocaleString()} exceeds this product's verified maximum face amount of $${Number(max).toLocaleString()}.`
    };
  }
  if (amount < Number(min)) {
    return {
      key: "faceAmount",
      status: "fail",
      missingFields: [],
      explanation: `The requested $${amount.toLocaleString()} is below this product's verified minimum face amount of $${Number(min).toLocaleString()}.`
    };
  }
  return {
    key: "faceAmount",
    status: "pass",
    missingFields: [],
    explanation: `The requested $${amount.toLocaleString()} is within this product's verified face-amount range.`
  };
}

/**
 * Classifies tobacco use for a product.
 *
 * The lookback is per-product and administrator-configured. When no lookback is
 * configured, ANY recorded use classifies as tobacco — the conservative reading —
 * and the result says so, rather than pretending a quit date was forgiven.
 */
function classifyTobacco(product, facts) {
  const config = product.tobaccoConfig || {};
  const anyUse = factValue(facts, "tobacco.anyUse");
  if (anyUse === undefined || anyUse === null) {
    return { key: "tobacco", status: "incomplete", missingFields: ["tobacco.anyUse"], tobaccoClass: null, explanation: "Tobacco and nicotine use has not been recorded." };
  }
  if (anyUse === false) {
    return { key: "tobacco", status: "pass", missingFields: [], tobaccoClass: "non-tobacco", explanation: "No tobacco or nicotine use recorded, so this product's non-tobacco class applies." };
  }

  // Marijuana-only use is classified per product configuration.
  const usedProducts = ["cigarettes", "cigars", "pipe", "chewingTobacco", "nicotineReplacement", "vaping"]
    .filter((key) => factValue(facts, `tobacco.${key}`) === true);
  const marijuanaOnly = usedProducts.length === 0 && factValue(facts, "tobacco.marijuana") === true;
  if (marijuanaOnly) {
    const treatment = config.marijuanaTreatedAs;
    if (!treatment || treatment === "unspecified") {
      return {
        key: "tobacco",
        status: "refer",
        missingFields: [],
        tobaccoClass: null,
        explanation: "Only marijuana use is recorded and this product has no configured marijuana classification. Refer to the carrier."
      };
    }
    return { key: "tobacco", status: "pass", missingFields: [], tobaccoClass: treatment, explanation: `Marijuana-only use is configured as ${treatment} for this product.` };
  }

  const lookbackMonths = config.lookbackMonths;
  if (lookbackMonths === null || lookbackMonths === undefined) {
    return {
      key: "tobacco",
      status: "pass",
      missingFields: [],
      tobaccoClass: "tobacco",
      explanation: "Tobacco or nicotine use is recorded and no quit-date lookback is configured for this product, so the tobacco class applies."
    };
  }

  const lastUsed = factValue(facts, "tobacco.lastUsedDate");
  if (!lastUsed) {
    return {
      key: "tobacco",
      status: "incomplete",
      missingFields: ["tobacco.lastUsedDate"],
      tobaccoClass: null,
      explanation: `This product classifies tobacco using a ${lookbackMonths}-month lookback, but the date tobacco was last used is missing.`
    };
  }
  const months = factValue(facts, "tobacco.monthsSinceLastUse");
  const isTobacco = months === undefined || months === null ? true : Number(months) < Number(lookbackMonths);
  return {
    key: "tobacco",
    status: "pass",
    missingFields: [],
    tobaccoClass: isTobacco ? "tobacco" : "non-tobacco",
    explanation: isTobacco
      ? `Tobacco was last used ${months} months ago, inside this product's ${lookbackMonths}-month lookback, so the tobacco class applies.`
      : `Tobacco was last used ${months} months ago, outside this product's ${lookbackMonths}-month lookback, so the non-tobacco class applies.`
  };
}

// ---------------------------------------------------------------------------
// Product evaluation
// ---------------------------------------------------------------------------

function evaluateProduct(entry, facts, asOf) {
  const { product, carrier, states, charts, chartRows, ruleVersions } = entry;
  const checks = [];
  const missingFields = new Set();
  const followUps = [];
  const triggeredRules = [];
  const explanations = [];
  const unverifiedAreas = [];

  const stateCheck = checkState(product, states, facts);
  const ageCheck = checkAge(product, facts);
  const faceCheck = checkFaceAmount(product, facts);
  const tobaccoCheck = classifyTobacco(product, facts);
  [stateCheck, ageCheck, faceCheck, tobaccoCheck].forEach((check) => {
    checks.push(check);
    (check.missingFields || []).forEach((field) => missingFields.add(field));
    if (check.status === "no-verified-rule") unverifiedAreas.push(check.key);
  });

  const buildCheck = buildCharts.evaluateBuild({
    charts,
    rows: chartRows,
    heightInches: factValue(facts, "build.heightInches"),
    weightPounds: factValue(facts, "build.weightPounds"),
    age: factValue(facts, "client.age"),
    sex: factValue(facts, "client.sex"),
    tobaccoClass: tobaccoCheck.tobaccoClass,
    amputation: factValue(facts, "build.amputation"),
    asOf
  });
  buildCheck.key = "build";
  checks.push(buildCheck);
  (buildCheck.missingFields || []).forEach((field) => missingFields.add(field));
  if (buildCheck.status === "no-verified-rule") unverifiedAreas.push("build");

  // Hard checks decide ineligibility before any medical rule is considered.
  let status = null;
  const hardFailure = [stateCheck, ageCheck, faceCheck, buildCheck].find((check) => check.status === "fail");
  if (hardFailure) {
    status = "INELIGIBLE";
    explanations.push({ kind: "knockout", text: hardFailure.explanation });
  }

  // --- medical, functional, and any other administrator-authored rules -------
  const applicable = (ruleVersions || []).filter((version) => isVersionEffective(version, asOf, factValue(facts, "client.state")));
  const sorted = [...applicable].sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));

  let ruleStatus = null;
  const unresolved = [];

  sorted.forEach((version) => {
    const collected = { missingFields: new Set() };
    const group = evaluateGroup(version.conditionGroup, facts, asOf, collected);
    const declaredMissing = (version.requiredFields || []).filter((field) => factValue(facts, field) === undefined);

    if (group.result === true) {
      if (declaredMissing.length) {
        // The rule fires but cannot be applied without the facts it declares.
        declaredMissing.forEach((field) => missingFields.add(field));
        (version.followUpQuestions || []).forEach((question) => followUps.push({ ...question, ruleVersionId: version.id, blocking: true }));
        ruleStatus = worst(ruleStatus || "LEVEL", "INCOMPLETE");
        explanations.push({
          kind: "incomplete",
          ruleVersionId: version.id,
          text: `${version.name}: ${declaredMissing.map((field) => factLabel(facts, field)).join(", ")} ${declaredMissing.length === 1 ? "is" : "are"} missing.`
        });
        return;
      }
      const outcome = version.outcome || {};
      const result = RESULTS.includes(outcome.result) ? outcome.result : "REFER";
      ruleStatus = ruleStatus === null ? result : worst(ruleStatus, result);
      triggeredRules.push({
        ruleId: version.ruleId,
        ruleVersionId: version.id,
        ruleName: version.name,
        version: version.version,
        category: version.category,
        priority: version.priority || 0,
        result,
        matchedBecause: group.describe,
        sourceDocumentId: version.sourceDocumentId || null,
        sourcePage: version.sourcePage || null,
        effectiveStartDate: version.effectiveStartDate || null,
        demo: version.demo === true,
        demoNotice: version.demo === true ? version.demoNotice : null
      });
      explanations.push({
        kind: "triggered",
        ruleVersionId: version.id,
        text: renderExplanation(version.explanationTemplate, facts, `${version.name} applies because ${group.describe}.`)
      });
      (version.followUpQuestions || []).forEach((question) => followUps.push({ ...question, ruleVersionId: version.id, blocking: false }));
      return;
    }

    if (group.result === UNKNOWN) {
      const fields = [...collected.missingFields, ...declaredMissing];
      unresolved.push({ version, fields, describe: group.describe });
    }
  });

  // An unresolved rule matters only when knowing the answer could make the
  // placement worse than what is already determined. Otherwise its questions are
  // still surfaced, but they do not hold the product in INCOMPLETE.
  const determined = ruleStatus || (applicable.length ? (product.defaultBenefitType || "LEVEL") : "NO_VERIFIED_RULE");
  unresolved.forEach((item) => {
    const potential = (item.version.outcome && item.version.outcome.result) || "REFER";
    const blocking = severity(potential) > severity(determined);
    item.fields.forEach((field) => {
      if (blocking) missingFields.add(field);
    });
    (item.version.followUpQuestions || []).forEach((question) => {
      followUps.push({ ...question, ruleVersionId: item.version.id, blocking });
    });
    if (blocking) {
      ruleStatus = worst(ruleStatus || determined, "INCOMPLETE");
      explanations.push({
        kind: "incomplete",
        ruleVersionId: item.version.id,
        text: `${item.version.name} cannot be resolved yet: ${item.fields.map((field) => factLabel(facts, field)).join(", ")} ${item.fields.length === 1 ? "is" : "are"} missing.`
      });
    }
  });

  if (!status) {
    // A product only counts as "having verified guidelines" when an administrator
    // has actually loaded something for it.
    const hasGuidelines = applicable.length > 0
      || (product.minIssueAge !== null && product.minIssueAge !== undefined)
      || (product.minFaceAmount !== null && product.minFaceAmount !== undefined)
      || (states || []).some((row) => row.productId === product.id && row.verified !== false)
      || (charts || []).length > 0;

    // Health facts the client actually reported. If any exist and this product
    // has no medical rules loaded, the engine cannot say anything about them —
    // reporting LEVEL here would be an overconfident guess dressed as a result.
    const reportedHealthFacts = Object.keys(facts).some((path) => {
      if (path.startsWith("condition.") && path.endsWith(".present") && facts[path].value === true) return true;
      if (path.startsWith("functional.") && facts[path].value === true) return true;
      return false;
    });

    if (!hasGuidelines) {
      status = "NO_VERIFIED_RULE";
      explanations.push({ kind: "no-rule", text: "No verified underwriting guidelines are currently stored for this product." });
    } else if (applicable.length === 0 && reportedHealthFacts) {
      status = "NO_VERIFIED_RULE";
      unverifiedAreas.push("medical");
      explanations.push({
        kind: "no-rule",
        text: "This client has reported health history, but no verified medical rule is stored for this product. The engine will not guess how this carrier treats it."
      });
    } else {
      status = ruleStatus || product.defaultBenefitType || "LEVEL";
      if (!ruleStatus) {
        if (applicable.length === 0) {
          unverifiedAreas.push("medical");
          explanations.push({
            kind: "no-rule",
            text: "No medical rules are stored for this product. Nothing in the recorded history was checked against carrier guidelines."
          });
        }
        explanations.push({
          kind: "default",
          text: `No stored rule downgrades this client, so this product's configured base benefit type (${RESULT_LABELS[product.defaultBenefitType || "LEVEL"]}) applies.`
        });
      }
    }
  }

  // Incomplete checks hold the product in INCOMPLETE unless it is already a
  // knockout, or already gray for lack of any verified guideline to apply.
  const incompleteCheck = checks.find((check) => check.status === "incomplete");
  if (status !== "INELIGIBLE" && status !== "NO_VERIFIED_RULE" && incompleteCheck) {
    status = worst(status, "INCOMPLETE");
    checks.filter((check) => check.status === "incomplete").forEach((check) => {
      explanations.push({ kind: "incomplete", text: check.explanation });
    });
  }
  if (status !== "INELIGIBLE" && status !== "NO_VERIFIED_RULE" && tobaccoCheck.status === "refer") {
    status = worst(status, "REFER");
    explanations.push({ kind: "refer", text: tobaccoCheck.explanation });
  }

  // Passing checks are explained too, so "Why?" shows the whole picture.
  checks.filter((check) => check.status === "pass").forEach((check) => {
    explanations.push({ kind: "check", text: check.explanation });
  });
  checks.filter((check) => check.status === "no-verified-rule").forEach((check) => {
    explanations.push({ kind: "no-rule", text: check.explanation });
  });

  const missingList = [...missingFields];
  const totalConsidered = missingList.length + checks.filter((check) => check.status === "pass").length + triggeredRules.length;
  const completeness = totalConsidered === 0 ? 0 : Math.round(((totalConsidered - missingList.length) / totalConsidered) * 100);

  return {
    productId: product.id,
    productName: product.name,
    carrierId: carrier.id,
    carrierName: carrier.displayName || carrier.legalName || carrier.abbreviation,
    carrierAbbreviation: carrier.abbreviation || null,
    carrierNameNeedsConfirmation: carrier.legalNameNeedsConfirmation === true,
    productType: product.productType || null,
    status,
    statusLabel: RESULT_LABELS[status],
    statusColor: RESULT_COLORS[status],
    benefitType: status === "INELIGIBLE" || status === "INCOMPLETE" || status === "NO_VERIFIED_RULE" ? null : status,
    maxFaceAmount: product.maxFaceAmount === undefined ? null : product.maxFaceAmount,
    minFaceAmount: product.minFaceAmount === undefined ? null : product.minFaceAmount,
    meetsRequestedFaceAmount: faceCheck.status === "pass",
    tobaccoClass: tobaccoCheck.tobaccoClass,
    eApplicationUrl: product.eApplicationUrl || null,
    agentPortalUrl: carrier.agentPortalUrl || null,
    guidelineEffectiveDate: product.effectiveDate || null,
    verificationStatus: product.verificationStatus || "unverified",
    demo: product.demo === true,
    demoNotice: product.demo === true ? product.demoNotice : null,
    checks: {
      state: stateCheck,
      age: ageCheck,
      faceAmount: faceCheck,
      build: buildCheck,
      tobacco: tobaccoCheck
    },
    unverifiedAreas,
    missingInformation: missingList.map((field) => ({ field, label: factLabel(facts, field) })),
    followUpQuestions: dedupeFollowUps(followUps),
    triggeredRules,
    explanations,
    completenessPercent: completeness,
    confidence: describeConfidence(missingList.length, unverifiedAreas.length),
    preferredOrder: carrier.preferredOrder === undefined || carrier.preferredOrder === null ? 999 : Number(carrier.preferredOrder)
  };
}

function dedupeFollowUps(followUps) {
  const seen = new Map();
  followUps.forEach((question) => {
    const key = question.field || question.key || question.text;
    const existing = seen.get(key);
    if (!existing) {
      seen.set(key, question);
      return;
    }
    // A blocking version of the same question wins.
    if (question.blocking && !existing.blocking) seen.set(key, question);
  });
  return [...seen.values()];
}

/**
 * Confidence describes INTAKE COMPLETENESS only. It is deliberately not an
 * approval probability, and the wording avoids implying one.
 */
function describeConfidence(missingCount, unverifiedCount) {
  if (unverifiedCount > 0 && missingCount === 0) {
    return { level: "limited", label: "Limited — some carrier guidelines are not yet loaded", missingCount, unverifiedCount };
  }
  if (missingCount === 0) return { level: "complete", label: "Complete intake — no open questions", missingCount, unverifiedCount };
  if (missingCount <= 2) return { level: "near-complete", label: `Nearly complete — ${missingCount} open question${missingCount === 1 ? "" : "s"}`, missingCount, unverifiedCount };
  return { level: "incomplete", label: `Incomplete — ${missingCount} open questions`, missingCount, unverifiedCount };
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

/**
 * Deterministic ranking. Every tiebreaker is explainable and none of them
 * consider commission: compensation is not an input to this function, and the
 * engine has no field for it.
 */
function rankResults(results, options = {}) {
  const preferCarrierOrder = options.preferredCarrierOrderEnabled !== false;
  return [...results].sort((a, b) => {
    const statusDelta = severity(a.status) - severity(b.status);
    if (statusDelta !== 0) return statusDelta;

    // Complete verified results before incomplete ones.
    const missingDelta = a.missingInformation.length - b.missingInformation.length;
    if (missingDelta !== 0) return missingDelta;

    // Products with fully verified guidelines outrank ones with gaps.
    const unverifiedDelta = a.unverifiedAreas.length - b.unverifiedAreas.length;
    if (unverifiedDelta !== 0) return unverifiedDelta;

    // Meeting the requested face amount matters more than a bigger maximum.
    const faceDelta = Number(b.meetsRequestedFaceAmount) - Number(a.meetsRequestedFaceAmount);
    if (faceDelta !== 0) return faceDelta;

    // Budget fit is only used when verified quote data exists for both products.
    const aBudget = a.budgetFit === undefined ? null : a.budgetFit;
    const bBudget = b.budgetFit === undefined ? null : b.budgetFit;
    if (aBudget !== null && bBudget !== null && aBudget !== bBudget) {
      return Number(bBudget) - Number(aBudget);
    }

    const questionDelta = a.followUpQuestions.filter((q) => q.blocking).length - b.followUpQuestions.filter((q) => q.blocking).length;
    if (questionDelta !== 0) return questionDelta;

    if (preferCarrierOrder) {
      const preferenceDelta = a.preferredOrder - b.preferredOrder;
      if (preferenceDelta !== 0) return preferenceDelta;
    }

    return String(a.carrierName).localeCompare(String(b.carrierName)) || String(a.productName).localeCompare(String(b.productName));
  });
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Evaluates a full snapshot.
 *
 * @param {object} snapshot {
 *   asOf, case, client, build, tobacco, conditions, answers, medications,
 *   functional, products: [{ product, carrier, states, charts, chartRows, ruleVersions }]
 * }
 */
function evaluateSnapshot(snapshot) {
  const asOf = snapshot.asOf || dates.todayISO();
  const facts = buildFacts(snapshot, asOf);
  const contradictions = detectContradictions(snapshot, facts, asOf);

  const results = (snapshot.products || []).map((entry) => evaluateProduct(entry, facts, asOf));
  const ranked = rankResults(results, snapshot.rankingOptions || {});

  const questionMap = new Map();
  ranked.forEach((result) => {
    result.followUpQuestions.forEach((question) => {
      const key = question.field || question.key || question.text;
      const existing = questionMap.get(key);
      if (existing) {
        existing.affectedProducts.push({ productId: result.productId, productName: result.productName, carrierName: result.carrierName });
        existing.blocking = existing.blocking || question.blocking;
        return;
      }
      questionMap.set(key, {
        key,
        field: question.field || null,
        text: question.text || question.label || key,
        blocking: Boolean(question.blocking),
        affectedProducts: [{ productId: result.productId, productName: result.productName, carrierName: result.carrierName }]
      });
    });
    result.missingInformation.forEach((item) => {
      if (questionMap.has(item.field)) return;
      questionMap.set(item.field, {
        key: item.field,
        field: item.field,
        text: `What is the client's ${item.label.toLowerCase()}?`,
        blocking: true,
        affectedProducts: [{ productId: result.productId, productName: result.productName, carrierName: result.carrierName }]
      });
    });
  });

  const questionsToAskNext = [...questionMap.values()].sort((a, b) => {
    if (a.blocking !== b.blocking) return a.blocking ? -1 : 1;
    return b.affectedProducts.length - a.affectedProducts.length;
  });

  return {
    asOf,
    calculatedAt: new Date().toISOString(),
    disclaimer: PLACEMENT_DISCLAIMER,
    demo: (snapshot.products || []).some((entry) => entry.product.demo === true),
    results: ranked,
    questionsToAskNext,
    contradictions,
    summary: {
      productsEvaluated: ranked.length,
      byStatus: RESULTS.reduce((accumulator, result) => {
        accumulator[result] = ranked.filter((item) => item.status === result).length;
        return accumulator;
      }, {}),
      openQuestions: questionsToAskNext.filter((question) => question.blocking).length,
      contradictionCount: contradictions.length
    }
  };
}

module.exports = {
  PLACEMENT_DISCLAIMER,
  RESULTS,
  RESULT_COLORS,
  RESULT_LABELS,
  RESULT_ORDER,
  classifyTobacco,
  evaluateGroup,
  evaluateSnapshot,
  isVersionEffective,
  rankResults,
  renderExplanation,
  severity
};
