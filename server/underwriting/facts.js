"use strict";

/**
 * Carrier Navigator — case fact model.
 *
 * Flattens an underwriting case (client + build + tobacco + conditions +
 * medications + functional status) into a flat, addressable fact map that rules
 * reference by path, e.g. `condition.diabetes.diagnosisDate`.
 *
 * The critical distinction this file maintains is KNOWN-FALSE vs UNKNOWN.
 * A condition the agent explicitly screened and marked absent is `false`.
 * A condition nobody has asked about yet is absent from the map entirely, so
 * every operator touching it returns UNKNOWN and the product lands in
 * INCOMPLETE rather than silently passing.
 */

const dates = require("./dates");
const { CONDITION_BY_KEY, FUNCTIONAL_FIELDS, TOBACCO_PRODUCTS } = require("./conditions");

function put(map, path, value, label, options = {}) {
  if (value === undefined || value === null || value === "") return;
  map[path] = {
    path,
    value,
    label,
    approximate: Boolean(options.approximate),
    verified: options.verified !== false
  };
}

function totalHeightInches(build) {
  if (!build) return null;
  const feet = Number(build.heightFeet);
  const inches = Number(build.heightInches);
  if (!Number.isFinite(feet) && !Number.isFinite(inches)) return null;
  const total = (Number.isFinite(feet) ? feet : 0) * 12 + (Number.isFinite(inches) ? inches : 0);
  return total > 0 ? total : null;
}

function calculateBMI(heightInches, weightPounds) {
  const height = Number(heightInches);
  const weight = Number(weightPounds);
  if (!Number.isFinite(height) || !Number.isFinite(weight) || height <= 0 || weight <= 0) return null;
  return Math.round((703 * weight) / (height * height) * 10) / 10;
}

/**
 * Builds the fact map for a case.
 *
 * @param {object} bundle { case, client, build, tobacco, conditions, answers, medications, functional }
 * @param {string} asOf   ISO evaluation date
 */
function buildFacts(bundle, asOf = dates.todayISO()) {
  const facts = {};
  const record = bundle.case || {};
  const client = bundle.client || {};
  const build = bundle.build || null;
  const tobacco = bundle.tobacco || null;
  const conditions = bundle.conditions || [];
  const answers = bundle.answers || [];
  const medications = bundle.medications || [];
  const functional = bundle.functional || null;

  // --- Section A: client -----------------------------------------------------
  const age = dates.ageOn(client.dateOfBirth, asOf);
  put(facts, "client.dateOfBirth", dates.toISODate(client.dateOfBirth), "Date of birth");
  put(facts, "client.age", age, "Age");
  put(facts, "client.state", client.state ? String(client.state).toUpperCase() : null, "State");
  put(facts, "client.sex", client.sex, "Sex / rating class");
  put(facts, "case.requestedFaceAmount", record.requestedFaceAmount, "Requested coverage amount");
  put(facts, "case.monthlyBudget", record.monthlyBudget, "Maximum monthly budget");

  // --- Section B: build ------------------------------------------------------
  const heightInches = totalHeightInches(build);
  put(facts, "build.heightInches", heightInches, "Height");
  put(facts, "build.weightPounds", build ? build.weightPounds : null, "Weight");
  const bmi = calculateBMI(heightInches, build ? build.weightPounds : null);
  // BMI is reference-only. Build eligibility comes from carrier build charts.
  put(facts, "build.bmi", bmi, "BMI (reference only)");
  if (build && build.recentUnexplainedWeightLoss !== undefined && build.recentUnexplainedWeightLoss !== null) {
    put(facts, "build.recentUnexplainedWeightLoss", build.recentUnexplainedWeightLoss, "Recent unexplained weight loss");
  }
  put(facts, "build.weightLossPounds", build ? build.weightLossPounds : null, "Pounds recently lost");
  if (build && build.amputation !== undefined && build.amputation !== null) {
    put(facts, "build.amputation", build.amputation, "Amputation");
  }

  // --- Section C: tobacco ----------------------------------------------------
  if (tobacco) {
    let anyUse = tobacco.neverUsed === true ? false : null;
    TOBACCO_PRODUCTS.forEach((product) => {
      const used = tobacco.products ? tobacco.products[product.key] : undefined;
      if (used === undefined || used === null) return;
      put(facts, `tobacco.${product.key}`, used, product.label);
      if (used === true) anyUse = true;
      if (used === false && anyUse === null) anyUse = false;
    });
    if (anyUse !== null) put(facts, "tobacco.anyUse", anyUse, "Any tobacco or nicotine use");
    put(facts, "tobacco.lastUsedDate", dates.toISODate(tobacco.lastUsedDate), "Date tobacco last used", {
      approximate: Boolean(tobacco.lastUsedDateApproximate)
    });
    const monthsSinceTobacco = dates.monthsSince(tobacco.lastUsedDate, asOf);
    put(facts, "tobacco.monthsSinceLastUse", monthsSinceTobacco, "Months since tobacco last used");
    put(facts, "tobacco.frequency", tobacco.frequency, "Tobacco frequency");
  }

  // --- Section D: medical conditions ----------------------------------------
  const screening = record.conditionScreening || {};
  const screenedKeys = new Set(screening.screenedKeys || []);
  const answersByCondition = new Map();
  answers.forEach((answer) => {
    if (!answersByCondition.has(answer.conditionId)) answersByCondition.set(answer.conditionId, []);
    answersByCondition.get(answer.conditionId).push(answer);
  });

  const recordedKeys = new Set();
  conditions.forEach((item) => {
    const key = item.conditionKey;
    const definition = CONDITION_BY_KEY.get(key);
    const label = definition ? definition.label : key;
    recordedKeys.add(key);

    const presence = item.presence || "none";
    const present = presence === "present" || presence === "historical";
    put(facts, `condition.${key}.present`, present, label);
    put(facts, `condition.${key}.active`, presence === "present", `${label} (currently present)`);
    put(facts, `condition.${key}.historical`, presence === "historical", `${label} (historical)`);

    if (!present) return;

    put(facts, `condition.${key}.diagnosisDate`, dates.toISODate(item.diagnosisDate), `${label} diagnosis date`, {
      approximate: Boolean(item.approximateDates && item.approximateDates.diagnosisDate)
    });
    put(facts, `condition.${key}.monthsSinceDiagnosis`, dates.monthsSince(item.diagnosisDate, asOf), `Months since ${label} diagnosis`);
    put(facts, `condition.${key}.lastEpisodeDate`, dates.toISODate(item.lastEpisodeDate), `${label} most recent episode`, {
      approximate: Boolean(item.approximateDates && item.approximateDates.lastEpisodeDate)
    });
    put(facts, `condition.${key}.monthsSinceLastEpisode`, dates.monthsSince(item.lastEpisodeDate, asOf), `Months since ${label} episode`);
    put(facts, `condition.${key}.lastHospitalizationDate`, dates.toISODate(item.lastHospitalizationDate), `${label} last hospitalization`, {
      approximate: Boolean(item.approximateDates && item.approximateDates.lastHospitalizationDate)
    });
    put(facts, `condition.${key}.monthsSinceLastHospitalization`, dates.monthsSince(item.lastHospitalizationDate, asOf), `Months since ${label} hospitalization`);
    put(facts, `condition.${key}.currentStatus`, item.currentStatus, `${label} current status`);
    put(facts, `condition.${key}.treatment`, item.treatment, `${label} treatment`);
    put(facts, `condition.${key}.medication`, item.medication, `${label} medication`);
    if (Array.isArray(item.complications) && item.complications.length) {
      put(facts, `condition.${key}.complications`, item.complications, `${label} complications`);
    }

    (answersByCondition.get(item.id) || []).forEach((answer) => {
      const followUp = definition && definition.followUps.find((question) => question.key === answer.questionKey);
      put(facts, `condition.${key}.answers.${answer.questionKey}`, answer.value, followUp ? followUp.label : answer.questionKey, {
        approximate: Boolean(answer.approximate)
      });
      // Date-typed answers also expose elapsed time so lookback rules can use them.
      if (followUp && followUp.type === "date") {
        const months = dates.monthsSince(answer.value, asOf);
        put(facts, `condition.${key}.answers.${answer.questionKey}.monthsSince`, months, `Months since ${followUp.label}`);
      }
    });
  });

  // Conditions the agent explicitly screened and cleared are KNOWN-FALSE.
  // Everything else stays absent so rules referencing it report UNKNOWN.
  const screenAll = screening.screenedAll === true;
  CONDITION_BY_KEY.forEach((definition, key) => {
    if (recordedKeys.has(key)) return;
    if (screenAll || screenedKeys.has(key)) {
      put(facts, `condition.${key}.present`, false, definition.label);
      put(facts, `condition.${key}.active`, false, `${definition.label} (currently present)`);
      put(facts, `condition.${key}.historical`, false, `${definition.label} (historical)`);
    }
  });

  // --- Section E: medications ------------------------------------------------
  const activeMeds = medications.filter((item) => item.active !== false);
  put(facts, "medication.count", activeMeds.length, "Active medication count");
  if (activeMeds.length) {
    put(facts, "medication.names", activeMeds.map((item) => String(item.name || "").toLowerCase()), "Active medications");
  }
  put(facts, "medication.unknownReasonCount", medications.filter((item) => item.reasonUnknown === true).length, "Medications with an unknown reason");

  // --- Section F: functional status -----------------------------------------
  if (functional) {
    let adlCount = 0;
    FUNCTIONAL_FIELDS.forEach((field) => {
      const value = functional[field.key];
      if (value === undefined || value === null) return;
      put(facts, `functional.${field.key}`, value, field.label);
      if (value === true && field.key.startsWith("needsHelp")) adlCount += 1;
    });
    put(facts, "functional.adlCount", adlCount, "Number of ADLs needing help");
  }

  return facts;
}

/** Reads a fact value by path, or undefined when the fact has never been recorded. */
function factValue(facts, path) {
  const entry = facts[path];
  return entry ? entry.value : undefined;
}

function factLabel(facts, path) {
  const entry = facts[path];
  if (entry && entry.label) return entry.label;
  return humanizePath(path);
}

/** Turns `condition.heartAttack.diagnosisDate` into "Heart attack diagnosis date". */
function humanizePath(path) {
  const parts = String(path).split(".");
  if (parts[0] === "condition" && parts[1]) {
    const definition = CONDITION_BY_KEY.get(parts[1]);
    const label = definition ? definition.label : parts[1];
    const suffix = parts.slice(2).join(" ").replace(/([A-Z])/g, " $1").trim().toLowerCase();
    return suffix ? `${label} ${suffix}` : label;
  }
  return parts
    .slice(-1)[0]
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, (char) => char.toUpperCase())
    .trim();
}

/**
 * Detects internally inconsistent answers so the agent can fix them before
 * evaluating. These are contradictions in the intake itself — they are never
 * carrier judgements.
 */
function detectContradictions(bundle, facts, asOf = dates.todayISO()) {
  const problems = [];
  const client = bundle.client || {};
  const record = bundle.case || {};
  const tobacco = bundle.tobacco || null;
  const build = bundle.build || null;
  const functional = bundle.functional || null;
  const conditions = bundle.conditions || [];
  const byKey = new Map(conditions.map((item) => [item.conditionKey, item]));

  const flag = (field, message) => problems.push({ field, message });

  const age = factValue(facts, "client.age");
  if (age !== undefined && (age < 0 || age > 120)) {
    flag("client.dateOfBirth", `The date of birth produces an age of ${age}. Confirm the date of birth.`);
  }
  if (client.dateOfBirth && dates.parseDate(client.dateOfBirth) && dates.monthsSince(client.dateOfBirth, asOf) < 0) {
    flag("client.dateOfBirth", "The date of birth is in the future.");
  }
  if (record.requestedFaceAmount !== undefined && record.requestedFaceAmount !== null && Number(record.requestedFaceAmount) <= 0) {
    flag("case.requestedFaceAmount", "The requested coverage amount must be greater than zero.");
  }

  if (tobacco && tobacco.neverUsed === true) {
    const used = TOBACCO_PRODUCTS.filter((product) => tobacco.products && tobacco.products[product.key] === true);
    if (used.length) {
      flag("tobacco", `"Never used" is checked but ${used.map((product) => product.label.toLowerCase()).join(", ")} is also marked as used.`);
    }
  }
  if (tobacco && tobacco.lastUsedDate && dates.monthsSince(tobacco.lastUsedDate, asOf) < 0) {
    flag("tobacco.lastUsedDate", "The date tobacco was last used is in the future.");
  }

  if (build && build.recentUnexplainedWeightLoss === false && Number(build.weightLossPounds) > 0) {
    flag("build.weightLossPounds", "Recent weight loss is marked \"no\" but a pound amount was entered.");
  }
  if (build && build.amputation === true && byKey.get("amputation") && byKey.get("amputation").presence === "none") {
    flag("build.amputation", "The build section reports an amputation but the amputation condition is marked as not present.");
  }

  conditions.forEach((item) => {
    const definition = CONDITION_BY_KEY.get(item.conditionKey);
    const label = definition ? definition.label : item.conditionKey;
    if (item.presence === "none") return;
    if (item.diagnosisDate && dates.monthsSince(item.diagnosisDate, asOf) < 0) {
      flag(`condition.${item.conditionKey}.diagnosisDate`, `The ${label.toLowerCase()} diagnosis date is in the future.`);
    }
    if (item.lastEpisodeDate && dates.monthsSince(item.lastEpisodeDate, asOf) < 0) {
      flag(`condition.${item.conditionKey}.lastEpisodeDate`, `The ${label.toLowerCase()} episode date is in the future.`);
    }
    if (item.diagnosisDate && item.lastEpisodeDate) {
      const diagnosis = dates.parseDate(item.diagnosisDate);
      const episode = dates.parseDate(item.lastEpisodeDate);
      if (diagnosis && episode && episode.getTime() < diagnosis.getTime()) {
        flag(`condition.${item.conditionKey}.lastEpisodeDate`, `The ${label.toLowerCase()} episode date is before the diagnosis date.`);
      }
    }
    if (item.presence === "historical" && item.currentStatus === "Uncontrolled") {
      flag(`condition.${item.conditionKey}.currentStatus`, `${label} is marked historical but the current status is "Uncontrolled".`);
    }
  });

  // Cross-section consistency: a dependent condition present while its parent is cleared.
  const dependencies = [
    ["insulinUse", "diabetes", "Insulin use is recorded but diabetes is marked as not present."],
    ["dialysis", "kidneyDisease", "Dialysis is recorded but kidney disease is marked as not present."],
    ["retinopathy", "diabetes", "Retinopathy is recorded but diabetes is marked as not present."],
    ["neuropathy", "diabetes", "Neuropathy is recorded but diabetes is marked as not present."]
  ];
  dependencies.forEach(([childKey, parentKey, message]) => {
    const child = byKey.get(childKey);
    const parent = byKey.get(parentKey);
    if (child && child.presence !== "none" && parent && parent.presence === "none") {
      flag(`condition.${parentKey}.present`, message);
    }
  });

  if (functional) {
    const functionalPairs = [
      ["nursingHome", "nursingHomeResidence", "Functional status reports a nursing home but the nursing-home condition is marked as not present."],
      ["hospice", "hospice", "Functional status reports hospice but the hospice condition is marked as not present."],
      ["usesWheelchair", "wheelchairUse", "Functional status reports wheelchair use but the wheelchair condition is marked as not present."]
    ];
    functionalPairs.forEach(([functionalKey, conditionKey, message]) => {
      const conditionRecord = byKey.get(conditionKey);
      if (functional[functionalKey] === true && conditionRecord && conditionRecord.presence === "none") {
        flag(`functional.${functionalKey}`, message);
      }
    });
  }

  return problems;
}

module.exports = {
  buildFacts,
  calculateBMI,
  detectContradictions,
  factLabel,
  factValue,
  humanizePath,
  totalHeightInches
};
