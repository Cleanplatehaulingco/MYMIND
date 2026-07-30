/*
 * Carrier Navigator — shared browser helpers.
 *
 * Vanilla ES modules to match the rest of this repository (no bundler, no
 * dependencies). Every page imports from here so banners, status chips, and the
 * placement disclaimer are worded identically everywhere.
 */

export const PLACEMENT_DISCLAIMER =
  "Likely placement based on current field-underwriting guidelines. The carrier makes the final decision.";

export const DEMO_NOTICE = "Fictional demonstration data — not for client placement.";

export async function api(path, options = {}) {
  const response = await fetch(path, {
    method: options.method || "GET",
    headers: options.body ? { "content-type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
    // Session cookie is HttpOnly; same-origin keeps it attached without exposing it to JS.
    credentials: "same-origin"
  });
  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { error: text };
  }
  if (!response.ok) {
    const error = new Error((payload && payload.error) || `Request failed (${response.status})`);
    error.status = response.status;
    error.issues = (payload && payload.issues) || [];
    throw error;
  }
  return payload;
}

export function el(tag, attributes = {}, children = []) {
  const node = document.createElement(tag);
  Object.keys(attributes).forEach((key) => {
    const value = attributes[key];
    if (value === null || value === undefined || value === false) return;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === "dataset") Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? "" : String(value));
  });
  (Array.isArray(children) ? children : [children])
    .filter((child) => child !== null && child !== undefined && child !== false)
    .forEach((child) => node.append(child instanceof Node ? child : document.createTextNode(String(child))));
  return node;
}

export function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
  return node;
}

/**
 * Status chip. The CSS attaches a distinct glyph per color, so status is never
 * conveyed by color alone.
 */
export function statusChip(status, label) {
  const colors = {
    LEVEL: "green",
    GRADED: "yellow",
    MODIFIED: "yellow",
    GUARANTEED_ISSUE: "yellow",
    REFER: "orange",
    INCOMPLETE: "yellow",
    INELIGIBLE: "red",
    NO_VERIFIED_RULE: "gray"
  };
  const labels = {
    LEVEL: "Likely Level",
    GRADED: "Likely Graded",
    MODIFIED: "Likely Modified",
    GUARANTEED_ISSUE: "Guaranteed Issue",
    REFER: "Refer to Underwriter",
    INCOMPLETE: "Incomplete",
    INELIGIBLE: "Likely Ineligible",
    NO_VERIFIED_RULE: "No verified rules"
  };
  return el("span", { class: `cn-status ${colors[status] || "gray"}`, text: label || labels[status] || status });
}

export function disclaimerBanner() {
  return el("div", { class: "cn-banner legal" }, [
    el("strong", { text: PLACEMENT_DISCLAIMER }),
    "This tool ranks where a client is most likely to qualify. It never promises approval, and it is not an offer of coverage."
  ]);
}

export function demoBanner(extra) {
  return el("div", { class: "cn-banner demo" }, [
    el("strong", { text: DEMO_NOTICE }),
    extra || "Carrier records use real company names, but every product, build chart, rule, and result shown here is invented sample data. Load verified carrier guides through the administrator pages before using results with a client."
  ]);
}

export function money(value) {
  if (value === null || value === undefined || value === "") return "—";
  return `$${Number(value).toLocaleString()}`;
}

export function formatDate(value) {
  if (!value) return "—";
  return String(value).slice(0, 10);
}

/**
 * Resolves agent shorthand such as "3 years ago" or "2019" into an ISO date.
 * Mirrors server/underwriting/dates.js so the field shows what will be stored.
 */
export function resolveApproximateDate(input) {
  const text = String(input || "").trim().toLowerCase();
  if (!text) return { date: null, approximate: false };
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return { date: text, approximate: false };
  const now = new Date();
  const iso = (date) => date.toISOString().slice(0, 10);
  if (["today", "now"].includes(text)) return { date: iso(now), approximate: false };
  const relative = text.match(/(\d+)\s*(day|week|month|year)s?\s*ago/);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2];
    const date = new Date(now.getTime());
    if (unit === "year") date.setUTCFullYear(date.getUTCFullYear() - amount);
    else if (unit === "month") date.setUTCMonth(date.getUTCMonth() - amount);
    else if (unit === "week") date.setUTCDate(date.getUTCDate() - amount * 7);
    else date.setUTCDate(date.getUTCDate() - amount);
    return { date: iso(date), approximate: true };
  }
  if (/^(19|20)\d{2}$/.test(text)) return { date: `${text}-07-01`, approximate: true };
  return { date: null, approximate: false };
}

/** Debounced autosave with a visible status line — agents should never hit Save. */
export function createAutosave(statusNode, saveFn, delay = 700) {
  let timer = null;
  let pending = false;
  const setStatus = (text, className) => {
    if (!statusNode) return;
    statusNode.textContent = text;
    statusNode.className = `cn-autosave ${className || ""}`;
  };
  return {
    schedule(payload) {
      pending = true;
      setStatus("Unsaved changes…", "saving");
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          await saveFn(payload);
          pending = false;
          setStatus(`Saved ${new Date().toLocaleTimeString()}`, "saved");
        } catch (error) {
          setStatus(`Not saved: ${error.message}`, "");
        }
      }, delay);
    },
    flush: async (payload) => {
      clearTimeout(timer);
      if (!pending) return;
      await saveFn(payload);
      pending = false;
      setStatus(`Saved ${new Date().toLocaleTimeString()}`, "saved");
    }
  };
}

export function showError(container, message) {
  const node = el("div", { class: "cn-error", role: "alert", text: message });
  container.prepend(node);
  return node;
}

export function caseIdFromPath() {
  const match = window.location.pathname.match(/\/underwriting\/cases\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : new URLSearchParams(window.location.search).get("caseId");
}
