"use strict";

/**
 * Carrier Navigator — rule condition operators.
 *
 * Every operator is a pure function of (fact value, condition). There is no
 * model inference here and no defaulting of unknown facts to a convenient
 * answer: when a fact needed by an operator is absent, the operator returns
 * UNKNOWN and the engine turns that into an INCOMPLETE result plus a follow-up
 * question. Guessing would produce confident placements built on facts the
 * agent never collected.
 */

const dates = require("./dates");

/** Tri-state result. `null` means "the recorded facts cannot answer this". */
const UNKNOWN = null;

const OPERATORS = [
  "equals",
  "notEquals",
  "greaterThan",
  "greaterThanOrEqual",
  "lessThan",
  "lessThanOrEqual",
  "between",
  "in",
  "notIn",
  "exists",
  "doesNotExist",
  "isTrue",
  "isFalse",
  "beforeDate",
  "afterDate",
  "monthsSinceEvent",
  "yearsSinceEvent",
  "withinLookback",
  "outsideLookback"
];

/** Operators that answer from the ABSENCE of a fact and so never return UNKNOWN. */
const ABSENCE_OPERATORS = new Set(["exists", "doesNotExist"]);

const OPERATOR_LABELS = {
  equals: "equals",
  notEquals: "does not equal",
  greaterThan: "greater than",
  greaterThanOrEqual: "greater than or equal to",
  lessThan: "less than",
  lessThanOrEqual: "less than or equal to",
  between: "between",
  in: "in",
  notIn: "not in",
  exists: "exists",
  doesNotExist: "does not exist",
  isTrue: "is true",
  isFalse: "is false",
  beforeDate: "before",
  afterDate: "after",
  monthsSinceEvent: "months since event",
  yearsSinceEvent: "years since event",
  withinLookback: "within lookback period",
  outsideLookback: "outside lookback period"
};

const COMPARATORS = {
  equals: (a, b) => a === b,
  notEquals: (a, b) => a !== b,
  greaterThan: (a, b) => a > b,
  greaterThanOrEqual: (a, b) => a >= b,
  lessThan: (a, b) => a < b,
  lessThanOrEqual: (a, b) => a <= b
};

function isMissing(value) {
  return value === undefined || value === null || value === "";
}

function toNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (isMissing(value)) return null;
  const parsed = Number(String(value).trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function toBoolean(value) {
  if (typeof value === "boolean") return value;
  if (isMissing(value)) return null;
  const text = String(value).trim().toLowerCase();
  if (["true", "yes", "y", "1"].includes(text)) return true;
  if (["false", "no", "n", "0"].includes(text)) return false;
  return null;
}

function normalizeScalar(value) {
  if (typeof value === "string") return value.trim().toLowerCase();
  return value;
}

function toList(value) {
  if (Array.isArray(value)) return value.map(normalizeScalar);
  if (isMissing(value)) return [];
  return String(value)
    .split(/[|,]/)
    .map((part) => normalizeScalar(part))
    .filter((part) => part !== "");
}

function numericCompare(operator, actual, expected) {
  const left = toNumber(actual);
  const right = toNumber(expected);
  if (left === null || right === null) return UNKNOWN;
  return COMPARATORS[operator](left, right);
}

/**
 * Evaluates one condition.
 *
 * @param {object} condition  { field, operator, value, value2, comparator, boundary }
 * @param {*}      actual     the recorded fact value (undefined when never asked)
 * @param {string} asOf       ISO evaluation date, used by all date operators
 * @returns {true|false|null} null = UNKNOWN
 */
function evaluateCondition(condition, actual, asOf) {
  const operator = condition.operator;
  if (!OPERATORS.includes(operator)) {
    throw new Error(`Unsupported operator: ${operator}`);
  }

  if (operator === "exists") return !isMissing(actual);
  if (operator === "doesNotExist") return isMissing(actual);

  // Every remaining operator needs a recorded value to answer honestly.
  if (isMissing(actual)) return UNKNOWN;

  switch (operator) {
    case "equals":
    case "notEquals": {
      // Compare numerically when both sides are numeric so "60" matches 60.
      const left = toNumber(actual);
      const right = toNumber(condition.value);
      const matched = left !== null && right !== null
        ? left === right
        : normalizeScalar(actual) === normalizeScalar(condition.value);
      return operator === "equals" ? matched : !matched;
    }

    case "greaterThan":
    case "greaterThanOrEqual":
    case "lessThan":
    case "lessThanOrEqual":
      return numericCompare(operator, actual, condition.value);

    case "between": {
      const value = toNumber(actual);
      const low = toNumber(condition.value);
      const high = toNumber(condition.value2);
      if (value === null || low === null || high === null) return UNKNOWN;
      // Inclusive on both ends: carrier tables are written as "50 through 85".
      return value >= Math.min(low, high) && value <= Math.max(low, high);
    }

    case "in":
    case "notIn": {
      const haystack = toList(condition.value);
      if (!haystack.length) return UNKNOWN;
      const needles = Array.isArray(actual) ? actual.map(normalizeScalar) : [normalizeScalar(actual)];
      const matched = needles.some((needle) => haystack.includes(needle));
      return operator === "in" ? matched : !matched;
    }

    case "isTrue":
    case "isFalse": {
      const bool = toBoolean(actual);
      if (bool === null) return UNKNOWN;
      return operator === "isTrue" ? bool === true : bool === false;
    }

    case "beforeDate":
    case "afterDate": {
      const left = dates.parseDate(actual);
      const right = dates.parseDate(condition.value);
      if (!left || !right) return UNKNOWN;
      return operator === "beforeDate" ? left.getTime() < right.getTime() : left.getTime() > right.getTime();
    }

    case "monthsSinceEvent":
    case "yearsSinceEvent": {
      const elapsed = operator === "monthsSinceEvent"
        ? dates.monthsSince(actual, asOf)
        : dates.yearsSince(actual, asOf);
      if (elapsed === null) return UNKNOWN;
      const comparator = condition.comparator && COMPARATORS[condition.comparator]
        ? condition.comparator
        : "greaterThanOrEqual";
      return numericCompare(comparator, elapsed, condition.value);
    }

    case "withinLookback":
      return dates.withinLookback(actual, condition.value, asOf, condition.boundary || "inclusive");

    case "outsideLookback":
      return dates.outsideLookback(actual, condition.value, asOf, condition.boundary || "inclusive");

    default:
      return UNKNOWN;
  }
}

/** Plain-English rendering of a condition, used in "Why?" explanations. */
function describeCondition(condition, fieldLabel) {
  const label = fieldLabel || condition.field;
  const verb = OPERATOR_LABELS[condition.operator] || condition.operator;
  if (condition.operator === "between") return `${label} is ${verb} ${condition.value} and ${condition.value2}`;
  if (condition.operator === "exists") return `${label} has been recorded`;
  if (condition.operator === "doesNotExist") return `${label} has not been recorded`;
  if (condition.operator === "isTrue") return `${label} is yes`;
  if (condition.operator === "isFalse") return `${label} is no`;
  if (condition.operator === "withinLookback") return `${label} is within the last ${condition.value} months`;
  if (condition.operator === "outsideLookback") return `${label} is more than ${condition.value} months ago`;
  if (condition.operator === "monthsSinceEvent") {
    return `months since ${label} is ${OPERATOR_LABELS[condition.comparator || "greaterThanOrEqual"]} ${condition.value}`;
  }
  if (condition.operator === "yearsSinceEvent") {
    return `years since ${label} is ${OPERATOR_LABELS[condition.comparator || "greaterThanOrEqual"]} ${condition.value}`;
  }
  return `${label} ${verb} ${Array.isArray(condition.value) ? condition.value.join(", ") : condition.value}`;
}

module.exports = {
  ABSENCE_OPERATORS,
  COMPARATORS,
  OPERATORS,
  OPERATOR_LABELS,
  UNKNOWN,
  describeCondition,
  evaluateCondition,
  isMissing,
  toBoolean,
  toList,
  toNumber
};
