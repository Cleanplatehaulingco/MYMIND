"use strict";

/**
 * Carrier Navigator — CSV import/export.
 *
 * Imports always land as DRAFT records. Nothing imported from a spreadsheet
 * becomes an active underwriting rule until a human administrator verifies it
 * against the source document, so a typo in a CSV cannot silently change where
 * clients get placed.
 */

const buildCharts = require("./build-charts");

/** RFC 4180-ish parser: handles quoted fields, embedded commas, and CRLF. */
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const input = String(text || "").replace(/^﻿/, "");

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") {
      field += char;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((entry) => entry.some((value) => String(value).trim() !== ""));
}

/** Parses CSV text into objects keyed by header name. */
function parseCSVObjects(text) {
  const rows = parseCSV(text);
  if (!rows.length) return { headers: [], records: [] };
  const headers = rows[0].map((header) => String(header).trim());
  const records = rows.slice(1).map((row, index) => {
    const record = { __line: index + 2 };
    headers.forEach((header, position) => {
      record[header] = row[position] === undefined ? "" : String(row[position]).trim();
    });
    return record;
  });
  return { headers, records };
}

function escapeCSVValue(value) {
  if (value === null || value === undefined) return "";
  const text = Array.isArray(value) ? value.join("|") : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCSV(headers, records) {
  const lines = [headers.join(",")];
  records.forEach((record) => {
    lines.push(headers.map((header) => escapeCSVValue(record[header])).join(","));
  });
  return `${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

const TEMPLATES = {
  carriers: {
    filename: "carriers-template.csv",
    headers: ["abbreviation", "display_name", "legal_name", "agent_portal_url", "e_application_url", "contracting_notes", "admin_notes", "preferred_order", "enabled"],
    sample: [{
      abbreviation: "EXAMPLE",
      display_name: "Example Carrier",
      legal_name: "Leave blank if unconfirmed — the app will flag it for administrator confirmation",
      agent_portal_url: "https://portal.example.com",
      e_application_url: "https://eapp.example.com",
      contracting_notes: "Contracting contact and requirements",
      admin_notes: "Internal notes",
      preferred_order: 1,
      enabled: "true"
    }]
  },
  products: {
    filename: "products-template.csv",
    headers: ["carrier_abbreviation", "product_name", "issuing_company", "product_type", "min_issue_age", "max_issue_age", "min_face_amount", "max_face_amount", "benefit_types", "tobacco_classes", "tobacco_lookback_months", "marijuana_treated_as", "default_benefit_type", "e_application_url", "effective_date", "expiration_date", "active"],
    sample: [{
      carrier_abbreviation: "EXAMPLE",
      product_name: "Example Final Expense",
      issuing_company: "Exact issuing company from the carrier guide",
      product_type: "Final expense whole life",
      min_issue_age: 50,
      max_issue_age: 85,
      min_face_amount: 2000,
      max_face_amount: 25000,
      benefit_types: "LEVEL|GRADED|MODIFIED",
      tobacco_classes: "tobacco|non-tobacco",
      tobacco_lookback_months: "leave blank when the carrier has no quit-date lookback",
      marijuana_treated_as: "tobacco | non-tobacco | unspecified",
      default_benefit_type: "LEVEL",
      e_application_url: "https://eapp.example.com/fe",
      effective_date: "2026-01-01",
      expiration_date: "",
      active: "true"
    }]
  },
  stateAvailability: {
    filename: "state-availability-template.csv",
    headers: ["carrier_abbreviation", "product_name", "state", "available", "notes"],
    sample: [{ carrier_abbreviation: "EXAMPLE", product_name: "Example Final Expense", state: "TX", available: "true", notes: "" }]
  },
  buildCharts: {
    filename: "build-charts-template.csv",
    headers: ["carrier_abbreviation", "product_name", "chart_name", "effective_date", "expiration_date", "height_inches", "min_weight", "max_weight", "age_min", "age_max", "sex", "tobacco_class", "priority", "source_page", "amputation_notes"],
    sample: [
      { carrier_abbreviation: "EXAMPLE", product_name: "Example Final Expense", chart_name: "2026 build chart", effective_date: "2026-01-01", expiration_date: "", height_inches: 60, min_weight: 90, max_weight: 205, age_min: "", age_max: "", sex: "any", tobacco_class: "any", priority: 0, source_page: "p.12", amputation_notes: "" },
      { carrier_abbreviation: "EXAMPLE", product_name: "Example Final Expense", chart_name: "2026 build chart", effective_date: "2026-01-01", expiration_date: "", height_inches: 61, min_weight: 92, max_weight: 212, age_min: "", age_max: "", sex: "any", tobacco_class: "any", priority: 0, source_page: "p.12", amputation_notes: "" }
    ]
  },
  rules: {
    filename: "underwriting-rules-template.csv",
    headers: ["carrier_abbreviation", "product_name", "rule_name", "category", "priority", "applicable_states", "condition_logic", "conditions", "required_fields", "result", "explanation_template", "follow_up_questions", "effective_start_date", "effective_end_date", "source_page"],
    sample: [{
      carrier_abbreviation: "EXAMPLE",
      product_name: "Example Final Expense",
      rule_name: "Heart attack within 24 months",
      category: "medical",
      priority: 60,
      applicable_states: "leave blank for all states, or TX|FL|GA",
      condition_logic: "AND",
      conditions: "condition.heartAttack.present isTrue ; condition.heartAttack.lastEpisodeDate withinLookback 24",
      required_fields: "condition.heartAttack.lastEpisodeDate",
      result: "GRADED",
      explanation_template: "A heart attack on {{condition.heartAttack.lastEpisodeDate}} falls inside the 24-month lookback.",
      follow_up_questions: "condition.heartAttack.lastEpisodeDate = When was the most recent heart attack?",
      effective_start_date: "2026-01-01",
      effective_end_date: "",
      source_page: "p.7"
    }]
  }
};

function renderTemplate(name) {
  const template = TEMPLATES[name];
  if (!template) return null;
  return { filename: template.filename, csv: toCSV(template.headers, template.sample) };
}

// ---------------------------------------------------------------------------
// Parsers
// ---------------------------------------------------------------------------

function parseBoolean(value, fallback = null) {
  const text = String(value === undefined || value === null ? "" : value).trim().toLowerCase();
  if (text === "") return fallback;
  if (["true", "yes", "y", "1"].includes(text)) return true;
  if (["false", "no", "n", "0"].includes(text)) return false;
  return fallback;
}

function parseNumber(value, fallback = null) {
  const text = String(value === undefined || value === null ? "" : value).trim();
  if (text === "") return fallback;
  const parsed = Number(text.replace(/[$,]/g, ""));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseList(value) {
  return String(value || "")
    .split("|")
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Parses the compact condition syntax used in the rules CSV:
 *   `field operator value [; field operator value ...]`
 * Values containing spaces are quoted. Anything unparseable is reported as a
 * row error rather than being silently dropped.
 */
function parseConditionExpression(text) {
  const errors = [];
  const conditions = String(text || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(\S+)\s+(\S+)(?:\s+(.*))?$/);
      if (!match) {
        errors.push(`Cannot parse condition "${part}".`);
        return null;
      }
      const [, field, operator, rawValue] = match;
      const condition = { field, operator };
      if (rawValue !== undefined && rawValue !== "") {
        const value = rawValue.trim().replace(/^"|"$/g, "");
        if (value.includes("|")) condition.value = parseList(value);
        else if (/^-?\d+(\.\d+)?$/.test(value)) condition.value = Number(value);
        else condition.value = value;
      }
      return condition;
    })
    .filter(Boolean);
  return { conditions, errors };
}

/** `field = question text ; field = question text` */
function parseFollowUpQuestions(text) {
  return String(text || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const index = part.indexOf("=");
      if (index === -1) return { key: part, field: null, text: part };
      const field = part.slice(0, index).trim();
      return { key: field, field, text: part.slice(index + 1).trim() };
    });
}

/**
 * Parses a build-chart CSV into charts + rows, validating before anything is
 * written. Returns { charts, rows, errors, warnings }.
 */
function parseBuildChartCSV(text, { resolveProductId }) {
  const { records } = parseCSVObjects(text);
  const errors = [];
  const warnings = [];
  const chartsByKey = new Map();

  records.forEach((record) => {
    const productId = resolveProductId(record.carrier_abbreviation, record.product_name);
    if (!productId) {
      errors.push({ line: record.__line, message: `No product found for carrier "${record.carrier_abbreviation}" and product "${record.product_name}".` });
      return;
    }
    const chartKey = `${productId}::${record.chart_name || "Imported chart"}::${record.effective_date || ""}`;
    if (!chartsByKey.has(chartKey)) {
      chartsByKey.set(chartKey, {
        chart: {
          productId,
          name: record.chart_name || "Imported chart",
          effectiveDate: record.effective_date || null,
          expirationDate: record.expiration_date || null,
          sourcePage: record.source_page || null,
          amputationAdjustmentNotes: record.amputation_notes || "",
          // Imports are never auto-verified.
          status: "draft"
        },
        rows: []
      });
    }
    const entry = chartsByKey.get(chartKey);
    const heightInches = parseNumber(record.height_inches);
    if (heightInches === null) {
      errors.push({ line: record.__line, message: "height_inches is required and must be a number." });
      return;
    }
    entry.rows.push({
      heightInches,
      minWeight: parseNumber(record.min_weight),
      maxWeight: parseNumber(record.max_weight),
      ageMin: parseNumber(record.age_min),
      ageMax: parseNumber(record.age_max),
      sex: buildCharts.normalizeSex(record.sex),
      tobaccoClass: buildCharts.normalizeTobaccoClass(record.tobacco_class),
      priority: parseNumber(record.priority, 0),
      sourcePage: record.source_page || null,
      status: "draft",
      __line: record.__line
    });
  });

  const result = { charts: [], rows: [], errors, warnings };
  chartsByKey.forEach((entry) => {
    const validation = buildCharts.validateChartRows(entry.chart, entry.rows);
    validation.errors.forEach((error) => errors.push({ message: `${entry.chart.name}: ${error.message}`, code: error.code }));
    validation.warnings.forEach((warning) => warnings.push({ message: `${entry.chart.name}: ${warning.message}`, code: warning.code }));
    result.charts.push(entry.chart);
    entry.rows.forEach((row) => result.rows.push({ ...row, __chartName: entry.chart.name }));
  });
  return result;
}

function parseRulesCSV(text, { resolveProductId, resolveCarrierId }) {
  const { records } = parseCSVObjects(text);
  const errors = [];
  const drafts = [];

  records.forEach((record) => {
    const productId = resolveProductId(record.carrier_abbreviation, record.product_name);
    const carrierId = resolveCarrierId(record.carrier_abbreviation);
    if (!productId || !carrierId) {
      errors.push({ line: record.__line, message: `No product found for carrier "${record.carrier_abbreviation}" and product "${record.product_name}".` });
      return;
    }
    const parsed = parseConditionExpression(record.conditions);
    parsed.errors.forEach((message) => errors.push({ line: record.__line, message }));
    if (!parsed.conditions.length) {
      errors.push({ line: record.__line, message: "At least one condition is required." });
      return;
    }
    if (!record.result) {
      errors.push({ line: record.__line, message: "result is required." });
      return;
    }
    drafts.push({
      carrierId,
      productId,
      name: record.rule_name || "Imported rule",
      category: record.category || "medical",
      priority: parseNumber(record.priority, 0),
      applicableStates: parseList(record.applicable_states).map((state) => state.toUpperCase()),
      conditionGroup: {
        operator: String(record.condition_logic || "AND").toUpperCase() === "OR" ? "OR" : "AND",
        conditions: parsed.conditions,
        groups: []
      },
      requiredFields: parseList(record.required_fields),
      outcome: { result: String(record.result).trim().toUpperCase() },
      explanationTemplate: record.explanation_template || "",
      followUpQuestions: parseFollowUpQuestions(record.follow_up_questions),
      effectiveStartDate: record.effective_start_date || null,
      effectiveEndDate: record.effective_end_date || null,
      sourcePage: record.source_page || null,
      line: record.__line
    });
  });

  return { drafts, errors };
}

module.exports = {
  TEMPLATES,
  escapeCSVValue,
  parseBoolean,
  parseBuildChartCSV,
  parseCSV,
  parseCSVObjects,
  parseConditionExpression,
  parseFollowUpQuestions,
  parseList,
  parseNumber,
  parseRulesCSV,
  renderTemplate,
  toCSV
};
