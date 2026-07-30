"use strict";

/**
 * Carrier Navigator — server-side validation.
 *
 * Hand-rolled rather than Zod because this repository ships with zero runtime
 * dependencies and the existing server is plain `node:http`. The contract is the
 * same: every write is validated on the server, and the client is never trusted
 * to have done it.
 */

const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA",
  "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM",
  "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA",
  "WV", "WI", "WY"
];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

class ValidationError extends Error {
  constructor(issues) {
    super("Validation failed");
    this.name = "ValidationError";
    this.issues = issues;
  }
}

function createValidator(input) {
  const issues = [];
  const output = {};
  const source = input && typeof input === "object" ? input : {};

  const api = {
    string(field, { required = false, max = 500, into = field, trim = true } = {}) {
      const raw = source[field];
      if (raw === undefined || raw === null || raw === "") {
        if (required) issues.push({ field, message: `${field} is required.` });
        return api;
      }
      let value = String(raw);
      if (trim) value = value.trim();
      if (value.length > max) {
        issues.push({ field, message: `${field} must be ${max} characters or fewer.` });
        return api;
      }
      output[into] = value;
      return api;
    },

    number(field, { required = false, min = null, max = null, integer = false, into = field } = {}) {
      const raw = source[field];
      if (raw === undefined || raw === null || raw === "") {
        if (required) issues.push({ field, message: `${field} is required.` });
        return api;
      }
      const value = Number(String(raw).replace(/[$,]/g, ""));
      if (!Number.isFinite(value)) {
        issues.push({ field, message: `${field} must be a number.` });
        return api;
      }
      if (integer && !Number.isInteger(value)) {
        issues.push({ field, message: `${field} must be a whole number.` });
        return api;
      }
      if (min !== null && value < min) {
        issues.push({ field, message: `${field} must be at least ${min}.` });
        return api;
      }
      if (max !== null && value > max) {
        issues.push({ field, message: `${field} must be at most ${max}.` });
        return api;
      }
      output[into] = value;
      return api;
    },

    boolean(field, { required = false, into = field } = {}) {
      const raw = source[field];
      if (raw === undefined || raw === null || raw === "") {
        if (required) issues.push({ field, message: `${field} is required.` });
        return api;
      }
      if (typeof raw === "boolean") {
        output[into] = raw;
        return api;
      }
      const text = String(raw).trim().toLowerCase();
      if (["true", "yes", "1"].includes(text)) output[into] = true;
      else if (["false", "no", "0"].includes(text)) output[into] = false;
      else issues.push({ field, message: `${field} must be true or false.` });
      return api;
    },

    date(field, { required = false, into = field } = {}) {
      const raw = source[field];
      if (raw === undefined || raw === null || raw === "") {
        if (required) issues.push({ field, message: `${field} is required.` });
        return api;
      }
      const value = String(raw).trim().slice(0, 10);
      if (!DATE_PATTERN.test(value) || Number.isNaN(Date.parse(value))) {
        issues.push({ field, message: `${field} must be a date in YYYY-MM-DD format.` });
        return api;
      }
      output[into] = value;
      return api;
    },

    state(field, { required = false, into = field } = {}) {
      const raw = source[field];
      if (raw === undefined || raw === null || raw === "") {
        if (required) issues.push({ field, message: `${field} is required.` });
        return api;
      }
      const value = String(raw).trim().toUpperCase();
      if (!US_STATES.includes(value)) {
        issues.push({ field, message: `${field} must be a two-letter US state code.` });
        return api;
      }
      output[into] = value;
      return api;
    },

    enum(field, allowed, { required = false, into = field } = {}) {
      const raw = source[field];
      if (raw === undefined || raw === null || raw === "") {
        if (required) issues.push({ field, message: `${field} is required.` });
        return api;
      }
      const value = String(raw).trim();
      if (!allowed.includes(value)) {
        issues.push({ field, message: `${field} must be one of: ${allowed.join(", ")}.` });
        return api;
      }
      output[into] = value;
      return api;
    },

    array(field, { required = false, into = field, maxLength = 200, itemMax = 200 } = {}) {
      const raw = source[field];
      if (raw === undefined || raw === null) {
        if (required) issues.push({ field, message: `${field} is required.` });
        return api;
      }
      if (!Array.isArray(raw)) {
        issues.push({ field, message: `${field} must be a list.` });
        return api;
      }
      if (raw.length > maxLength) {
        issues.push({ field, message: `${field} may contain at most ${maxLength} entries.` });
        return api;
      }
      output[into] = raw.map((item) => (typeof item === "string" ? item.trim().slice(0, itemMax) : item));
      return api;
    },

    object(field, { required = false, into = field } = {}) {
      const raw = source[field];
      if (raw === undefined || raw === null) {
        if (required) issues.push({ field, message: `${field} is required.` });
        return api;
      }
      if (typeof raw !== "object" || Array.isArray(raw)) {
        issues.push({ field, message: `${field} must be an object.` });
        return api;
      }
      output[into] = raw;
      return api;
    },

    custom(field, test, message) {
      if (!test(source[field], source)) issues.push({ field, message });
      return api;
    },

    result() {
      if (issues.length) throw new ValidationError(issues);
      return output;
    },

    issues() {
      return issues;
    }
  };

  return api;
}

/**
 * Strips health information from any object before it can reach a log line.
 * Application logs must never carry diagnoses, medications, or free-text notes.
 */
const PHI_KEYS = new Set([
  "conditions", "conditionKey", "diagnosisDate", "lastEpisodeDate", "lastHospitalizationDate",
  "treatment", "medication", "medications", "complications", "notes", "currentStatus",
  "transcript", "answers", "value", "healthHistorySummary", "draftCrmNote", "a1c",
  "firstName", "lastName", "phone", "dateOfBirth", "email", "name"
]);

function redactForLog(value, depth = 0) {
  if (depth > 4) return "[depth-limit]";
  if (Array.isArray(value)) return `[${value.length} items]`;
  if (value === null || typeof value !== "object") return value;
  const output = {};
  Object.keys(value).forEach((key) => {
    if (PHI_KEYS.has(key)) {
      output[key] = "[redacted]";
      return;
    }
    output[key] = redactForLog(value[key], depth + 1);
  });
  return output;
}

module.exports = { DATE_PATTERN, PHI_KEYS, US_STATES, ValidationError, createValidator, redactForLog };
