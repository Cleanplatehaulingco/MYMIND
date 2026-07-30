/*
 * Carrier Navigator — /underwriting/cases/[caseId] ranked results.
 *
 * The persistent right-hand panel lists the questions worth asking next.
 * Answering one writes the fact and re-runs the engine in a single round trip,
 * so the ranking updates while the agent is still on the call.
 */

import {
  api, caseIdFromPath, clear, demoBanner, disclaimerBanner, el,
  formatDate, money, resolveApproximateDate, showError, statusChip
} from "./underwriting-common.js";

const caseId = caseIdFromPath();
const state = { bundle: null, evaluation: null, bootstrap: null };

const nodes = {
  banners: document.getElementById("banners"),
  heading: document.getElementById("clientHeading"),
  summary: document.getElementById("clientSummary"),
  results: document.getElementById("results"),
  comparison: document.getElementById("comparisonBody"),
  questions: document.getElementById("questions"),
  history: document.getElementById("history"),
  calculatedAt: document.getElementById("calculatedAt"),
  recalculate: document.getElementById("recalculate"),
  saveToCrm: document.getElementById("saveToCrm"),
  editCase: document.getElementById("editCase")
};

const CHECK_LABELS = {
  state: "State eligibility",
  age: "Age eligibility",
  faceAmount: "Requested face amount",
  build: "Build eligibility",
  tobacco: "Tobacco classification"
};

const CHECK_STATUS_TEXT = {
  pass: "Passes",
  fail: "Fails",
  incomplete: "Missing information",
  "no-verified-rule": "No verified rule stored",
  refer: "Refer"
};

function checkLine(key, check) {
  return el("li", { class: check.status === "fail" ? "knockout" : check.status === "incomplete" ? "incomplete" : check.status === "no-verified-rule" ? "no-rule" : "" }, [
    el("strong", { text: `${CHECK_LABELS[key] || key}: ${CHECK_STATUS_TEXT[check.status] || check.status}. ` }),
    check.explanation
  ]);
}

function resultCard(result) {
  const card = el("article", { class: "cn-card" });

  card.append(el("div", { class: "cn-result-head" }, [
    el("div", {}, [
      el("h3", { style: "margin:0" }, [`${result.carrierName} — ${result.productName}`]),
      el("p", { class: "cn-sub", style: "margin:2px 0 0" }, [
        result.productType || "Product type not recorded",
        result.carrierNameNeedsConfirmation ? " · legal company name needs administrator confirmation" : ""
      ])
    ]),
    statusChip(result.status)
  ]));

  if (result.demo) {
    card.append(el("div", { class: "cn-banner demo", style: "margin:12px 0 0" }, [
      el("strong", { text: result.demoNotice })
    ]));
  }

  card.append(el("div", { class: "cn-meta" }, [
    el("span", {}, ["Likely benefit type: ", el("strong", { text: result.benefitType ? statusChipLabel(result.benefitType) : "Not determined" })]),
    el("span", {}, ["Confidence: ", el("strong", { text: result.confidence.label })]),
    el("span", {}, ["Max available face: ", el("strong", { text: money(result.maxFaceAmount) })]),
    el("span", {}, ["Tobacco class: ", el("strong", { text: result.tobaccoClass || "not classified" })]),
    el("span", {}, ["Guideline effective: ", el("strong", { text: formatDate(result.guidelineEffectiveDate) })]),
    el("span", {}, ["Calculated: ", el("strong", { text: formatDate(state.evaluation.calculatedAt) })]),
    el("span", { class: result.verificationStatus === "verified" ? "cn-verified" : "cn-unverified" }, [
      result.verificationStatus === "verified" ? "Verified product data" : "Unverified product data"
    ])
  ]));

  card.append(el("p", { class: "cn-sub", style: "margin-top:8px" }, [
    "Confidence reflects how complete this intake is. It is not a probability of approval."
  ]));

  if (result.unverifiedAreas.length) {
    card.append(el("div", { class: "cn-banner", style: "margin-top:10px" }, [
      el("strong", { text: "Guideline gaps" }),
      `No verified rule is stored for: ${result.unverifiedAreas.map((area) => CHECK_LABELS[area] || area).join(", ")}. This result is based only on what has been loaded.`
    ]));
  }

  // --- Why? ---------------------------------------------------------------
  const why = el("details", { class: "cn-why" }, [el("summary", { text: "Why?" })]);
  const list = el("ul");
  Object.keys(result.checks).forEach((key) => list.append(checkLine(key, result.checks[key])));
  result.explanations
    .filter((item) => item.kind !== "check")
    .forEach((item) => list.append(el("li", { class: item.kind, text: item.text })));
  why.append(list);

  if (result.triggeredRules.length) {
    why.append(el("h4", { text: "Triggered rules", style: "margin:14px 0 6px" }));
    why.append(el("ul", {}, result.triggeredRules.map((rule) => el("li", {}, [
      el("strong", { text: `${rule.ruleName} (v${rule.version}) → ${statusChipLabel(rule.result)}` }),
      rule.matchedBecause ? ` — matched because ${rule.matchedBecause}.` : "",
      rule.sourcePage ? ` Source: ${rule.sourceDocumentId || "document not linked"}, ${rule.sourcePage}.` : " Source document not linked.",
      rule.effectiveStartDate ? ` Effective ${rule.effectiveStartDate}.` : "",
      rule.demo ? ` ${rule.demoNotice}` : ""
    ]))));
  } else {
    why.append(el("p", { class: "cn-hint", style: "margin-top:10px", text: "No stored rule was triggered for this client." }));
  }

  if (result.missingInformation.length) {
    why.append(el("h4", { text: "Missing information", style: "margin:14px 0 6px" }));
    why.append(el("ul", {}, result.missingInformation.map((item) => el("li", { class: "incomplete", text: item.label }))));
  }

  card.append(why);

  const actions = el("div", { style: "display:flex;gap:8px;flex-wrap:wrap;margin-top:12px" });
  if (result.eApplicationUrl) {
    actions.append(el("a", { class: "btn primary", href: result.eApplicationUrl, target: "_blank", rel: "noopener noreferrer", text: "Open e-application" }));
  } else {
    actions.append(el("span", { class: "cn-hint", text: "No e-application URL has been entered by an administrator for this product." }));
  }
  if (result.agentPortalUrl) {
    actions.append(el("a", { class: "btn", href: result.agentPortalUrl, target: "_blank", rel: "noopener noreferrer", text: "Agent portal" }));
  }
  card.append(actions);

  return card;
}

function statusChipLabel(status) {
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
  return labels[status] || status;
}

// --- questions panel -------------------------------------------------------

function answerInput(question) {
  const field = question.field || "";
  const definition = findFollowUpDefinition(field);
  if (definition && definition.type === "select") {
    return el("select", {}, [el("option", { value: "", text: "Select…" }), ...(definition.options || []).map((option) => el("option", { value: option, text: option }))]);
  }
  if (definition && definition.type === "number") return el("input", { type: "number", step: "0.1" });
  if (definition && definition.type === "boolean") {
    return el("select", {}, [el("option", { value: "", text: "Select…" }), el("option", { value: "true", text: "Yes" }), el("option", { value: "false", text: "No" })]);
  }
  if (/date/i.test(field) || (definition && definition.type === "date")) {
    return el("input", { type: "text", placeholder: "2023-05-01 or \"2 years ago\"" });
  }
  if (/\.(present|active|anyUse)$/.test(field) || field.startsWith("functional.")) {
    return el("select", {}, [el("option", { value: "", text: "Select…" }), el("option", { value: "true", text: "Yes" }), el("option", { value: "false", text: "No" })]);
  }
  return el("input", { type: "text" });
}

function findFollowUpDefinition(field) {
  if (!state.bootstrap || !field) return null;
  const match = field.match(/^condition\.([^.]+)\.answers\.(.+)$/);
  if (!match) return null;
  const condition = state.bootstrap.conditions.find((item) => item.key === match[1]);
  if (!condition) return null;
  return condition.followUps.find((item) => item.key === match[2]) || null;
}

function coerceAnswer(field, raw) {
  if (raw === "") return null;
  if (raw === "true") return true;
  if (raw === "false") return false;
  const definition = findFollowUpDefinition(field);
  if (definition && definition.type === "number") return Number(raw);
  if (definition && definition.type === "date") return resolveApproximateDate(raw).date;
  if (/date/i.test(field)) return resolveApproximateDate(raw).date;
  if (/faceAmount|Budget|adlCount|weightPounds|heightInches/.test(field)) {
    const parsed = Number(String(raw).replace(/[$,]/g, ""));
    return Number.isFinite(parsed) ? parsed : raw;
  }
  return raw;
}

function renderQuestions() {
  clear(nodes.questions);
  const questions = state.evaluation.questionsToAskNext;
  if (!questions.length) {
    nodes.questions.append(el("p", { class: "cn-empty", text: "No open questions. Every product has the facts its stored rules need." }));
    return;
  }
  questions.forEach((question) => {
    const input = answerInput(question);
    const wrapper = el("div", { class: `cn-question ${question.blocking ? "blocking" : ""}` }, [
      el("p", { text: question.text }),
      el("small", { text: `${question.blocking ? "Blocking" : "Optional"} · affects ${question.affectedProducts.length} product${question.affectedProducts.length === 1 ? "" : "s"}` }),
      el("div", { class: "cn-answer-row" }, [
        input,
        el("button", {
          class: "btn primary",
          type: "button",
          text: "Save",
          onclick: async () => {
            if (!question.field) return;
            try {
              wrapper.classList.add("saving");
              const payload = { field: question.field, value: coerceAnswer(question.field, input.value) };
              const result = await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}/answer`, { method: "POST", body: payload });
              state.bundle = result.bundle;
              state.evaluation = result.evaluation;
              renderAll();
            } catch (error) {
              showError(nodes.banners, `Could not record that answer: ${error.message}`);
            }
          }
        })
      ])
    ]);
    nodes.questions.append(wrapper);
  });
}

// --- render ----------------------------------------------------------------

function renderComparison() {
  clear(nodes.comparison);
  state.evaluation.productEvaluations.forEach((result) => {
    nodes.comparison.append(el("tr", {}, [
      el("td", { text: result.carrierName }),
      el("td", { text: result.productName }),
      el("td", {}, [statusChip(result.status)]),
      el("td", { text: money(result.maxFaceAmount) }),
      el("td", { text: result.tobaccoClass || "—" }),
      el("td", { text: String(result.missingInformation.length) })
    ]));
  });
}

function renderHeader() {
  const client = state.bundle.client || {};
  const record = state.bundle.case || {};
  nodes.heading.textContent = `${client.firstName || ""} ${client.lastName || ""}`.trim() || "Case results";
  const age = client.dateOfBirth ? calculateAge(client.dateOfBirth) : null;
  nodes.summary.textContent = `${age === null ? "Age not recorded" : `Age ${age}`} · ${client.state || "state not recorded"} · ${money(record.requestedFaceAmount)} requested · budget ${money(record.monthlyBudget)}/mo`;
  nodes.editCase.href = `/underwriting/new?caseId=${encodeURIComponent(caseId)}`;
  nodes.calculatedAt.textContent = `Calculated ${new Date(state.evaluation.calculatedAt).toLocaleString()} against guidelines effective ${state.evaluation.asOf}`;
}

function calculateAge(dateOfBirth) {
  const birth = new Date(`${dateOfBirth}T00:00:00Z`);
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

function renderContradictions() {
  if (!state.evaluation.contradictions.length) return;
  nodes.banners.append(el("div", { class: "cn-banner" }, [
    el("strong", { text: "Contradictory answers to resolve" }),
    el("ul", {}, state.evaluation.contradictions.map((item) => el("li", { text: item.message })))
  ]));
}

function renderAll() {
  clear(nodes.banners);
  nodes.banners.append(disclaimerBanner());
  if (state.evaluation.demo) nodes.banners.append(demoBanner());
  renderContradictions();
  renderHeader();
  renderComparison();
  clear(nodes.results);
  state.evaluation.productEvaluations.forEach((result) => nodes.results.append(resultCard(result)));
  renderQuestions();
}

async function loadHistory() {
  try {
    const data = await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}/evaluations`);
    clear(nodes.history);
    if (!data.evaluations.length) {
      nodes.history.append(el("p", { class: "cn-empty", text: "No stored evaluations yet." }));
      return;
    }
    data.evaluations.forEach((entry) => {
      nodes.history.append(el("div", { class: "cn-question" }, [
        el("p", { text: `${new Date(entry.calculatedAt).toLocaleString()} — ${entry.topPlacement ? `${entry.topPlacement.carrierName} (${statusChipLabel(entry.topPlacement.status)})` : "no products"}` }),
        el("small", { text: `${entry.ruleVersionsUsed.length} rule versions used · ${entry.summary.openQuestions} open questions` }),
        el("button", {
          class: "btn",
          type: "button",
          text: "Reproduce this result",
          onclick: async () => {
            const result = await api(`/api/underwriting/evaluations/${encodeURIComponent(entry.id)}/reproduce`);
            window.alert(result.identical
              ? "Reproduced exactly. This historical result is unchanged by later rule edits."
              : "The reproduction differs from the stored result. Report this — stored evaluations are expected to reproduce exactly.");
          }
        })
      ]));
    });
  } catch (error) {
    showError(nodes.banners, `Could not load evaluation history: ${error.message}`);
  }
}

async function boot() {
  if (!caseId) {
    showError(nodes.banners, "No case ID in the URL.");
    return;
  }
  try {
    state.bootstrap = await api("/api/underwriting/bootstrap");
    state.bundle = await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}`);
    state.evaluation = state.bundle.evaluation;
    if (!state.evaluation) {
      const result = await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}/evaluate`, { method: "POST", body: {} });
      state.evaluation = result.evaluation;
    }
    renderAll();
    loadHistory();
  } catch (error) {
    showError(nodes.banners, `Could not load this case: ${error.message}`);
  }
}

nodes.recalculate.addEventListener("click", async () => {
  try {
    nodes.recalculate.disabled = true;
    // Runs against today's verified rules. The previous evaluation is retained
    // in history and still reproduces its original result.
    const result = await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}/evaluate`, { method: "POST", body: {} });
    state.evaluation = result.evaluation;
    renderAll();
    loadHistory();
  } catch (error) {
    showError(nodes.banners, error.message);
  } finally {
    nodes.recalculate.disabled = false;
  }
});

nodes.saveToCrm.addEventListener("click", async () => {
  try {
    const leadId = state.bundle.case.leadId || window.prompt("CRM lead ID to attach this case to:");
    if (!leadId) return;
    const result = await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}/save-to-crm`, { method: "POST", body: { leadId } });
    nodes.banners.prepend(el("div", { class: "cn-banner legal" }, [el("strong", { text: "Saved to CRM" }), result.note]));
  } catch (error) {
    showError(nodes.banners, error.message);
  }
});

boot();
