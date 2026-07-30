"use strict";

/**
 * Carrier Navigator — build-chart lookup and validation.
 *
 * Build eligibility is decided by administrator-entered carrier build charts,
 * never by BMI. BMI is displayed to the agent as a reference number only.
 *
 * When no verified chart row covers a client's height/age/class combination the
 * result is NO_VERIFIED_RULE — not "eligible". An empty chart must never read as
 * a pass.
 */

const dates = require("./dates");

const CHART_STATUS = ["draft", "verified", "retired"];
const SEX_VALUES = ["any", "male", "female"];
const TOBACCO_CLASS_VALUES = ["any", "tobacco", "non-tobacco"];

function normalizeSex(value) {
  const text = String(value || "any").trim().toLowerCase();
  if (["m", "male"].includes(text)) return "male";
  if (["f", "female"].includes(text)) return "female";
  return "any";
}

function normalizeTobaccoClass(value) {
  const text = String(value || "any").trim().toLowerCase().replace(/\s+/g, "-");
  if (["tobacco", "smoker"].includes(text)) return "tobacco";
  if (["non-tobacco", "nontobacco", "non-smoker", "nonsmoker"].includes(text)) return "non-tobacco";
  return "any";
}

/** Is a chart usable for an evaluation performed on `asOf`? */
function isChartEffective(chart, asOf) {
  if (!chart) return false;
  if (chart.status !== "verified") return false;
  const now = dates.parseDate(asOf);
  if (!now) return false;
  const start = dates.parseDate(chart.effectiveDate);
  if (start && now.getTime() < start.getTime()) return false;
  const end = dates.parseDate(chart.expirationDate);
  if (end && now.getTime() > end.getTime()) return false;
  return true;
}

/** How many wildcard dimensions a row uses; fewer wildcards wins a priority tie. */
function specificity(row) {
  let score = 0;
  if (normalizeSex(row.sex) !== "any") score += 1;
  if (normalizeTobaccoClass(row.tobaccoClass) !== "any") score += 1;
  if (row.ageMin !== null && row.ageMin !== undefined) score += 1;
  if (row.ageMax !== null && row.ageMax !== undefined) score += 1;
  return score;
}

function rowMatches(row, { heightInches, age, sex, tobaccoClass }) {
  if (Number(row.heightInches) !== Number(heightInches)) return false;
  if (row.ageMin !== null && row.ageMin !== undefined && Number(age) < Number(row.ageMin)) return false;
  if (row.ageMax !== null && row.ageMax !== undefined && Number(age) > Number(row.ageMax)) return false;
  const rowSex = normalizeSex(row.sex);
  if (rowSex !== "any" && sex && normalizeSex(sex) !== rowSex) return false;
  if (rowSex !== "any" && !sex) return false;
  const rowClass = normalizeTobaccoClass(row.tobaccoClass);
  if (rowClass !== "any" && tobaccoClass && normalizeTobaccoClass(tobaccoClass) !== rowClass) return false;
  if (rowClass !== "any" && !tobaccoClass) return false;
  return true;
}

/**
 * Evaluates a client's build against a product's charts.
 *
 * @returns {object} {
 *   status: "pass" | "fail" | "incomplete" | "no-verified-rule",
 *   explanation, chartId, rowId, minWeight, maxWeight, missingFields[]
 * }
 */
function evaluateBuild({ charts, rows, heightInches, weightPounds, age, sex, tobaccoClass, amputation, asOf }) {
  const effectiveCharts = (charts || []).filter((chart) => isChartEffective(chart, asOf));
  if (!effectiveCharts.length) {
    return {
      status: "no-verified-rule",
      explanation: "No verified build chart is currently stored for this product.",
      missingFields: []
    };
  }

  const missingFields = [];
  if (heightInches === undefined || heightInches === null) missingFields.push("build.heightInches");
  if (weightPounds === undefined || weightPounds === null) missingFields.push("build.weightPounds");
  if (missingFields.length) {
    return {
      status: "incomplete",
      explanation: missingFields.length === 2
        ? "Height and weight are missing, so the build chart cannot be checked."
        : `${missingFields[0] === "build.heightInches" ? "Height is" : "Weight is"} missing, so the build chart cannot be checked.`,
      missingFields
    };
  }

  const chartIds = new Set(effectiveCharts.map((chart) => chart.id));
  const candidates = (rows || [])
    .filter((row) => chartIds.has(row.chartId) && row.status !== "retired")
    .filter((row) => rowMatches(row, { heightInches, age, sex, tobaccoClass }));

  if (!candidates.length) {
    // A chart exists but has no row for this height/age/class combination.
    const anyHeightRow = (rows || []).some((row) => chartIds.has(row.chartId) && Number(row.heightInches) === Number(heightInches));
    return {
      status: "no-verified-rule",
      explanation: anyHeightRow
        ? "The verified build chart has no row matching this client's age, sex, or tobacco class."
        : `The verified build chart has no row for a height of ${heightInches} inches.`,
      missingFields: []
    };
  }

  candidates.sort((a, b) => {
    const priorityDelta = Number(b.priority || 0) - Number(a.priority || 0);
    if (priorityDelta !== 0) return priorityDelta;
    return specificity(b) - specificity(a);
  });

  const row = candidates[0];
  const chart = effectiveCharts.find((item) => item.id === row.chartId);
  const weight = Number(weightPounds);
  const maxWeight = row.maxWeight === null || row.maxWeight === undefined ? null : Number(row.maxWeight);
  const minWeight = row.minWeight === null || row.minWeight === undefined ? null : Number(row.minWeight);

  const base = {
    chartId: row.chartId,
    rowId: row.id,
    minWeight,
    maxWeight,
    heightInches: Number(heightInches),
    weightPounds: weight,
    sourceDocumentId: chart ? chart.sourceDocumentId : null,
    sourcePage: row.sourcePage || (chart ? chart.sourcePage : null),
    amputationNote: amputation === true ? (chart && chart.amputationAdjustmentNotes) || null : null,
    missingFields: []
  };

  if (maxWeight !== null && weight > maxWeight) {
    return {
      ...base,
      status: "fail",
      explanation: `Weight of ${weight} lb exceeds this product's verified build limit of ${maxWeight} lb for a height of ${heightInches} inches.`
    };
  }
  if (minWeight !== null && weight < minWeight) {
    return {
      ...base,
      status: "fail",
      explanation: `Weight of ${weight} lb is below this product's verified build minimum of ${minWeight} lb for a height of ${heightInches} inches.`
    };
  }

  return {
    ...base,
    status: "pass",
    explanation: maxWeight !== null
      ? `Weight of ${weight} lb is within this product's verified build range for a height of ${heightInches} inches (${minWeight === null ? "no minimum" : `${minWeight} lb`} to ${maxWeight} lb).`
      : `Weight of ${weight} lb satisfies this product's verified build row for a height of ${heightInches} inches.`
  };
}

function agesOverlap(a, b) {
  const aMin = a.ageMin === null || a.ageMin === undefined ? -Infinity : Number(a.ageMin);
  const aMax = a.ageMax === null || a.ageMax === undefined ? Infinity : Number(a.ageMax);
  const bMin = b.ageMin === null || b.ageMin === undefined ? -Infinity : Number(b.ageMin);
  const bMax = b.ageMax === null || b.ageMax === undefined ? Infinity : Number(b.ageMax);
  return aMin <= bMax && bMin <= aMax;
}

/**
 * Validates a chart's rows before they can be marked verified.
 * Returns { errors: [], warnings: [] } — errors block verification.
 */
function validateChartRows(chart, rows) {
  const errors = [];
  const warnings = [];
  const list = rows || [];

  if (!list.length) {
    errors.push({ code: "empty-chart", message: "A build chart must contain at least one row." });
    return { errors, warnings };
  }

  list.forEach((row, index) => {
    const label = `Row ${index + 1} (height ${row.heightInches})`;
    const height = Number(row.heightInches);
    if (!Number.isFinite(height) || height <= 0) {
      errors.push({ code: "invalid-height", rowId: row.id, message: `${label}: height must be a positive number of inches.` });
    }
    const min = row.minWeight === null || row.minWeight === undefined ? null : Number(row.minWeight);
    const max = row.maxWeight === null || row.maxWeight === undefined ? null : Number(row.maxWeight);
    if (min !== null && (!Number.isFinite(min) || min <= 0)) {
      errors.push({ code: "invalid-min-weight", rowId: row.id, message: `${label}: minimum weight must be a positive number.` });
    }
    if (max !== null && (!Number.isFinite(max) || max <= 0)) {
      errors.push({ code: "invalid-max-weight", rowId: row.id, message: `${label}: maximum weight must be a positive number.` });
    }
    if (min !== null && max !== null && min > max) {
      errors.push({ code: "min-exceeds-max", rowId: row.id, message: `${label}: minimum weight ${min} is greater than maximum weight ${max}.` });
    }
    if (row.ageMin !== null && row.ageMin !== undefined && row.ageMax !== null && row.ageMax !== undefined && Number(row.ageMin) > Number(row.ageMax)) {
      errors.push({ code: "invalid-age-band", rowId: row.id, message: `${label}: minimum age is greater than maximum age.` });
    }
    if (chart && chart.status === "verified" && !row.sourcePage && !(chart.sourceDocumentId && chart.sourcePage)) {
      errors.push({ code: "missing-source", rowId: row.id, message: `${label}: every verified row needs a source document and page.` });
    }
  });

  // Overlapping rows are only acceptable when priorities break the tie explicitly.
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i];
      const b = list[j];
      if (Number(a.heightInches) !== Number(b.heightInches)) continue;
      if (normalizeSex(a.sex) !== normalizeSex(b.sex) && normalizeSex(a.sex) !== "any" && normalizeSex(b.sex) !== "any") continue;
      if (normalizeTobaccoClass(a.tobaccoClass) !== normalizeTobaccoClass(b.tobaccoClass)
        && normalizeTobaccoClass(a.tobaccoClass) !== "any" && normalizeTobaccoClass(b.tobaccoClass) !== "any") continue;
      if (!agesOverlap(a, b)) continue;
      if (Number(a.priority || 0) !== Number(b.priority || 0)) continue;
      errors.push({
        code: "overlapping-rows",
        rowId: b.id,
        message: `Rows ${i + 1} and ${j + 1} both cover height ${a.heightInches} for the same age band, sex, and tobacco class at the same priority. Give one a higher priority or narrow the bands.`
      });
    }
  }

  // Height gaps make a chart silently return "no verified rule" for real clients.
  const heights = [...new Set(list.map((row) => Number(row.heightInches)).filter((value) => Number.isFinite(value)))].sort((a, b) => a - b);
  for (let i = 1; i < heights.length; i += 1) {
    if (heights[i] - heights[i - 1] > 1) {
      warnings.push({
        code: "height-gap",
        message: `No rows between ${heights[i - 1]} and ${heights[i]} inches. Clients at those heights will return "no verified rule".`
      });
    }
  }

  return { errors, warnings };
}

/** Rejects a second verified chart whose effective window overlaps an existing one. */
function validateChartEffectiveDates(chart, siblingCharts) {
  const errors = [];
  if (chart.status !== "verified") return { errors };
  const start = dates.parseDate(chart.effectiveDate);
  if (!start) {
    errors.push({ code: "missing-effective-date", message: "A verified build chart needs an effective date." });
    return { errors };
  }
  const end = dates.parseDate(chart.expirationDate);
  if (end && end.getTime() < start.getTime()) {
    errors.push({ code: "invalid-effective-window", message: "The expiration date is before the effective date." });
  }
  (siblingCharts || [])
    .filter((other) => other.id !== chart.id && other.productId === chart.productId && other.status === "verified")
    .forEach((other) => {
      const otherStart = dates.parseDate(other.effectiveDate);
      const otherEnd = dates.parseDate(other.expirationDate);
      const startsBeforeOtherEnds = !otherEnd || start.getTime() <= otherEnd.getTime();
      const endsAfterOtherStarts = !end || !otherStart || end.getTime() >= otherStart.getTime();
      if (startsBeforeOtherEnds && endsAfterOtherStarts) {
        errors.push({
          code: "effective-date-conflict",
          message: `Effective window overlaps verified chart "${other.name}" (${other.effectiveDate} to ${other.expirationDate || "open"}). Retire or expire it first.`
        });
      }
    });
  return { errors };
}

module.exports = {
  CHART_STATUS,
  SEX_VALUES,
  TOBACCO_CLASS_VALUES,
  evaluateBuild,
  isChartEffective,
  normalizeSex,
  normalizeTobaccoClass,
  validateChartEffectiveDates,
  validateChartRows
};
