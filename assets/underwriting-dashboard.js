/* Carrier Navigator — /underwriting dashboard. */

import { api, clear, demoBanner, disclaimerBanner, el, formatDate, money, showError, statusChip } from "./underwriting-common.js";

const nodes = {
  banners: document.getElementById("banners"),
  counts: document.getElementById("counts"),
  alerts: document.getElementById("alerts"),
  recent: document.getElementById("recentCases"),
  missing: document.getElementById("missingCases"),
  review: document.getElementById("reviewCases"),
  searchForm: document.getElementById("searchForm"),
  searchInput: document.getElementById("searchInput"),
  searchResults: document.getElementById("searchResults"),
  clearSearch: document.getElementById("clearSearch")
};

function caseRow(summary) {
  return el("a", {
    class: "cn-card",
    href: `/underwriting/cases/${encodeURIComponent(summary.id)}`,
    style: "display:block;text-decoration:none;margin-bottom:10px"
  }, [
    el("div", { class: "cn-result-head" }, [
      el("div", {}, [
        el("strong", { text: summary.clientName }),
        el("div", { class: "cn-sub", style: "margin:2px 0 0" }, [
          `${summary.age === null ? "Age unknown" : `Age ${summary.age}`} · ${summary.state || "State not set"} · ${money(summary.requestedFaceAmount)} requested`
        ])
      ]),
      summary.topPlacement
        ? statusChip(summary.topPlacement.status)
        : el("span", { class: "cn-status gray", text: "Not evaluated" })
    ]),
    el("div", { class: "cn-meta" }, [
      el("span", {}, [summary.topPlacement ? `Top: ${summary.topPlacement.carrierName} — ${summary.topPlacement.productName}` : "No evaluation yet"]),
      el("span", {}, [`Open questions: `, el("strong", { text: String(summary.openQuestionCount === null ? "—" : summary.openQuestionCount) })]),
      el("span", {}, [`Conditions recorded: `, el("strong", { text: String(summary.conditionCount) })]),
      el("span", {}, [`Last evaluated: ${summary.lastEvaluatedAt ? formatDate(summary.lastEvaluatedAt) : "never"}`]),
      summary.demo ? el("span", { class: "cn-unverified", text: "Demo case" }) : null
    ])
  ]);
}

function renderList(container, items, emptyText) {
  clear(container);
  if (!items.length) {
    container.append(el("p", { class: "cn-empty", text: emptyText }));
    return;
  }
  items.forEach((item) => container.append(caseRow(item)));
}

function countCard(label, value, hint) {
  return el("article", { class: "cn-card", style: "margin:0" }, [
    el("div", { class: "cn-sub", style: "margin:0", text: label }),
    el("div", { style: "font-size:30px;font-weight:850;line-height:1.2", text: String(value) }),
    hint ? el("small", { style: "color:var(--muted)", text: hint }) : null
  ]);
}

async function load() {
  try {
    const data = await api("/api/underwriting/dashboard");

    clear(nodes.banners);
    nodes.banners.append(disclaimerBanner());
    nodes.banners.append(demoBanner());

    clear(nodes.counts);
    nodes.counts.append(
      countCard("Total cases", data.counts.total),
      countCard("Missing information", data.counts.missingInformation, "Open questions block a result"),
      countCard("Needing admin review", data.counts.needingReview),
      countCard("Evaluated", data.counts.evaluated)
    );

    clear(nodes.alerts);
    if (!data.guidelineAlerts.length) {
      nodes.alerts.append(el("p", { class: "cn-empty", text: "No open guideline alerts." }));
    } else {
      data.guidelineAlerts.forEach((alert) => {
        nodes.alerts.append(el("div", { class: `cn-banner ${alert.severity === "info" ? "legal" : ""}` }, [
          el("strong", { text: alert.title }),
          alert.message
        ]));
      });
    }

    renderList(nodes.recent, data.recentCases, "No cases yet. Start a new case to see ranked placements.");
    renderList(nodes.missing, data.casesWithMissingInformation, "No cases are waiting on missing information.");
    renderList(nodes.review, data.casesNeedingAdminReview, "No cases are flagged for administrator review.");
  } catch (error) {
    showError(nodes.banners, `Could not load the dashboard: ${error.message}`);
  }
}

nodes.searchForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = nodes.searchInput.value.trim();
  clear(nodes.searchResults);
  if (!query) return;
  try {
    // POST, so names and phone numbers never land in a URL or access log.
    const data = await api("/api/underwriting/search", { method: "POST", body: { query } });
    nodes.searchResults.append(el("h4", { text: `${data.results.length} match${data.results.length === 1 ? "" : "es"}`, style: "margin:16px 0 8px" }));
    renderList(nodes.searchResults, data.results, "No cases matched that search.");
  } catch (error) {
    showError(nodes.searchResults, error.message);
  }
});

nodes.clearSearch.addEventListener("click", () => {
  nodes.searchInput.value = "";
  clear(nodes.searchResults);
});

load();
