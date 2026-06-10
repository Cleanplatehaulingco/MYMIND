const defaultLeads = [
  {
    id: "lead-001",
    name: "Sarah Mitchell",
    state: "TX",
    source: "Mortgage protection landing page",
    product: "Mortgage protection",
    status: "Hot",
    score: 91,
    lastTouch: "2026-06-06",
    nextAction: "Call today + send short reactivation text",
    notes: "Homeowner requested protection info after closing. Opened last two emails.",
    consent: "Web form opt-in recorded",
    conversionBucket: "Recent mortgage protection inquiry with email engagement"
  },
  {
    id: "lead-002",
    name: "James Rodriguez",
    state: "FL",
    source: "Final expense lead vendor",
    product: "Final expense",
    status: "Warm",
    score: 77,
    lastTouch: "2026-05-30",
    nextAction: "Send value follow-up and ask if protection is still a priority",
    notes: "Asked about burial cost coverage for spouse. No appointment yet.",
    consent: "Vendor consent documentation pending review",
    conversionBucket: "Final expense inquiry with spouse context; blocked until source is reviewed"
  },
  {
    id: "lead-003",
    name: "Angela Brooks",
    state: "NC",
    source: "Facebook lead form",
    product: "Term life",
    status: "No-show",
    score: 84,
    lastTouch: "2026-06-02",
    nextAction: "Send no-show recovery message with two calendar options",
    notes: "Missed Saturday appointment. Has two kids and mortgage balance.",
    consent: "Lead form opt-in recorded",
    conversionBucket: "No-show recovery: already agreed to an appointment once"
  },
  {
    id: "lead-004",
    name: "Robert Kim",
    state: "GA",
    source: "Old CRM import",
    product: "IUL review",
    status: "Needs approval",
    score: 68,
    lastTouch: "2026-04-18",
    nextAction: "Review compliance language before sending",
    notes: "Interested in cash value discussion. Avoid performance claims.",
    consent: "CRM source needs confirmation",
    conversionBucket: "Old CRM lead with detailed notes; needs consent/source cleanup first"
  },
  {
    id: "lead-005",
    name: "Denise Walker",
    state: "AZ",
    source: "Referral",
    product: "Life insurance review",
    status: "Appointment set",
    score: 88,
    lastTouch: "2026-06-08",
    nextAction: "Confirm appointment and send prep checklist",
    notes: "Appointment booked for Thursday. Wants spouse included.",
    consent: "Referral permission confirmed",
    conversionBucket: "Referral lead with appointment already set"
  }
];

const defaultResources = {
  playbooks: [
    {
      title: "Mortgage Protection Revival",
      useCase: "Old homeowner or mortgage protection leads",
      moneyLever: "Recovers leads already paid for and moves them to a licensed review appointment.",
      steps: ["Confirm consent/source.", "Segment by mortgage context.", "Send a permission-based reactivation.", "Offer two appointment windows."],
      safeOpener: "Hi {{first_name}}, quick follow-up on the mortgage protection info you requested. Is protecting the home still something you want to review with a licensed agent, or should I close this out?"
    }
  ],
  objections: [
    {
      objection: "I already have coverage.",
      safeResponse: "That may be great. A quick review can simply confirm whether what you have still matches your current mortgage, family, and budget.",
      nextQuestion: "Has anything changed since you first set it up?"
    }
  ],
  dailyTools: [
    {
      title: "Hot Lead Call Block",
      cadence: "Daily",
      task: "Call the top 10 hot leads before doing admin work.",
      whyItPays: "Speed-to-lead and prioritization turn existing lead spend into appointments."
    }
  ]
};

const state = {
  leads: loadJSON("raa_leads", defaultLeads),
  selectedId: localStorage.getItem("raa_selected_lead") || defaultLeads[0].id,
  log: loadJSON("raa_audit_log", []),
  resources: defaultResources,
  resourceTab: "playbooks",
  agency: null,
  agents: [],
  campaigns: [],
  enterprise: null,
  apiOnline: false
};

const els = {
  metricTotal: document.getElementById("metricTotal"),
  metricHot: document.getElementById("metricHot"),
  metricAppointments: document.getElementById("metricAppointments"),
  metricApproval: document.getElementById("metricApproval"),
  agencyName: document.getElementById("agencyName"),
  agencyPremium: document.getElementById("agencyPremium"),
  premiumProgress: document.getElementById("premiumProgress"),
  agencyAppointments: document.getElementById("agencyAppointments"),
  appointmentProgress: document.getElementById("appointmentProgress"),
  activeAgents: document.getElementById("activeAgents"),
  activeCampaigns: document.getElementById("activeCampaigns"),
  agentRows: document.getElementById("agentRows"),
  campaignList: document.getElementById("campaignList"),
  csvImportText: document.getElementById("csvImportText"),
  previewImport: document.getElementById("previewImport"),
  commitImport: document.getElementById("commitImport"),
  rescoreLeads: document.getElementById("rescoreLeads"),
  importSummary: document.getElementById("importSummary"),
  campaignName: document.getElementById("campaignName"),
  campaignSegment: document.getElementById("campaignSegment"),
  campaignPremium: document.getElementById("campaignPremium"),
  createCampaign: document.getElementById("createCampaign"),
  loadApprovals: document.getElementById("loadApprovals"),
  pilotReport: document.getElementById("pilotReport"),
  pilotOutput: document.getElementById("pilotOutput"),
  fullReport: document.getElementById("fullReport"),
  sourceAnalysis: document.getElementById("sourceAnalysis"),
  agentSuccessPlan: document.getElementById("agentSuccessPlan"),
  analysisOutput: document.getElementById("analysisOutput"),
  coverageGapValue: document.getElementById("coverageGapValue"),
  revivalRoiValue: document.getElementById("revivalRoiValue"),
  coverageGapDetail: document.getElementById("coverageGapDetail"),
  revivalRoiDetail: document.getElementById("revivalRoiDetail"),
  recommendedTool: document.getElementById("recommendedTool"),
  recommendedToolWhy: document.getElementById("recommendedToolWhy"),
  resourceList: document.getElementById("resourceList"),
  search: document.getElementById("searchLeads"),
  statusFilter: document.getElementById("statusFilter"),
  activeFilterLabel: document.getElementById("activeFilterLabel"),
  rows: document.getElementById("leadRows"),
  leadName: document.getElementById("leadName"),
  leadSubtitle: document.getElementById("leadSubtitle"),
  leadStatus: document.getElementById("leadStatus"),
  leadDetails: document.getElementById("leadDetails"),
  draftMessage: document.getElementById("draftMessage"),
  checkConsent: document.getElementById("checkConsent"),
  checkHuman: document.getElementById("checkHuman"),
  checkClaims: document.getElementById("checkClaims"),
  reviewDraftCompliance: document.getElementById("reviewDraftCompliance"),
  complianceReview: document.getElementById("complianceReview"),
  approveDraft: document.getElementById("approveDraft"),
  markAppointment: document.getElementById("markAppointment"),
  auditLog: document.getElementById("auditLog"),
  clearLog: document.getElementById("clearLog"),
  exportLog: document.getElementById("exportLog"),
  resetDemo: document.getElementById("resetDemo"),
  copilotMessages: document.getElementById("copilotMessages"),
  copilotForm: document.getElementById("copilotForm"),
  copilotQuestion: document.getElementById("copilotQuestion"),
  toggleCopilot: document.getElementById("toggleCopilot"),
  copilotBody: document.getElementById("copilotBody"),
  calculatorQuestion: document.getElementById("calculatorQuestion"),
  askCalculator: document.getElementById("askCalculator"),
  startCalculatorVoice: document.getElementById("startCalculatorVoice"),
  calculatorOutput: document.getElementById("calculatorOutput"),
  calculatorInputs: ["mortgageBalance", "incomeReplacement", "finalExpense", "existingCoverage", "oldLeads", "replyRate", "bookingRate", "closeRate", "averageCommission"].map((id) => document.getElementById(id))
};

function loadJSON(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function save() {
  localStorage.setItem("raa_leads", JSON.stringify(state.leads));
  localStorage.setItem("raa_audit_log", JSON.stringify(state.log));
  localStorage.setItem("raa_selected_lead", state.selectedId);
}

function applyServerState(payload) {
  if (payload.leads) state.leads = payload.leads;
  if (payload.auditEvents) state.log = payload.auditEvents;
  if (payload.lead) {
    state.leads = state.leads.map((lead) => lead.id === payload.lead.id ? payload.lead : lead);
  }
  if (payload.agency) state.agency = payload.agency;
  if (payload.agents) state.agents = payload.agents;
  if (payload.campaigns) state.campaigns = payload.campaigns;
  state.apiOnline = true;
  save();
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "API request failed");
  applyServerState(payload);
  return payload;
}

async function loadFromAPI() {
  try {
    await apiRequest("/api/leads");
    const resourceResponse = await fetch("/api/resources/life-insurance");
    if (resourceResponse.ok) state.resources = await resourceResponse.json();
    const enterpriseResponse = await fetch("/api/enterprise/summary");
    if (enterpriseResponse.ok) {
      state.enterprise = await enterpriseResponse.json();
      state.agency = state.enterprise.agency;
      state.agents = state.enterprise.agents || [];
      state.campaigns = state.enterprise.campaigns || [];
    }
  } catch (error) {
    state.apiOnline = false;
    console.warn("Revenue Atlas API unavailable; using local demo mode.", error.message);
  }
}

function selectedLead() {
  return state.leads.find((lead) => lead.id === state.selectedId) || state.leads[0];
}

function statusClass(status) {
  if (["Hot", "Appointment set", "Approved"].includes(status)) return "good";
  if (["Warm", "No-show"].includes(status)) return "warm";
  if (status === "Needs approval") return "bad";
  return "";
}

function draftFor(lead) {
  const opener = lead.status === "No-show"
    ? `Hi ${lead.name.split(" ")[0]}, sorry we missed each other for the appointment.`
    : `Hi ${lead.name.split(" ")[0]}, this is a quick follow-up on your earlier request about ${lead.product.toLowerCase()}.`;
  return `${opener} Are you still interested in reviewing options with a licensed agent? If so, I can send over a couple of times for a short conversation. No pressure — just want to make sure you have the information you asked for.`;
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Math.max(0, Number(value) || 0));
}

function numberValue(id) {
  const input = document.getElementById(id);
  return Number(input?.value || 0);
}

function recommendedToolFor(lead) {
  if (!lead) return { title: "Select a lead", why: "The system will recommend the best playbook." };
  if (lead.status === "No-show") return { title: "No-Show Recovery", why: "They already agreed to talk once — recover the appointment before buying more leads." };
  if (/mortgage|homeowner/i.test(`${lead.product} ${lead.source} ${lead.notes}`)) return { title: "Mortgage Protection Revival", why: "Tie follow-up to the original home-protection request and move to a licensed review." };
  if (/final expense|burial|spouse/i.test(`${lead.product} ${lead.notes}`)) return { title: "Final Expense Family Context", why: "Use empathy and family-planning context without fear or pressure language." };
  if (/referral/i.test(lead.source)) return { title: "Referral Conversion", why: "Warm trust path — confirm appointment and ask for adjacent referrals after a good call." };
  return { title: "Soft Reactivation", why: "Ask whether the original request is still worth reviewing or should be closed out." };
}

function filteredLeads() {
  const query = els.search.value.trim().toLowerCase();
  const status = els.statusFilter.value;
  return state.leads.filter((lead) => {
    const matchesStatus = status === "all" || lead.status === status;
    const haystack = `${lead.name} ${lead.state} ${lead.source} ${lead.product} ${lead.status}`.toLowerCase();
    return matchesStatus && (!query || haystack.includes(query));
  });
}


function percent(value) {
  return `${Math.round(Math.max(0, Number(value) || 0) * 100)}%`;
}

function renderEnterprise() {
  const enterprise = state.enterprise || {};
  const agency = state.agency || { name: "Enterprise Life Distribution Demo", weeklyPremiumTarget: 250000, appointmentTarget: 180 };
  const agents = state.agents || [];
  const campaigns = state.campaigns || [];
  const projectedPremium = agents.reduce((sum, agent) => sum + Number(agent.projectedPremium || 0), 0);
  const appointments = agents.reduce((sum, agent) => sum + Number(agent.appointments || 0), 0);
  els.agencyName.textContent = agency.name || "Agency rollout dashboard";
  els.agencyPremium.textContent = formatCurrency(projectedPremium);
  els.premiumProgress.textContent = `${percent(enterprise.metrics?.premiumTargetProgress || projectedPremium / Number(agency.weeklyPremiumTarget || 1))} of weekly target`;
  els.agencyAppointments.textContent = appointments;
  els.appointmentProgress.textContent = `${percent(enterprise.metrics?.appointmentTargetProgress || appointments / Number(agency.appointmentTarget || 1))} of appointment target`;
  els.activeAgents.textContent = agents.length;
  els.activeCampaigns.textContent = campaigns.length;
  els.agentRows.innerHTML = [...agents].sort((a, b) => Number(b.projectedPremium || 0) - Number(a.projectedPremium || 0)).map((agent) => `
    <tr>
      <td><strong>${escapeHTML(agent.name)}</strong><br><small>${escapeHTML(agent.level)} · ${escapeHTML(agent.upline)}</small></td>
      <td>${agent.hotLeads}</td>
      <td>${agent.appointments}</td>
      <td>${agent.noShowsRecovered}</td>
      <td><strong>${formatCurrency(agent.projectedPremium)}</strong><br><small>${Math.round(Number(agent.placementRate || 0) * 100)}% placement</small></td>
      <td><span class="badge ${agent.status === "Top performer" || agent.status === "On pace" ? "good" : "warm"}">${escapeHTML(agent.status)}</span></td>
    </tr>
  `).join("") || `<tr><td colspan="6">No agent data loaded.</td></tr>`;
  els.campaignList.innerHTML = campaigns.map((campaign) => `
    <article class="campaign-card">
      <strong>${escapeHTML(campaign.name)}</strong>
      <span>${escapeHTML(campaign.segment)} · ${campaign.leads} leads</span>
      <p><em>${formatCurrency(campaign.projectedPremium)}</em> projected premium · ${Math.round(Number(campaign.replyRate || 0) * 100)}% reply · ${Math.round(Number(campaign.bookingRate || 0) * 100)}% booking</p>
      <p>${escapeHTML(campaign.complianceStatus)}</p>
    </article>
  `).join("") || `<p>No campaigns loaded.</p>`;
}

function summaryHTML(payload) {
  const summary = payload.summary || {};
  return `<strong>Import preview</strong><ul><li>Total rows: ${summary.totalRows || 0}</li><li>Valid leads: ${summary.validLeads || 0}</li><li>Blocked for review: ${summary.blockedForReview || 0}</li><li>Missing contact: ${summary.missingContact || 0}</li></ul>${(payload.preview || []).map((lead) => `<p><strong>${escapeHTML(lead.name)}</strong> · grade ${escapeHTML(lead.grade || "")}, score ${lead.score} · ${escapeHTML(lead.conversionBucket || "")}</p>`).join("")}`;
}

async function previewImport() {
  try {
    const payload = await apiRequest("/api/leads/import-preview", { method: "POST", body: JSON.stringify({ csv: els.csvImportText.value }) });
    els.importSummary.innerHTML = summaryHTML(payload);
  } catch (error) {
    els.importSummary.textContent = `Import preview failed: ${error.message}`;
  }
}

async function commitImport() {
  try {
    const payload = await apiRequest("/api/leads/import-commit", { method: "POST", body: JSON.stringify({ csv: els.csvImportText.value }) });
    els.importSummary.innerHTML = `${summaryHTML(payload)}<p><strong>Committed.</strong> Lead book now has ${state.leads.length} leads.</p>`;
    render();
  } catch (error) {
    els.importSummary.textContent = `Import commit failed: ${error.message}`;
  }
}

async function rescoreLeads() {
  try {
    const payload = await apiRequest("/api/leads/rescore", { method: "POST" });
    els.importSummary.innerHTML = `<strong>Rescored ${payload.scored.length} leads.</strong><p>Top score: ${Math.max(...payload.scored.map((lead) => lead.score))}</p>`;
    render();
  } catch (error) {
    els.importSummary.textContent = `Rescore failed: ${error.message}`;
  }
}

async function createCampaign() {
  try {
    const payload = await apiRequest("/api/campaigns", {
      method: "POST",
      body: JSON.stringify({ name: els.campaignName.value, segment: els.campaignSegment.value, projectedPremium: Number(els.campaignPremium.value || 0) })
    });
    els.pilotOutput.innerHTML = `<strong>Campaign created:</strong> ${escapeHTML(payload.campaign.name)} · ${formatCurrency(payload.campaign.projectedPremium)} projected premium · ${escapeHTML(payload.campaign.complianceStatus)}`;
    state.campaigns = payload.campaigns || state.campaigns;
    renderEnterprise();
  } catch (error) {
    els.pilotOutput.textContent = `Campaign creation failed: ${error.message}`;
  }
}

async function loadApprovals() {
  try {
    const response = await fetch("/api/approvals");
    const payload = await response.json();
    els.pilotOutput.innerHTML = `<strong>Approval queue:</strong> ${payload.total} item(s)<ul><li>Lead approvals: ${payload.leadApprovals.length}</li><li>Campaign approvals: ${payload.campaignApprovals.length}</li></ul>`;
  } catch (error) {
    els.pilotOutput.textContent = `Approval load failed: ${error.message}`;
  }
}

async function generatePilotReport() {
  try {
    const response = await fetch("/api/reports/pilot");
    const report = await response.json();
    els.pilotOutput.innerHTML = `<strong>Pilot report generated</strong><ul><li>Leads: ${report.summary.leadsImported}</li><li>Hot leads: ${report.summary.hotLeads}</li><li>Consent review: ${report.summary.blockedForConsentReview}</li><li>Appointments: ${report.summary.appointmentsSet}</li><li>Projected premium: ${formatCurrency(report.summary.projectedPremium)}</li></ul>`;
  } catch (error) {
    els.pilotOutput.textContent = `Pilot report failed: ${error.message}`;
  }
}

function reportCards(items) {
  return `<div class="report-grid">${items.map(([label, value]) => `<div class="report-card"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value)}</strong></div>`).join("")}</div>`;
}

async function loadFullReport() {
  try {
    const response = await fetch("/api/reports/full");
    const report = await response.json();
    const summary = report.executiveSummary;
    els.analysisOutput.innerHTML = `
      <strong>${escapeHTML(summary.headline)}</strong>
      ${reportCards([
        ["Projected weekly premium", formatCurrency(summary.projectedWeeklyPremium)],
        ["Tracked annual premium", formatCurrency(summary.trackedAnnualPremium)],
        ["Hot lead opportunity", String(summary.hotLeadOpportunity)],
        ["Consent backlog", String(summary.consentReviewBacklog)]
      ])}
      <h3>Leadership actions</h3><ul>${report.leadershipActions.map((action) => `<li>${escapeHTML(action)}</li>`).join("")}</ul>
      <h3>Top source recommendation</h3><p>${escapeHTML(report.sourceAnalysis[0]?.source || "No source data")} · ${escapeHTML(report.sourceAnalysis[0]?.recommendation || "Import leads to analyze sources.")}</p>
      <h3>Compliance</h3><p>${escapeHTML(report.complianceSummary.warning)}</p>`;
  } catch (error) {
    els.analysisOutput.textContent = `Full report failed: ${error.message}`;
  }
}

async function loadSourceAnalysis() {
  try {
    const response = await fetch("/api/analysis/sources");
    const payload = await response.json();
    els.analysisOutput.innerHTML = `<strong>Lead source analysis</strong>${payload.sources.map((source) => `<div class="resource-item"><span>${escapeHTML(source.source)}</span><strong>${source.leads} leads · avg score ${source.averageScore}</strong><p>${source.blockedForReview} blocked for review · ${source.appointmentOrPlaced} appointment/placed.</p><p>${escapeHTML(source.recommendation)}</p></div>`).join("")}`;
  } catch (error) {
    els.analysisOutput.textContent = `Source analysis failed: ${error.message}`;
  }
}

async function loadAgentSuccessPlan() {
  try {
    const agentId = state.agents[0]?.id || "agent-001";
    const response = await fetch(`/api/agents/${agentId}/success-plan`);
    const plan = await response.json();
    els.analysisOutput.innerHTML = `<strong>${escapeHTML(plan.agent.name)} · ${escapeHTML(plan.focus)} · activity ${plan.activityScore}/100</strong><h3>Today's plan</h3><ul>${plan.today.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul><h3>Coaching</h3><ul>${plan.coaching.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul><p>${escapeHTML(plan.managerNote)}</p>`;
  } catch (error) {
    els.analysisOutput.textContent = `Agent success plan failed: ${error.message}`;
  }
}


function calculatorInputPayload() {
  return {
    mortgageBalance: numberValue("mortgageBalance"),
    incomeReplacement: numberValue("incomeReplacement"),
    finalExpense: numberValue("finalExpense"),
    existingCoverage: numberValue("existingCoverage"),
    oldLeads: numberValue("oldLeads"),
    replyRate: numberValue("replyRate"),
    bookingRate: numberValue("bookingRate"),
    closeRate: numberValue("closeRate"),
    averageCommission: numberValue("averageCommission")
  };
}

function renderCalculatorAnswer(payload) {
  const inputs = payload.inputs || {};
  return `
    <strong>${escapeHTML(payload.answer || "Calculator response generated.")}</strong>
    <h3>Math</h3>
    <ul>${(payload.calculation || []).map((step) => `<li>${escapeHTML(step)}</li>`).join("")}</ul>
    <h3>Next revenue actions</h3>
    <ul>${(payload.nextActions || []).map((action) => `<li>${escapeHTML(action)}</li>`).join("")}</ul>
    <h3>Assumptions</h3>
    <p>Leads ${inputs.oldLeads ?? "—"} · reply ${inputs.replyRate ?? "—"}% · booking ${inputs.bookingRate ?? "—"}% · close ${inputs.closeRate ?? "—"}% · avg commission ${formatCurrency(inputs.averageCommission || 0)}</p>
    <h3>Compliance notes</h3>
    <ul>${(payload.complianceNotes || []).map((note) => `<li>${escapeHTML(note)}</li>`).join("")}</ul>
  `;
}


function startCalculatorVoiceInput() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    els.calculatorOutput.textContent = "Voice input is not available in this browser. Use the text box or device keyboard dictation.";
    return;
  }
  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  els.calculatorOutput.textContent = "Listening for your calculator question...";
  recognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || "";
    els.calculatorQuestion.value = transcript;
    els.calculatorOutput.textContent = "Voice question captured. Tap Ask AI calculator to run the math.";
  };
  recognition.onerror = (event) => {
    els.calculatorOutput.textContent = `Voice input stopped: ${event.error || "unknown error"}. You can still type the question.`;
  };
  recognition.start();
}

async function askCalculatorCoach() {
  const question = els.calculatorQuestion.value.trim();
  if (!question) {
    els.calculatorOutput.textContent = "Ask a coverage-gap, lead-revival ROI, or activity target question first.";
    return;
  }
  els.calculatorOutput.textContent = "Calculating with current page assumptions...";
  try {
    const payload = await apiRequest("/api/calculator/assist", {
      method: "POST",
      body: JSON.stringify({ question, inputs: calculatorInputPayload(), leadId: selectedLead()?.id })
    });
    els.calculatorOutput.innerHTML = renderCalculatorAnswer(payload);
  } catch (error) {
    const coverageGap = numberValue("mortgageBalance") + numberValue("incomeReplacement") + numberValue("finalExpense") - numberValue("existingCoverage");
    const revivalRoi = numberValue("oldLeads") * (numberValue("replyRate") / 100) * (numberValue("bookingRate") / 100) * (numberValue("closeRate") / 100) * numberValue("averageCommission");
    els.calculatorOutput.innerHTML = `<strong>Local calculator fallback</strong><p>Coverage planning gap: ${formatCurrency(coverageGap)}. Revived-lead commission opportunity: ${formatCurrency(revivalRoi)}.</p><p>${escapeHTML(error.message)}</p><p>Planning math only; licensed review required.</p>`;
  }
}

function renderComplianceReview(review) {
  const flagList = (review.flags || []).map((flag) => `<li><strong>${escapeHTML(flag.severity.toUpperCase())}</strong> · ${escapeHTML(flag.issue)} <em>Use: ${escapeHTML(flag.suggestedReplacement)}</em></li>`).join("");
  return `
    <strong class="risk-${escapeHTML(review.riskLevel || "clear")}">Risk level: ${escapeHTML(review.riskLevel || "clear")}</strong>
    ${flagList ? `<ul>${flagList}</ul>` : "<p>No risky claim patterns found in this deterministic review.</p>"}
    <h3>Required actions</h3>
    <ul>${(review.requiredActions || []).map((action) => `<li>${escapeHTML(action)}</li>`).join("")}</ul>
    <h3>Safe language</h3>
    <ul>${(review.approvedLanguageAlternatives || []).map((line) => `<li>${escapeHTML(line)}</li>`).join("")}</ul>
    <p>${escapeHTML(review.disclaimer || "Final approval belongs to licensed/compliance review.")}</p>
  `;
}

async function reviewDraftCompliance() {
  els.complianceReview.textContent = "Reviewing draft language...";
  try {
    const review = await apiRequest("/api/compliance/review", {
      method: "POST",
      body: JSON.stringify({ text: els.draftMessage.value })
    });
    els.complianceReview.innerHTML = renderComplianceReview(review);
  } catch (error) {
    els.complianceReview.textContent = `Compliance review failed: ${error.message}`;
  }
}

function renderMetrics() {  els.metricTotal.textContent = state.leads.length;
  els.metricHot.textContent = state.leads.filter((lead) => lead.score >= 80 && lead.status !== "Appointment set").length;
  els.metricAppointments.textContent = state.leads.filter((lead) => lead.status === "Appointment set").length;
  els.metricApproval.textContent = state.leads.filter((lead) => lead.status === "Needs approval" || lead.status === "Hot").length;
}

function renderCalculators() {
  const coverageGap = numberValue("mortgageBalance") + numberValue("incomeReplacement") + numberValue("finalExpense") - numberValue("existingCoverage");
  const revivalRoi = numberValue("oldLeads") * (numberValue("replyRate") / 100) * (numberValue("bookingRate") / 100) * (numberValue("closeRate") / 100) * numberValue("averageCommission");
  els.coverageGapValue.textContent = formatCurrency(coverageGap);
  els.coverageGapDetail.textContent = formatCurrency(coverageGap);
  els.revivalRoiValue.textContent = formatCurrency(revivalRoi);
  els.revivalRoiDetail.textContent = formatCurrency(revivalRoi);
}

function renderRecommendedTool() {
  const recommendation = recommendedToolFor(selectedLead());
  els.recommendedTool.textContent = recommendation.title;
  els.recommendedToolWhy.textContent = recommendation.why;
}

function renderResources() {
  const items = state.resources[state.resourceTab] || [];
  els.resourceList.innerHTML = items.map((item) => {
    if (state.resourceTab === "playbooks") {
      return `<article class="resource-item"><span>${escapeHTML(item.useCase)}</span><strong>${escapeHTML(item.title)}</strong><p>${escapeHTML(item.moneyLever)}</p><ul>${item.steps.map((step) => `<li>${escapeHTML(step)}</li>`).join("")}</ul><p><strong>Safe opener:</strong> ${escapeHTML(item.safeOpener)}</p></article>`;
    }
    if (state.resourceTab === "objections") {
      return `<article class="resource-item"><span>Objection handler</span><strong>${escapeHTML(item.objection)}</strong><p>${escapeHTML(item.safeResponse)}</p><p><strong>Next question:</strong> ${escapeHTML(item.nextQuestion)}</p></article>`;
    }
    return `<article class="resource-item"><span>${escapeHTML(item.cadence)}</span><strong>${escapeHTML(item.title)}</strong><p>${escapeHTML(item.task)}</p><p><strong>Why it pays:</strong> ${escapeHTML(item.whyItPays)}</p></article>`;
  }).join("") || `<p>No resources loaded yet.</p>`;
}

function renderRows() {
  const rows = filteredLeads();
  els.activeFilterLabel.textContent = els.statusFilter.value === "all" ? "All leads" : els.statusFilter.value;
  els.rows.innerHTML = rows.map((lead) => `
    <tr class="${lead.id === state.selectedId ? "selected" : ""}" data-id="${lead.id}">
      <td><strong>${lead.name}</strong><br><small>${lead.state} · ${lead.source}</small></td>
      <td>${lead.product}<br><small>Last touch ${lead.lastTouch}</small></td>
      <td><span class="badge ${statusClass(lead.status)}">${lead.status}</span></td>
      <td><strong>${lead.score}</strong></td>
      <td>${lead.nextAction}</td>
    </tr>
  `).join("") || `<tr><td colspan="5">No leads match this view.</td></tr>`;
}

function renderDetail() {
  const lead = selectedLead();
  if (!lead) return;
  els.leadName.textContent = lead.name;
  els.leadSubtitle.textContent = `${lead.product} · ${lead.state} · ${lead.source}`;
  els.leadStatus.textContent = lead.status;
  els.leadStatus.className = `badge ${statusClass(lead.status)}`;
  els.leadDetails.innerHTML = [
    ["Score", lead.score],
    ["Last touch", lead.lastTouch],
    ["Consent/source", lead.consent],
    ["Conversion bucket", lead.conversionBucket || "Standard reactivation"],
    ["Next action", lead.nextAction],
    ["Notes", lead.notes],
    ["Lead ID", lead.id]
  ].map(([label, value]) => `<div class="detail-item"><small>${label}</small><strong>${value}</strong></div>`).join("");
  els.draftMessage.value = draftFor(lead);
  els.checkConsent.checked = false;
  els.checkHuman.checked = false;
  els.checkClaims.checked = false;
  els.complianceReview.textContent = "Draft review will appear here.";
  renderRecommendedTool();
  updateApprovalState();
}

function renderLog() {
  els.auditLog.innerHTML = state.log.slice().reverse().map((entry) => `
    <div class="log-item">
      <strong>${entry.action} · ${entry.leadName}</strong>
      <small>${entry.timestamp}</small>
      <p>${entry.message}</p>
    </div>
  `).join("") || `<p>No local audit events yet. Approve a draft or set an appointment to create one.</p>`;
}

function pageContext() {
  const lead = selectedLead();
  return {
    lead,
    draft: els.draftMessage.value,
    checks: {
      consent: els.checkConsent.checked,
      human: els.checkHuman.checked,
      claims: els.checkClaims.checked
    },
    visibleLeadCount: filteredLeads().length,
    activeStatusFilter: els.statusFilter.value,
    auditEvents: state.log.filter((event) => event.leadId === lead?.id).slice(-3)
  };
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function addCopilotMessage(role, html) {
  const label = role === "user" ? "You" : "Revenue Atlas Copilot";
  const item = document.createElement("div");
  item.className = `copilot-message ${role}`;
  item.innerHTML = `<strong>${label}</strong>${html}`;
  els.copilotMessages.appendChild(item);
  els.copilotMessages.scrollTop = els.copilotMessages.scrollHeight;
}

function guidancePayloadToHTML(guidance) {
  return `<p>${escapeHTML(guidance.summary)}</p><ul>${guidance.bullets.map((bullet) => `<li>${escapeHTML(bullet)}</li>`).join("")}</ul><p>${escapeHTML(guidance.disclaimer)}</p>`;
}

function guidanceFor(promptType, freeText = "") {
  const { lead, draft, checks, visibleLeadCount, activeStatusFilter, auditEvents } = pageContext();
  if (!lead) return "<p>Select a lead first so I can read the active page context.</p>";

  const missingChecks = [
    !checks.consent && "verify consent/source",
    !checks.human && "complete licensed human review",
    !checks.claims && "confirm no guarantees/advice/misleading urgency"
  ].filter(Boolean);
  const sourceWarning = /pending|needs confirmation/i.test(lead.consent)
    ? `<li><strong>Do not activate outbound follow-up yet:</strong> ${escapeHTML(lead.consent)}.</li>`
    : `<li>Consent/source note on page: ${escapeHTML(lead.consent)}.</li>`;
  const proofLine = auditEvents.length
    ? `<li>Recent audit proof: ${auditEvents.map((event) => escapeHTML(event.action)).join(", ")}.</li>`
    : "<li>No audit events for this lead yet. Create proof by approving a draft or logging an appointment outcome.</li>";

  if (promptType === "explain") {
    return `<p>I’m reading the selected lead, score, source, status, draft, checks, and local audit log.</p><ul><li>${escapeHTML(lead.name)} is a ${escapeHTML(lead.status)} lead scored ${lead.score}/100 for ${escapeHTML(lead.product)}.</li><li>Top-conversion bucket: ${escapeHTML(lead.conversionBucket || "Standard reactivation")}.</li><li>Current next action: ${escapeHTML(lead.nextAction)}.</li>${sourceWarning}${proofLine}<li>Current view has ${visibleLeadCount} lead(s) with filter: ${escapeHTML(activeStatusFilter)}.</li></ul>`;
  }

  if (promptType === "call") {
    return `<p>Sales-call prep for ${escapeHTML(lead.name)}:</p><ul><li>Open with the original context: ${escapeHTML(lead.source)} / ${escapeHTML(lead.product)}.</li><li>Ask: “Is protecting this still something you want to review, or should I close this out?”</li><li>Confirm state and basic goal before discussing options.</li><li>Stay consultative: no promises about price, approval, benefits, or savings.</li><li>If interested, book the shortest next step: a licensed review appointment.</li></ul>`;
  }

  if (promptType === "draft") {
    return `<p>Draft improvement guidance:</p><ul><li>Keep it short, permission-based, and tied to the original request.</li><li>Use: “review options with a licensed agent” instead of making product recommendations.</li><li>Avoid guarantee language, urgency pressure, or implying approval/coverage.</li><li>Suggested safe draft: ${escapeHTML(draft)}</li></ul>`;
  }

  const nextStep = missingChecks.length
    ? `Before approval, ${missingChecks.join(", ")}.`
    : "All approval checks are marked. If the draft still looks accurate and compliant for the client, approve and log it.";
  return `<p>Recommended next move:</p><ul><li>${escapeHTML(nextStep)}</li><li>If this is an old lead, use a soft reactivation or no-show recovery angle instead of a hard pitch.</li><li>If they reply, move to appointment setting and log the outcome immediately.</li><li>Question received: ${escapeHTML(freeText || "What should I do next?")}</li></ul>`;
}

async function askCopilot(promptType, freeText = "") {
  if (freeText) addCopilotMessage("user", `<p>${escapeHTML(freeText)}</p>`);
  const context = pageContext();
  if (state.apiOnline) {
    try {
      const payload = await apiRequest("/api/copilot/respond", {
        method: "POST",
        body: JSON.stringify({
          leadId: context.lead?.id,
          draft: context.draft,
          checks: context.checks,
          question: freeText || promptType
        })
      });
      addCopilotMessage("assistant", guidancePayloadToHTML(payload.guidance));
      renderLog();
      return;
    } catch (error) {
      addCopilotMessage("assistant", `<p>API copilot is unavailable, so I’m using local page context. ${escapeHTML(error.message)}</p>`);
      state.apiOnline = false;
    }
  }
  const response = guidanceFor(promptType, freeText);
  addCopilotMessage("assistant", response);
}

function updateApprovalState() {
  const allChecked = els.checkConsent.checked && els.checkHuman.checked && els.checkClaims.checked;
  els.approveDraft.disabled = !selectedLead() || !allChecked;
  els.markAppointment.disabled = !selectedLead();
}

function logAction(action, message) {
  const lead = selectedLead();
  state.log.push({
    action,
    leadId: lead.id,
    leadName: lead.name,
    message,
    timestamp: new Date().toISOString()
  });
}

async function approveDraft() {
  const lead = selectedLead();
  const checks = {
    consent: els.checkConsent.checked,
    human: els.checkHuman.checked,
    claims: els.checkClaims.checked
  };
  if (state.apiOnline) {
    try {
      await apiRequest(`/api/leads/${lead.id}/approve`, {
        method: "POST",
        body: JSON.stringify({ draft: els.draftMessage.value, checks })
      });
      render();
      return;
    } catch (error) {
      addCopilotMessage("assistant", `<p>Approval API failed: ${escapeHTML(error.message)}. Using local demo approval.</p>`);
      state.apiOnline = false;
    }
  }
  lead.status = "Approved";
  lead.nextAction = "Approved draft ready for compliant outbound workflow";
  logAction("Draft approved", els.draftMessage.value);
  save();
  render();
}

async function markAppointment() {
  const lead = selectedLead();
  if (state.apiOnline) {
    try {
      await apiRequest(`/api/leads/${lead.id}/appointment`, { method: "POST" });
      render();
      return;
    } catch (error) {
      addCopilotMessage("assistant", `<p>Appointment API failed: ${escapeHTML(error.message)}. Using local demo update.</p>`);
      state.apiOnline = false;
    }
  }
  lead.status = "Appointment set";
  lead.score = Math.max(lead.score, 95);
  lead.nextAction = "Confirm appointment and send prep checklist";
  logAction("Appointment marked", "Lead marked as appointment set from the workbench.");
  save();
  render();
}

function exportLog() {
  const blob = new Blob([JSON.stringify(state.log, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "revenue-atlas-audit-log.json";
  link.click();
  URL.revokeObjectURL(url);
}

async function resetDemo() {
  if (state.apiOnline) {
    try {
      await apiRequest("/api/reset", { method: "POST" });
      state.selectedId = defaultLeads[0].id;
      render();
      return;
    } catch (error) {
      addCopilotMessage("assistant", `<p>Reset API failed: ${escapeHTML(error.message)}. Resetting local demo data.</p>`);
      state.apiOnline = false;
    }
  }
  state.leads = structuredClone(defaultLeads);
  state.selectedId = defaultLeads[0].id;
  state.log = [];
  save();
  render();
}

function render() {
  renderEnterprise();
  renderMetrics();
  renderCalculators();
  renderRows();
  renderDetail();
  renderResources();
  renderLog();
}

els.rows.addEventListener("click", (event) => {
  const row = event.target.closest("tr[data-id]");
  if (!row) return;
  state.selectedId = row.dataset.id;
  save();
  render();
});
els.search.addEventListener("input", renderRows);
els.statusFilter.addEventListener("change", renderRows);
[els.checkConsent, els.checkHuman, els.checkClaims].forEach((checkbox) => checkbox.addEventListener("change", updateApprovalState));
els.approveDraft.addEventListener("click", approveDraft);
els.markAppointment.addEventListener("click", markAppointment);
els.reviewDraftCompliance.addEventListener("click", reviewDraftCompliance);
els.clearLog.addEventListener("click", () => { state.log = []; save(); renderLog(); });
els.exportLog.addEventListener("click", exportLog);
els.resetDemo.addEventListener("click", resetDemo);
els.previewImport.addEventListener("click", previewImport);
els.commitImport.addEventListener("click", commitImport);
els.rescoreLeads.addEventListener("click", rescoreLeads);
els.createCampaign.addEventListener("click", createCampaign);
els.loadApprovals.addEventListener("click", loadApprovals);
els.pilotReport.addEventListener("click", generatePilotReport);
els.fullReport.addEventListener("click", loadFullReport);
els.sourceAnalysis.addEventListener("click", loadSourceAnalysis);
els.agentSuccessPlan.addEventListener("click", loadAgentSuccessPlan);
els.askCalculator.addEventListener("click", askCalculatorCoach);
els.startCalculatorVoice.addEventListener("click", startCalculatorVoiceInput);
els.calculatorInputs.forEach((input) => input?.addEventListener("input", renderCalculators));
document.querySelectorAll("[data-resource-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    state.resourceTab = button.dataset.resourceTab;
    document.querySelectorAll("[data-resource-tab]").forEach((tab) => tab.classList.toggle("active", tab === button));
    renderResources();
  });
});
els.copilotForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const question = els.copilotQuestion.value.trim();
  if (!question) return;
  els.copilotQuestion.value = "";
  askCopilot("next", question);
});
document.querySelectorAll("[data-prompt]").forEach((button) => {
  button.addEventListener("click", () => askCopilot(button.dataset.prompt));
});
els.toggleCopilot.addEventListener("click", () => {
  const collapsed = els.copilotBody.classList.toggle("collapsed");
  els.toggleCopilot.textContent = collapsed ? "Show" : "Hide";
  els.toggleCopilot.setAttribute("aria-expanded", String(!collapsed));
});

loadFromAPI().then(() => {
  render();
  askCopilot("next", "What is going on right now?");
});
