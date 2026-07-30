/*
 * Carrier Navigator — /underwriting/new guided intake.
 *
 * Designed for an agent already on the phone: everything autosaves, the case is
 * created on first keystroke so nothing is lost, and Quick Intake Mode walks one
 * question at a time.
 */

import {
  api, clear, createAutosave, demoBanner, disclaimerBanner, el,
  resolveApproximateDate, showError
} from "./underwriting-common.js";

const state = {
  caseId: null,
  bootstrap: null,
  conditions: [],
  recorded: new Map(),
  medications: [],
  quickMode: false,
  quickStep: 0
};

const nodes = {
  banners: document.getElementById("banners"),
  form: document.getElementById("fullForm"),
  autosave: document.getElementById("autosaveStatus"),
  ageHint: document.getElementById("ageHint"),
  bmiHint: document.getElementById("bmiHint"),
  tobaccoProducts: document.getElementById("tobaccoProducts"),
  functionalFields: document.getElementById("functionalFields"),
  conditionSearch: document.getElementById("conditionSearch"),
  conditionResults: document.getElementById("conditionResults"),
  conditionList: document.getElementById("conditionList"),
  medicationList: document.getElementById("medicationList"),
  medicationSuggestions: document.getElementById("medicationSuggestions"),
  reviewPanel: document.getElementById("reviewPanel"),
  evaluate: document.getElementById("evaluateButton"),
  toggleQuick: document.getElementById("toggleQuick"),
  quickPanel: document.getElementById("quickPanel"),
  quickTitle: document.getElementById("quickTitle"),
  quickBody: document.getElementById("quickBody"),
  quickCount: document.getElementById("quickCount"),
  quickProgress: document.getElementById("quickProgress"),
  quickBack: document.getElementById("quickBack"),
  quickNext: document.getElementById("quickNext"),
  leadSelect: document.getElementById("leadId")
};

const value = (id) => {
  const node = document.getElementById(id);
  if (!node) return undefined;
  if (node.type === "checkbox") return node.checked;
  return node.value === "" ? undefined : node.value;
};

const numberOrUndefined = (id) => {
  const raw = value(id);
  if (raw === undefined) return undefined;
  const parsed = Number(String(raw).replace(/[$,]/g, ""));
  return Number.isFinite(parsed) ? parsed : undefined;
};

function collectPayload() {
  const tobaccoProducts = {};
  (state.bootstrap ? state.bootstrap.tobaccoProducts : []).forEach((product) => {
    const node = document.getElementById(`tobacco-${product.key}`);
    if (node) tobaccoProducts[product.key] = node.checked;
  });

  const functional = {};
  (state.bootstrap ? state.bootstrap.functionalFields : []).forEach((field) => {
    const node = document.getElementById(`functional-${field.key}`);
    if (node) functional[field.key] = node.checked;
  });

  const lastUsed = resolveApproximateDate(value("tobaccoLastUsed"));

  return {
    client: {
      firstName: value("firstName"),
      lastName: value("lastName"),
      phone: value("phone"),
      dateOfBirth: value("dateOfBirth"),
      state: value("state") ? String(value("state")).toUpperCase() : undefined,
      sex: value("sex")
    },
    case: {
      requestedFaceAmount: numberOrUndefined("requestedFaceAmount"),
      monthlyBudget: numberOrUndefined("monthlyBudget"),
      leadId: value("leadId"),
      conditionScreening: {
        screenedAll: document.getElementById("screenedAll").checked,
        screenedKeys: [...state.recorded.keys()]
      }
    },
    build: {
      heightFeet: numberOrUndefined("heightFeet"),
      heightInches: numberOrUndefined("heightInches"),
      weightPounds: numberOrUndefined("weightPounds"),
      recentUnexplainedWeightLoss: value("recentUnexplainedWeightLoss"),
      weightLossPounds: numberOrUndefined("weightLossPounds"),
      amputation: value("amputation"),
      amputationNote: value("amputationNote")
    },
    tobacco: {
      neverUsed: value("neverUsed"),
      products: tobaccoProducts,
      lastUsedDate: lastUsed.date || undefined,
      lastUsedDateApproximate: lastUsed.approximate,
      frequency: value("tobaccoFrequency")
    },
    functional
  };
}

/** Creates the case on first input so an interrupted call still leaves a record. */
async function ensureCase() {
  if (state.caseId) return state.caseId;
  const payload = collectPayload();
  const created = await api("/api/underwriting/cases", {
    method: "POST",
    body: { client: payload.client, requestedFaceAmount: payload.case.requestedFaceAmount, monthlyBudget: payload.case.monthlyBudget, leadId: payload.case.leadId }
  });
  state.caseId = created.case.id;
  // Reflect the case ID without a page change so autosave and evaluation keep working.
  window.history.replaceState({}, "", `/underwriting/new?caseId=${encodeURIComponent(state.caseId)}`);
  return state.caseId;
}

const autosave = createAutosave(nodes.autosave, async () => {
  const caseId = await ensureCase();
  await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}`, { method: "PATCH", body: collectPayload() });
  renderReview();
});

function scheduleSave() {
  autosave.schedule();
}

// --- derived display -------------------------------------------------------

function updateAge() {
  const dob = value("dateOfBirth");
  if (!dob) {
    nodes.ageHint.textContent = "Age is calculated from the date of birth.";
    return;
  }
  const birth = new Date(`${dob}T00:00:00Z`);
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  nodes.ageHint.textContent = `Calculated age: ${age}`;
}

function updateBMI() {
  const feet = Number(value("heightFeet") || 0);
  const inches = Number(value("heightInches") || 0);
  const weight = Number(value("weightPounds") || 0);
  const height = feet * 12 + inches;
  if (!height || !weight) {
    nodes.bmiHint.textContent = "BMI is shown for reference only. Eligibility comes from each product's build chart, not from BMI.";
    return;
  }
  const bmi = Math.round((703 * weight) / (height * height) * 10) / 10;
  nodes.bmiHint.textContent = `BMI ${bmi} (reference only — carrier build charts decide eligibility, not BMI).`;
}

// --- conditions ------------------------------------------------------------

function conditionCard(definition, record) {
  const answers = record.answers || {};
  const body = el("div", { class: "cn-section-body" });

  const presence = el("select", { id: `presence-${definition.key}` }, [
    el("option", { value: "present", text: "Present now" }),
    el("option", { value: "historical", text: "Historical" }),
    el("option", { value: "none", text: "Not present" })
  ]);
  presence.value = record.presence || "present";

  const fields = el("div", { class: "cn-row" }, [
    el("div", { class: "cn-field" }, [el("label", { text: "Present or historical" }), presence]),
    el("div", { class: "cn-field" }, [
      el("label", { text: "Diagnosis date" }),
      el("input", { id: `diagnosisDate-${definition.key}`, value: record.diagnosisDate || "", placeholder: "2019-04-01 or \"3 years ago\"" }),
      el("span", { class: "cn-hint", text: "Shorthand dates are accepted and flagged as approximate." })
    ]),
    el("div", { class: "cn-field" }, [
      el("label", { text: "Most recent episode" }),
      el("input", { id: `lastEpisodeDate-${definition.key}`, value: record.lastEpisodeDate || "", placeholder: "2 years ago" })
    ]),
    el("div", { class: "cn-field" }, [
      el("label", { text: "Last hospitalization" }),
      el("input", { id: `lastHospitalizationDate-${definition.key}`, value: record.lastHospitalizationDate || "", placeholder: "18 months ago" })
    ]),
    el("div", { class: "cn-field" }, [
      el("label", { text: "Treatment" }),
      el("input", { id: `treatment-${definition.key}`, value: record.treatment || "" })
    ]),
    el("div", { class: "cn-field" }, [
      el("label", { text: "Medication" }),
      el("input", { id: `medication-${definition.key}`, value: record.medication || "" })
    ]),
    el("div", { class: "cn-field" }, [
      el("label", { text: "Current status" }),
      (() => {
        const select = el("select", { id: `currentStatus-${definition.key}` }, [
          el("option", { value: "", text: "Not recorded" }),
          ...["Controlled", "Uncontrolled", "In remission", "Resolved", "Under investigation", "Unknown"]
            .map((option) => el("option", { value: option, text: option }))
        ]);
        select.value = record.currentStatus || "";
        return select;
      })()
    ])
  ]);
  body.append(fields);

  // Condition-specific structured follow-ups.
  const extras = definition.followUps.filter((question) => !["diagnosisDate", "lastEpisodeDate", "lastHospitalizationDate", "treatment", "medication", "currentStatus", "complications"].includes(question.key));
  if (extras.length) {
    const grid = el("div", { class: "cn-row" });
    extras.forEach((question) => {
      const id = `answer-${definition.key}-${question.key}`;
      let input;
      if (question.type === "select") {
        input = el("select", { id }, [el("option", { value: "", text: "Not recorded" }), ...(question.options || []).map((option) => el("option", { value: option, text: option }))]);
      } else if (question.type === "boolean") {
        input = el("select", { id }, [
          el("option", { value: "", text: "Not recorded" }),
          el("option", { value: "true", text: "Yes" }),
          el("option", { value: "false", text: "No" })
        ]);
      } else {
        input = el("input", { id, type: question.type === "number" ? "number" : "text" });
      }
      if (answers[question.key] !== undefined && answers[question.key] !== null) input.value = String(answers[question.key]);
      grid.append(el("div", { class: "cn-field" }, [el("label", { for: id, text: question.label }), input]));
    });
    body.append(grid);
  }

  body.append(el("div", { class: "cn-field" }, [
    el("label", { text: "Agent notes" }),
    el("textarea", { id: `notes-${definition.key}`, rows: "2" }, [record.notes || ""])
  ]));

  body.append(el("button", {
    class: "btn",
    type: "button",
    text: "Remove condition",
    onclick: async () => {
      state.recorded.delete(definition.key);
      if (state.caseId && record.id) {
        await api(`/api/underwriting/cases/${encodeURIComponent(state.caseId)}/conditions/${encodeURIComponent(record.id)}`, { method: "DELETE" });
      }
      renderConditions();
      renderReview();
    }
  }));

  body.addEventListener("input", () => saveCondition(definition));
  body.addEventListener("change", () => saveCondition(definition));

  return el("details", { class: "cn-section", open: true }, [
    el("summary", {}, [`${definition.label} · ${definition.category}`]),
    body
  ]);
}

async function saveCondition(definition) {
  const record = state.recorded.get(definition.key) || {};
  const readDate = (prefix) => {
    const node = document.getElementById(`${prefix}-${definition.key}`);
    if (!node || !node.value) return { date: undefined, approximate: false };
    const resolved = resolveApproximateDate(node.value);
    return { date: resolved.date || undefined, approximate: resolved.approximate };
  };
  const diagnosis = readDate("diagnosisDate");
  const episode = readDate("lastEpisodeDate");
  const hospitalization = readDate("lastHospitalizationDate");

  const answers = {};
  definition.followUps.forEach((question) => {
    const node = document.getElementById(`answer-${definition.key}-${question.key}`);
    if (!node) return;
    if (node.value === "") {
      answers[question.key] = null;
      return;
    }
    if (question.type === "number") answers[question.key] = Number(node.value);
    else if (question.type === "boolean") answers[question.key] = node.value === "true";
    else if (question.type === "date") answers[question.key] = resolveApproximateDate(node.value).date;
    else answers[question.key] = node.value;
  });

  const payload = {
    conditionKey: definition.key,
    presence: (document.getElementById(`presence-${definition.key}`) || {}).value || "present",
    diagnosisDate: diagnosis.date,
    lastEpisodeDate: episode.date,
    lastHospitalizationDate: hospitalization.date,
    treatment: (document.getElementById(`treatment-${definition.key}`) || {}).value || undefined,
    medication: (document.getElementById(`medication-${definition.key}`) || {}).value || undefined,
    currentStatus: (document.getElementById(`currentStatus-${definition.key}`) || {}).value || undefined,
    notes: (document.getElementById(`notes-${definition.key}`) || {}).value || undefined,
    approximateDates: {
      diagnosisDate: diagnosis.approximate,
      lastEpisodeDate: episode.approximate,
      lastHospitalizationDate: hospitalization.approximate
    },
    answers
  };

  state.recorded.set(definition.key, { ...record, ...payload });
  try {
    const caseId = await ensureCase();
    const bundle = await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}/conditions`, { method: "POST", body: payload });
    const saved = bundle.conditions.find((item) => item.conditionKey === definition.key);
    if (saved) state.recorded.set(definition.key, { ...state.recorded.get(definition.key), id: saved.id });
    nodes.autosave.textContent = `Saved ${new Date().toLocaleTimeString()}`;
    nodes.autosave.className = "cn-autosave saved";
    renderReview();
  } catch (error) {
    showError(nodes.banners, `Could not save ${definition.label}: ${error.message}`);
  }
}

function renderConditions() {
  clear(nodes.conditionList);
  if (!state.recorded.size) {
    nodes.conditionList.append(el("p", { class: "cn-empty", text: "No conditions recorded yet. Search above to add one." }));
    return;
  }
  state.recorded.forEach((record, key) => {
    const definition = state.conditions.find((item) => item.key === key);
    if (definition) nodes.conditionList.append(conditionCard(definition, record));
  });
}

function renderConditionSearch(query) {
  clear(nodes.conditionResults);
  const needle = String(query || "").trim().toLowerCase();
  const matches = state.conditions
    .filter((item) => !state.recorded.has(item.key))
    .filter((item) => {
      if (!needle) return item.knockoutCandidate;
      return item.label.toLowerCase().includes(needle)
        || item.category.toLowerCase().includes(needle)
        || item.aliases.some((alias) => alias.includes(needle));
    })
    .slice(0, 24);
  if (!matches.length) {
    nodes.conditionResults.append(el("span", { class: "cn-hint", text: needle ? "No condition matched." : "" }));
    return;
  }
  matches.forEach((definition) => {
    nodes.conditionResults.append(el("button", {
      class: "cn-pill",
      type: "button",
      text: `+ ${definition.label}`,
      onclick: () => {
        state.recorded.set(definition.key, { presence: "present", answers: {} });
        renderConditions();
        renderConditionSearch(nodes.conditionSearch.value);
        saveCondition(definition);
      }
    }));
  });
}

// --- medications -----------------------------------------------------------

async function addMedication() {
  const name = value("medName");
  if (!name) return;
  const payload = {
    name,
    dosage: value("medDosage"),
    frequency: value("medFrequency"),
    reasonPrescribed: value("medReason"),
    startDate: value("medStart"),
    endDate: value("medEnd"),
    active: document.getElementById("medActive").checked,
    reasonUnknown: document.getElementById("medReasonUnknown").checked
  };
  try {
    const caseId = await ensureCase();
    const result = await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}/medications`, { method: "POST", body: payload });
    state.medications.push(result.medication);
    ["medName", "medDosage", "medFrequency", "medReason", "medStart", "medEnd"].forEach((id) => {
      document.getElementById(id).value = "";
    });
    document.getElementById("medReasonUnknown").checked = false;
    renderMedications(result.followUpQuestion);
    renderReview();
  } catch (error) {
    showError(nodes.banners, `Could not add medication: ${error.message}`);
  }
}

function renderMedications(followUpQuestion) {
  clear(nodes.medicationList);
  if (followUpQuestion) {
    nodes.medicationList.append(el("div", { class: "cn-banner" }, [el("strong", { text: "Ask the client" }), followUpQuestion]));
  }
  if (!state.medications.length) {
    nodes.medicationList.append(el("p", { class: "cn-empty", text: "No medications recorded." }));
    return;
  }
  state.medications.forEach((medication) => {
    nodes.medicationList.append(el("div", { class: "cn-question" }, [
      el("p", { text: `${medication.name} ${medication.dosage || ""} ${medication.frequency || ""}`.trim() }),
      el("small", { text: medication.reasonUnknown || !medication.reasonPrescribed ? "Reason not confirmed — a medication alone never sets a diagnosis." : `Prescribed for: ${medication.reasonPrescribed}` }),
      el("button", {
        class: "btn", type: "button", text: "Remove",
        onclick: async () => {
          await api(`/api/underwriting/cases/${encodeURIComponent(state.caseId)}/medications/${encodeURIComponent(medication.id)}`, { method: "DELETE" });
          state.medications = state.medications.filter((item) => item.id !== medication.id);
          renderMedications();
        }
      })
    ]));
  });
}

// --- review ----------------------------------------------------------------

function renderReview() {
  const payload = collectPayload();
  const missing = [];
  if (!payload.client.firstName || !payload.client.lastName) missing.push("Client name");
  if (!payload.client.dateOfBirth) missing.push("Date of birth");
  if (!payload.client.state) missing.push("State");
  if (!payload.case.requestedFaceAmount) missing.push("Requested coverage amount");
  if (!payload.build.heightFeet && !payload.build.heightInches) missing.push("Height");
  if (!payload.build.weightPounds) missing.push("Weight");
  const anyTobacco = Object.values(payload.tobacco.products).some(Boolean);
  if (!payload.tobacco.neverUsed && !anyTobacco) missing.push("Tobacco and nicotine use");

  const contradictions = [];
  if (payload.tobacco.neverUsed && anyTobacco) contradictions.push("\"Never used\" is checked but a tobacco product is also marked as used.");
  if (payload.build.amputation && state.recorded.get("amputation") && state.recorded.get("amputation").presence === "none") {
    contradictions.push("The build section reports an amputation but the amputation condition is marked as not present.");
  }
  if (state.recorded.get("insulinUse") && state.recorded.get("insulinUse").presence !== "none"
    && state.recorded.get("diabetes") && state.recorded.get("diabetes").presence === "none") {
    contradictions.push("Insulin use is recorded but diabetes is marked as not present.");
  }

  clear(nodes.reviewPanel);
  nodes.reviewPanel.append(el("div", { class: "cn-meta" }, [
    el("span", {}, ["Conditions recorded: ", el("strong", { text: String(state.recorded.size) })]),
    el("span", {}, ["Medications: ", el("strong", { text: String(state.medications.length) })]),
    el("span", {}, ["Screened all conditions: ", el("strong", { text: payload.case.conditionScreening.screenedAll ? "Yes" : "No" })])
  ]));

  nodes.reviewPanel.append(el("h4", { text: "Unanswered required questions", style: "margin:16px 0 6px" }));
  if (!missing.length) {
    nodes.reviewPanel.append(el("p", { class: "cn-hint", text: "Everything required for a first evaluation has been recorded." }));
  } else {
    nodes.reviewPanel.append(el("ul", {}, missing.map((item) => el("li", { text: item }))));
  }

  nodes.reviewPanel.append(el("h4", { text: "Contradictory answers", style: "margin:16px 0 6px" }));
  if (!contradictions.length) {
    nodes.reviewPanel.append(el("p", { class: "cn-hint", text: "No contradictions detected." }));
  } else {
    nodes.reviewPanel.append(el("ul", {}, contradictions.map((item) => el("li", { text: item }))));
  }
}

// --- quick intake mode -----------------------------------------------------

const QUICK_STEPS = [
  { title: "Client age and state", fields: ["firstName", "lastName", "dateOfBirth", "state"] },
  { title: "Height and weight", fields: ["heightFeet", "heightInches", "weightPounds"] },
  { title: "Coverage and budget", fields: ["requestedFaceAmount", "monthlyBudget"] },
  { title: "Tobacco and nicotine", fields: ["neverUsed", "tobaccoLastUsed", "tobaccoFrequency"], tobacco: true },
  { title: "Major knockout questions", knockouts: true },
  { title: "Diagnoses", conditionSearch: true },
  { title: "Condition-specific follow-ups", conditionFollowUps: true },
  { title: "Recommended placements", finish: true }
];

function renderQuickStep() {
  const step = QUICK_STEPS[state.quickStep];
  nodes.quickCount.textContent = `Step ${state.quickStep + 1} of ${QUICK_STEPS.length}`;
  nodes.quickTitle.textContent = step.title;
  nodes.quickProgress.style.width = `${Math.round(((state.quickStep + 1) / QUICK_STEPS.length) * 100)}%`;
  clear(nodes.quickBody);

  if (step.fields) {
    step.fields.forEach((id) => {
      const original = document.getElementById(id);
      if (!original) return;
      const label = original.closest(".cn-field")
        ? original.closest(".cn-field").querySelector("label").textContent
        : (original.closest(".cn-check") ? original.closest(".cn-check").textContent.trim() : id);
      const proxy = el("input", { type: original.type === "checkbox" ? "checkbox" : "text", value: original.type === "checkbox" ? "" : original.value });
      if (original.type === "checkbox") proxy.checked = original.checked;
      proxy.addEventListener("input", () => {
        if (original.type === "checkbox") original.checked = proxy.checked;
        else original.value = proxy.value;
        original.dispatchEvent(new Event("input", { bubbles: true }));
      });
      proxy.addEventListener("change", () => {
        if (original.type === "checkbox") original.checked = proxy.checked;
        original.dispatchEvent(new Event("change", { bubbles: true }));
      });
      nodes.quickBody.append(el("div", { class: "cn-field" }, [el("label", { text: label }), proxy]));
    });
  }

  if (step.tobacco) {
    const checks = el("div", { class: "cn-checks" });
    state.bootstrap.tobaccoProducts.forEach((product) => {
      const original = document.getElementById(`tobacco-${product.key}`);
      const proxy = el("input", { type: "checkbox" });
      proxy.checked = original.checked;
      proxy.addEventListener("change", () => {
        original.checked = proxy.checked;
        original.dispatchEvent(new Event("change", { bubbles: true }));
      });
      checks.append(el("label", { class: "cn-check" }, [proxy, el("span", { text: product.label })]));
    });
    nodes.quickBody.append(checks);
  }

  if (step.knockouts) {
    nodes.quickBody.append(el("p", { class: "cn-hint", text: "Ask these first. A \"yes\" changes which carriers are worth quoting." }));
    const checks = el("div", { class: "cn-checks" });
    state.conditions.filter((item) => item.knockoutCandidate).forEach((definition) => {
      const proxy = el("input", { type: "checkbox" });
      proxy.checked = state.recorded.has(definition.key) && state.recorded.get(definition.key).presence !== "none";
      proxy.addEventListener("change", () => {
        if (proxy.checked) state.recorded.set(definition.key, { presence: "present", answers: {} });
        else state.recorded.delete(definition.key);
        renderConditions();
        saveCondition(definition);
      });
      checks.append(el("label", { class: "cn-check" }, [proxy, el("span", { text: definition.label })]));
    });
    nodes.quickBody.append(checks);
  }

  if (step.conditionSearch) {
    const search = el("input", { type: "search", placeholder: "Search any diagnosis" });
    search.addEventListener("input", () => {
      nodes.conditionSearch.value = search.value;
      renderConditionSearch(search.value);
    });
    nodes.quickBody.append(el("div", { class: "cn-field" }, [el("label", { text: "Add a diagnosis" }), search]));
    nodes.quickBody.append(nodes.conditionResults);
  }

  if (step.conditionFollowUps) {
    if (!state.recorded.size) {
      nodes.quickBody.append(el("p", { class: "cn-empty", text: "No conditions recorded, so there are no follow-ups." }));
    } else {
      nodes.quickBody.append(el("p", { class: "cn-hint", text: "Answer what the client knows. Anything left blank is reported as missing, not guessed." }));
      nodes.quickBody.append(nodes.conditionList);
    }
  }

  if (step.finish) {
    nodes.quickBody.append(el("p", { class: "cn-hint", text: "Evaluate to see ranked placements and the questions worth asking next." }));
    nodes.quickBody.append(el("button", { class: "btn primary", type: "button", text: "Evaluate placement", onclick: evaluate }));
  }

  nodes.quickBack.disabled = state.quickStep === 0;
  nodes.quickNext.disabled = state.quickStep === QUICK_STEPS.length - 1;
}

function setQuickMode(enabled) {
  state.quickMode = enabled;
  nodes.quickPanel.hidden = !enabled;
  nodes.form.hidden = enabled;
  nodes.toggleQuick.setAttribute("aria-pressed", String(enabled));
  nodes.toggleQuick.textContent = enabled ? "Full intake form" : "Quick Intake Mode";
  if (enabled) renderQuickStep();
  else {
    // Return borrowed nodes to the full form.
    document.querySelector("#fullForm details:nth-of-type(4) .cn-section-body").append(nodes.conditionResults, nodes.conditionList);
    renderConditions();
  }
}

// --- evaluation ------------------------------------------------------------

async function evaluate() {
  try {
    nodes.evaluate.disabled = true;
    nodes.evaluate.textContent = "Evaluating…";
    const caseId = await ensureCase();
    await autosave.flush();
    await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}`, { method: "PATCH", body: collectPayload() });
    await api(`/api/underwriting/cases/${encodeURIComponent(caseId)}/evaluate`, { method: "POST", body: {} });
    window.location.assign(`/underwriting/cases/${encodeURIComponent(caseId)}`);
  } catch (error) {
    nodes.evaluate.disabled = false;
    nodes.evaluate.textContent = "Evaluate placement";
    showError(nodes.banners, `Could not evaluate: ${error.message}`);
  }
}

// --- boot ------------------------------------------------------------------

async function boot() {
  nodes.banners.append(disclaimerBanner(), demoBanner());
  try {
    state.bootstrap = await api("/api/underwriting/bootstrap");
    state.conditions = state.bootstrap.conditions;

    state.bootstrap.tobaccoProducts.forEach((product) => {
      nodes.tobaccoProducts.append(el("label", { class: "cn-check" }, [
        el("input", { type: "checkbox", id: `tobacco-${product.key}` }),
        el("span", { text: product.label })
      ]));
    });
    state.bootstrap.functionalFields.forEach((field) => {
      nodes.functionalFields.append(el("label", { class: "cn-check" }, [
        el("input", { type: "checkbox", id: `functional-${field.key}` }),
        el("span", { text: field.label })
      ]));
    });

    // Offer CRM leads for association.
    try {
      const crm = await api("/api/leads");
      (crm.leads || []).forEach((lead) => {
        nodes.leadSelect.append(el("option", { value: lead.id, text: `${lead.name} · ${lead.state || ""} ${lead.product || ""}`.trim() }));
      });
    } catch {
      // CRM lead list is optional; the case works without an association.
    }

    renderConditionSearch("");
    renderConditions();
    renderMedications();
    renderReview();
  } catch (error) {
    showError(nodes.banners, `Could not load the intake form: ${error.message}`);
  }
}

nodes.form.addEventListener("input", (event) => {
  if (event.target.id === "conditionSearch") return;
  scheduleSave();
  updateAge();
  updateBMI();
  renderReview();
});
nodes.form.addEventListener("change", (event) => {
  if (event.target.closest(".cn-check")) event.target.closest(".cn-check").classList.toggle("on", event.target.checked);
  scheduleSave();
  renderReview();
});
nodes.conditionSearch.addEventListener("input", () => renderConditionSearch(nodes.conditionSearch.value));
document.getElementById("addMedication").addEventListener("click", addMedication);
nodes.evaluate.addEventListener("click", evaluate);
nodes.toggleQuick.addEventListener("click", () => setQuickMode(!state.quickMode));
nodes.quickBack.addEventListener("click", () => {
  state.quickStep = Math.max(0, state.quickStep - 1);
  renderQuickStep();
});
nodes.quickNext.addEventListener("click", () => {
  state.quickStep = Math.min(QUICK_STEPS.length - 1, state.quickStep + 1);
  renderQuickStep();
});

document.addEventListener("keydown", (event) => {
  if (!event.altKey) return;
  if (event.key.toLowerCase() === "e") {
    event.preventDefault();
    evaluate();
  }
  if (event.key.toLowerCase() === "q") {
    event.preventDefault();
    setQuickMode(!state.quickMode);
  }
});

const existingCaseId = new URLSearchParams(window.location.search).get("caseId");
if (existingCaseId) state.caseId = existingCaseId;

boot();
