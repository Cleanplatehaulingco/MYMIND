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
  campaignLibrary: { playbooks: [], dispositions: [] },
  scriptLibrary: { products: [], objections: [] },
  workflow: { activeSequences: [], tasks: [], approvals: [], integrations: [], metrics: {} },
  messaging: { messages: [], appointments: [], slots: [], metrics: {} },
  activeMessageId: null,
  activeSequenceId: null,
  enterprise: null,
  owner: null,
  enterprise: null,
  apiOnline: false
};

const els = {
  authPanel: document.getElementById("authPanel"),
  authStatus: document.getElementById("authStatus"),
  loginPassword: document.getElementById("loginPassword"),
  loginRole: document.getElementById("loginRole"),
  loginButton: document.getElementById("loginButton"),
  logoutButton: document.getElementById("logoutButton"),
  metricTotal: document.getElementById("metricTotal"),
  metricHot: document.getElementById("metricHot"),
  metricAppointments: document.getElementById("metricAppointments"),
  metricApproval: document.getElementById("metricApproval"),
  pipelineMode: document.getElementById("pipelineMode"),
  pipelineSummary: document.getElementById("pipelineSummary"),
  pipelineColumns: document.getElementById("pipelineColumns"),
  pipelineFollowups: document.getElementById("pipelineFollowups"),
  scheduleMode: document.getElementById("scheduleMode"),
  scheduleSummary: document.getElementById("scheduleSummary"),
  scheduleList: document.getElementById("scheduleList"),
  crmLeadForm: document.getElementById("crmLeadForm"),
  crmFormMode: document.getElementById("crmFormMode"),
  crmLeadId: document.getElementById("crmLeadId"),
  crmName: document.getElementById("crmName"),
  crmPhone: document.getElementById("crmPhone"),
  crmEmail: document.getElementById("crmEmail"),
  crmState: document.getElementById("crmState"),
  crmProduct: document.getElementById("crmProduct"),
  crmStatus: document.getElementById("crmStatus"),
  crmSource: document.getElementById("crmSource"),
  crmNextAction: document.getElementById("crmNextAction"),
  crmNotes: document.getElementById("crmNotes"),
  crmConsent: document.getElementById("crmConsent"),
  crmFormOutput: document.getElementById("crmFormOutput"),
  loadSelectedLead: document.getElementById("loadSelectedLead"),
  saveSelectedLead: document.getElementById("saveSelectedLead"),
  clearCrmForm: document.getElementById("clearCrmForm"),
  agencyName: document.getElementById("agencyName"),
  agencyPremium: document.getElementById("agencyPremium"),
  premiumProgress: document.getElementById("premiumProgress"),
  agencyAppointments: document.getElementById("agencyAppointments"),
  appointmentProgress: document.getElementById("appointmentProgress"),
  activeAgents: document.getElementById("activeAgents"),
  activeCampaigns: document.getElementById("activeCampaigns"),
  agentRows: document.getElementById("agentRows"),
  campaignList: document.getElementById("campaignList"),
  loadOwnerTower: document.getElementById("loadOwnerTower"),
  ownerDailyReport: document.getElementById("ownerDailyReport"),
  ownerWeeklyReport: document.getElementById("ownerWeeklyReport"),
  ownerSummary: document.getElementById("ownerSummary"),
  sourceRoiRows: document.getElementById("sourceRoiRows"),
  rescueQueue: document.getElementById("rescueQueue"),
  ownerReportOutput: document.getElementById("ownerReportOutput"),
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
  complianceCommand: document.getElementById("complianceCommand"),
  roiActionPlan: document.getElementById("roiActionPlan"),
  analysisOutput: document.getElementById("analysisOutput"),
  powerDialNext: document.getElementById("powerDialNext"),
  oldLeadSprint: document.getElementById("oldLeadSprint"),
  dialerRefresh: document.getElementById("dialerRefresh"),
  dialerPanelOutput: document.getElementById("dialerPanelOutput"),
  productScriptSelect: document.getElementById("productScriptSelect"),
  showObjections: document.getElementById("showObjections"),
  loadMoneyMap: document.getElementById("loadMoneyMap"),
  successLock: document.getElementById("successLock"),
  refreshMoneyMap: document.getElementById("refreshMoneyMap"),
  runUnderwriting: document.getElementById("runUnderwriting"),
  underwritingNotes: document.getElementById("underwritingNotes"),
  buildBlueprint: document.getElementById("buildBlueprint"),
  loadPlacement: document.getElementById("loadPlacement"),
  runSalesCoach: document.getElementById("runSalesCoach"),
  salesCoachNotes: document.getElementById("salesCoachNotes"),
  productionOutput: document.getElementById("productionOutput"),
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
  campaignPlaybook: document.getElementById("campaignPlaybook"),
  dispositionButtons: document.getElementById("dispositionButtons"),
  previewCampaign: document.getElementById("previewCampaign"),
  loadWorkflowQueue: document.getElementById("loadWorkflowQueue"),
  loadDialerQueue: document.getElementById("loadDialerQueue"),
  callBrief: document.getElementById("callBrief"),
  dialLiveTwilio: document.getElementById("dialLiveTwilio"),
  approveActiveSequence: document.getElementById("approveActiveSequence"),
  exportIntegrationJob: document.getElementById("exportIntegrationJob"),
  draftClientText: document.getElementById("draftClientText"),
  sendInternalText: document.getElementById("sendInternalText"),
  sendLiveTwilio: document.getElementById("sendLiveTwilio"),
  simulateClientReply: document.getElementById("simulateClientReply"),
  autopilotOutput: document.getElementById("autopilotOutput"),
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
    const exists = state.leads.some((lead) => lead.id === payload.lead.id);
    state.leads = exists ? state.leads.map((lead) => lead.id === payload.lead.id ? payload.lead : lead) : [payload.lead, ...state.leads];
    state.selectedId = payload.lead.id;
    state.leads = state.leads.map((lead) => lead.id === payload.lead.id ? payload.lead : lead);
  }
  if (payload.agency) state.agency = payload.agency;
  if (payload.agents) state.agents = payload.agents;
  if (payload.campaigns) state.campaigns = payload.campaigns;
  if (payload.owner) state.owner = payload.owner;
  if (payload.workflow) state.workflow = payload.workflow;
  if (payload.messaging) state.messaging = payload.messaging;
  if (payload.message?.id) state.activeMessageId = payload.message.id;
  if (payload.sequence?.id) state.activeSequenceId = payload.sequence.id;
  state.apiOnline = true;
  save();
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const payload = await response.json();
  if (!response.ok) {
    if (response.status === 401 && els.authStatus) els.authStatus.textContent = "Login required before API access.";
    throw new Error(payload.error || "API request failed");
  }
  if (!response.ok) throw new Error(payload.error || "API request failed");
  applyServerState(payload);
  return payload;
}

function selectedLeadFormPayload() {
  return {
    name: els.crmName?.value?.trim() || "",
    phone: els.crmPhone?.value?.trim() || "",
    email: els.crmEmail?.value?.trim() || "",
    state: els.crmState?.value?.trim().toUpperCase() || "",
    product: els.crmProduct?.value || "Life insurance review",
    status: els.crmStatus?.value || "New",
    source: els.crmSource?.value?.trim() || "Manual CRM entry",
    nextAction: els.crmNextAction?.value?.trim() || "Call and log outcome",
    notes: els.crmNotes?.value?.trim() || "",
    consent: els.crmConsent?.value?.trim() || "Needs review"
  };
}

function clearCrmLeadForm() {
  els.crmLeadForm?.reset();
  if (els.crmLeadId) els.crmLeadId.value = "";
  if (els.crmFormMode) els.crmFormMode.textContent = "New lead";
  if (els.crmFormOutput) els.crmFormOutput.textContent = "Ready to add or update your pipeline.";
}

function loadSelectedLeadIntoForm() {
  const lead = selectedLead();
  if (!lead) {
    if (els.crmFormOutput) els.crmFormOutput.textContent = "Select a lead first.";
    return;
  }
  if (els.crmLeadId) els.crmLeadId.value = lead.id || "";
  if (els.crmName) els.crmName.value = lead.name || "";
  if (els.crmPhone) els.crmPhone.value = lead.phone || "";
  if (els.crmEmail) els.crmEmail.value = lead.email || "";
  if (els.crmState) els.crmState.value = lead.state || "";
  if (els.crmProduct) els.crmProduct.value = lead.product || "Life insurance review";
  if (els.crmStatus) els.crmStatus.value = lead.status || "Warm";
  if (els.crmSource) els.crmSource.value = lead.source || "";
  if (els.crmNextAction) els.crmNextAction.value = lead.nextAction || "";
  if (els.crmNotes) els.crmNotes.value = lead.notes || "";
  if (els.crmConsent) els.crmConsent.value = lead.consent || "Needs review";
  if (els.crmFormMode) els.crmFormMode.textContent = `Editing ${lead.name}`;
  if (els.crmFormOutput) els.crmFormOutput.textContent = "Loaded selected lead. Make edits and hit Save selected.";
}

async function addCrmLead(event) {
  event?.preventDefault();
  const payload = selectedLeadFormPayload();
  if (!payload.name) {
    if (els.crmFormOutput) els.crmFormOutput.textContent = "Name is required.";
    return;
  }
  try {
    const response = await apiRequest("/api/leads", { method: "POST", body: JSON.stringify(payload) });
    if (els.crmFormOutput) els.crmFormOutput.textContent = `Added ${response.lead.name} to your CRM.`;
    clearCrmLeadForm();
    render();
  } catch (error) {
    const lead = { id: `local-${Date.now()}`, ...payload, score: 60, lastTouch: new Date().toISOString().slice(0, 10), conversionBucket: "Manual CRM entry" };
    state.leads = [lead, ...state.leads];
    state.selectedId = lead.id;
    state.apiOnline = false;
    save();
    if (els.crmFormOutput) els.crmFormOutput.textContent = `Saved locally: ${lead.name}. API error: ${error.message}`;
    clearCrmLeadForm();
    render();
  }
}

async function saveSelectedCrmLead() {
  const id = els.crmLeadId?.value || state.selectedId;
  if (!id) {
    if (els.crmFormOutput) els.crmFormOutput.textContent = "Select and load a lead before saving.";
    return;
  }
  const payload = selectedLeadFormPayload();
  try {
    const response = await apiRequest(`/api/leads/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
    if (els.crmFormOutput) els.crmFormOutput.textContent = `Saved ${response.lead.name}.`;
    render();
  } catch (error) {
    state.leads = state.leads.map((lead) => lead.id === id ? { ...lead, ...payload, lastTouch: new Date().toISOString().slice(0, 10) } : lead);
    state.selectedId = id;
    state.apiOnline = false;
    save();
    if (els.crmFormOutput) els.crmFormOutput.textContent = `Saved locally. API error: ${error.message}`;
    render();
  }
}

async function loadAuthStatus() {
  try {
    const payload = await apiRequest("/api/me");
    if (els.authStatus) els.authStatus.textContent = payload.authRequired ? `Logged in as ${payload.user?.role || "user"}` : "Development mode: API unlocked";
  } catch {
    if (els.authStatus) els.authStatus.textContent = "Login required";
  }
}

async function login() {
  try {
    const payload = await apiRequest("/api/auth/login", { method: "POST", body: JSON.stringify({ password: els.loginPassword?.value || "", role: els.loginRole?.value || "owner" }) });
    if (els.authStatus) els.authStatus.textContent = payload.authRequired ? `Logged in as ${payload.user.role}` : "Development mode: API unlocked";
    await loadFromAPI();
    render();
  } catch (error) {
    if (els.authStatus) els.authStatus.textContent = `Login failed: ${error.message}`;
  }
}

async function logout() {
  await fetch("/api/auth/logout", { method: "POST" });
  if (els.authStatus) els.authStatus.textContent = "Logged out";
}

async function loadFromAPI() {
  try {
    await apiRequest("/api/leads");
    const resourceResponse = await fetch("/api/resources/life-insurance");
    if (resourceResponse.ok) state.resources = await resourceResponse.json();
    const campaignLibraryResponse = await fetch("/api/campaign-library");
    if (campaignLibraryResponse.ok) state.campaignLibrary = await campaignLibraryResponse.json();
    const scriptLibraryResponse = await fetch("/api/scripts/product-library");
    if (scriptLibraryResponse.ok) state.scriptLibrary = await scriptLibraryResponse.json();
    const workflowResponse = await fetch("/api/workflows");
    if (workflowResponse.ok) state.workflow = await workflowResponse.json();
    const messagingResponse = await fetch("/api/messaging/desk");
    if (messagingResponse.ok) state.messaging = await messagingResponse.json();
    const enterpriseResponse = await fetch("/api/enterprise/summary");
    if (enterpriseResponse.ok) {
      state.enterprise = await enterpriseResponse.json();
      state.agency = state.enterprise.agency;
      state.agents = state.enterprise.agents || [];
      state.campaigns = state.enterprise.campaigns || [];
    }
    const ownerResponse = await fetch("/api/owner/control-tower");
    if (ownerResponse.ok) state.owner = await ownerResponse.json();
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


function renderOwnerTower() {
  const owner = state.owner || {};
  const summary = owner.ownerSummary || { rescuePremiumAtRisk: 0, rescueLeads: 0, sourcesUnderReview: 0, activeAgents: state.agents.length };
  if (els.ownerSummary) {
    els.ownerSummary.innerHTML = `
      <div><span>Rescue premium at risk</span><strong>${formatCurrency(summary.rescuePremiumAtRisk)}</strong><em>Untouched high-intent leads</em></div>
      <div><span>Rescue leads</span><strong>${summary.rescueLeads || 0}</strong><em>Escalate or reassign</em></div>
      <div><span>Sources under review</span><strong>${summary.sourcesUnderReview || 0}</strong><em>ROI or consent risk</em></div>
      <div><span>Active agents</span><strong>${summary.activeAgents || 0}</strong><em>Manager-controlled rollout</em></div>
    `;
  }
  if (els.sourceRoiRows) {
    els.sourceRoiRows.innerHTML = (owner.sourceRoi || []).map((source) => `
      <tr>
        <td><strong>${escapeHTML(source.source)}</strong><br><small>${escapeHTML(source.recommendation)}</small></td>
        <td>${formatCurrency(source.spend)}</td>
        <td>${source.leads}</td>
        <td>${source.appointments}</td>
        <td><strong>${formatCurrency(source.projectedPlacedPremium)}</strong></td>
        <td><span class="badge ${Number(source.roi || 0) >= 2 ? "good" : Number(source.roi || 0) < 1 ? "bad" : "warm"}">${Number(source.roi || 0).toFixed(2)}x</span></td>
        <td>${escapeHTML(source.recommendation)}</td>
      </tr>
    `).join("") || `<tr><td colspan="7">No source ROI loaded.</td></tr>`;
  }
  if (els.rescueQueue) {
    els.rescueQueue.innerHTML = (owner.rescueQueue || []).slice(0, 8).map((item) => `
      <article class="rescue-card">
        <div><strong>${escapeHTML(item.leadName)}</strong><span>${escapeHTML(item.product)} · ${escapeHTML(item.source)}</span></div>
        <p>${escapeHTML(item.rescueReason)}</p>
        <ul>
          <li>Score ${item.score} · ${item.daysUntouched} days untouched</li>
          <li>Assigned to ${escapeHTML(item.assignedAgent)} · ${formatCurrency(item.estimatedPremium)} estimated premium</li>
        </ul>
        <button class="btn rescue-reassign" data-lead-id="${escapeHTML(item.leadId)}" type="button">Reassign rescue lead</button>
      </article>
    `).join("") || `<p>No rescue leads currently flagged.</p>`;
  }
  if (els.ownerReportOutput && owner.dailyReport) {
    els.ownerReportOutput.innerHTML = ownerReportHTML(owner.dailyReport, owner.alerts || []);
  }
}

function ownerReportHTML(report, alerts = []) {
  return `
    <h3>${escapeHTML(report.headline || "Owner report")}</h3>
    <div class="report-grid">
      <div class="report-card"><span>Cadence</span><strong>${escapeHTML(report.cadence || "daily")}</strong></div>
      <div class="report-card"><span>Alerts</span><strong>${alerts.length}</strong></div>
      <div class="report-card"><span>Wins</span><strong>${(report.wins || []).length}</strong></div>
      <div class="report-card"><span>Actions</span><strong>${(report.nextActions || []).length}</strong></div>
    </div>
    ${alerts.length ? `<h3>Untouched hot-lead alerts</h3><ul>${alerts.map((alert) => `<li><strong>${escapeHTML(alert.severity)}:</strong> ${escapeHTML(alert.message)}</li>`).join("")}</ul>` : ""}
    <h3>Wins</h3><ul>${(report.wins || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>Risks</h3><ul>${(report.risks || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>Owner next actions</h3><ul>${(report.nextActions || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
  `;
}

async function loadOwnerTower() {
  try {
    const payload = await apiRequest("/api/owner/control-tower");
    state.owner = payload;
    renderOwnerTower();
  } catch (error) {
    els.ownerReportOutput.textContent = `Owner control tower failed: ${error.message}`;
  }
}

async function loadOwnerReport(cadence) {
  try {
    const payload = await apiRequest(`/api/owner/report?cadence=${cadence}`);
    els.ownerReportOutput.innerHTML = ownerReportHTML(payload, state.owner?.alerts || []);
  } catch (error) {
    els.ownerReportOutput.textContent = `Owner report failed: ${error.message}`;
  }
}

async function reassignRescueLead(leadId) {
  const sortedAgents = [...(state.agents || [])].sort((a, b) => Number(a.hotLeads || 0) - Number(b.hotLeads || 0));
  const target = sortedAgents[0];
  if (!target) return;
  try {
    const payload = await apiRequest(`/api/owner/rescue/${leadId}/reassign`, { method: "POST", body: JSON.stringify({ agentId: target.id }) });
    state.owner = payload.owner;
    render();
    addCopilotMessage("assistant", `<p>Owner rescue workflow reassigned the lead to ${escapeHTML(target.name)} and logged the action.</p>`);
  } catch (error) {
    els.ownerReportOutput.textContent = `Reassignment failed: ${error.message}`;
  }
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

async function loadComplianceCommand() {
  try {
    const response = await fetch("/api/compliance/command-center");
    const command = await response.json();
    els.analysisOutput.innerHTML = `<strong>Compliance + Legal Command · readiness ${command.readinessScore}/100</strong><p>${escapeHTML(command.liveMessagingStatus)}</p>${reportCards(command.controls.map((control) => [control.name, control.status]))}<h3>Compliance/legal team</h3><ul>${command.team.map((member) => `<li><strong>${escapeHTML(member.name)}:</strong> ${escapeHTML(member.responsibility)}</li>`).join("")}</ul><h3>Next legal actions</h3><ul>${command.nextLegalActions.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`;
  } catch (error) {
    els.analysisOutput.textContent = `Compliance command failed: ${error.message}`;
  }
}

async function loadRoiActionPlan() {
  try {
    const response = await fetch("/api/roi/action-plan");
    const plan = await response.json();
    els.analysisOutput.innerHTML = `<strong>${escapeHTML(plan.headline)} · ${formatCurrency(plan.estimatedCommissionOpportunity)} estimated commission opportunity</strong><h3>Owner priorities</h3><ul>${plan.ownerPriorities.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul><h3>Top agent actions</h3>${plan.agentInstructions.map((item) => `<div class="resource-item"><span>${escapeHTML(item.leadName)} · score ${item.score}</span><p>${escapeHTML(item.action)}</p></div>`).join("")}<h3>Owner controls</h3><ul>${plan.ownerControls.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul><p>${escapeHTML(plan.complianceNotes.join(" "))}</p>`;
  } catch (error) {
    els.analysisOutput.textContent = `ROI action plan failed: ${error.message}`;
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


function renderMoneyMap(map) {
  return `
    <h3>${escapeHTML(map.headline || "Daily money map")}</h3>
    <div class="report-grid">
      <div class="report-card"><span>Today score</span><strong>${map.todayScore || 0}</strong></div>
      <div class="report-card"><span>Target appointments</span><strong>${map.productionMath?.targetAppointments || 0}</strong></div>
      <div class="report-card"><span>Suggested calls</span><strong>${map.productionMath?.suggestedCalls || 0}</strong></div>
      <div class="report-card"><span>Est. commission at target</span><strong>${formatCurrency(map.productionMath?.estimatedCommissionAtTarget || 0)}</strong></div>
    </div>
    <h3>Top money priorities</h3>
    <ul>${(map.moneyPriorities || []).map((item) => `<li><strong>${escapeHTML(item.priority)}</strong> · ${escapeHTML(item.name)} — ${escapeHTML(item.action || item.reason || "")}</li>`).join("")}</ul>
    <h3>Call blocks</h3>
    <ul>${(map.callBlocks || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>Manager coaching</h3>
    <ul>${(map.managerCoaching || []).slice(0, 4).map((item) => `<li><strong>${escapeHTML(item.name)}</strong> · ${escapeHTML(item.focus)} — ${escapeHTML(item.action)}</li>`).join("")}</ul>
    <p>${escapeHTML(map.disclaimer || "")}</p>`;
}

function renderUnderwritingNavigator(data) {
  return `
    <h3>Field Underwriting Navigator</h3>
    <p><strong>${escapeHTML(data.fitSummary || "Review intake before application.")}</strong></p>
    <h3>Concerns to clear</h3><ul>${(data.concerns || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>Questions to ask</h3><ul>${(data.questionsToAsk || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>Documents to collect</h3><ul>${(data.documentsToCollect || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <p><strong>Safe positioning:</strong> ${escapeHTML(data.safePositioning || "")}</p>`;
}

function renderProtectionBlueprint(data) {
  return `
    <h3>Client Protection Blueprint</h3>
    <div class="report-grid"><div class="report-card"><span>Estimated planning gap</span><strong>${formatCurrency(data.estimatedProtectionGap || 0)}</strong></div></div>
    <p>${escapeHTML(data.clientSummary || "")}</p>
    <h3>Blueprint categories</h3><ul>${(data.blueprint || []).map((item) => `<li><strong>${escapeHTML(item.category)}</strong> · ${formatCurrency(item.amount)} — ${escapeHTML(item.reason)}</li>`).join("")}</ul>
    <h3>Call flow</h3><ul>${(data.callFlow || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <p>${escapeHTML(data.disclaimer || "")}</p>`;
}

function renderPlacementCommand(data) {
  return `
    <h3>Placement & Persistency Command</h3>
    <div class="report-grid">
      <div class="report-card"><span>Active apps</span><strong>${data.summary?.activeApplications || 0}</strong></div>
      <div class="report-card"><span>At risk</span><strong>${data.summary?.atRiskPlacements || 0}</strong></div>
      <div class="report-card"><span>Projected AP</span><strong>${formatCurrency(data.summary?.projectedAnnualPremium || 0)}</strong></div>
      <div class="report-card"><span>Commission at risk</span><strong>${formatCurrency(data.summary?.commissionAtRisk || 0)}</strong></div>
    </div>
    <h3>Alerts</h3><ul>${(data.alerts || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("") || "<li>No placement alerts yet.</li>"}</ul>
    <h3>Pending cases</h3><ul>${(data.pending || []).map((item) => `<li><strong>${escapeHTML(item.name)}</strong> · ${escapeHTML(item.status)} · ${formatCurrency(item.annualPremium)} AP — ${escapeHTML(item.nextAction)}</li>`).join("")}</ul>
    <h3>Persistency plays</h3><ul>${(data.persistencyPlays || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`;
}

function renderSalesCoach(data) {
  return `
    <h3>Live Sales Call Coach</h3>
    <p><strong>Detected objection:</strong> ${escapeHTML(data.detectedObjection || "General")}</p>
    <p><strong>Call objective:</strong> ${escapeHTML(data.callObjective || "")}</p>
    <p><strong>Safe opener:</strong> ${escapeHTML(data.opener || "")}</p>
    <h3>Response ideas</h3><ul>${(data.responseIdeas || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>Questions</h3><ul>${(data.questions || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>After-call actions</h3><ul>${(data.afterCallActions || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>Compliance notes</h3><ul>${(data.complianceNotes || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`;
}

function renderSuccessLock(data) {
  return `
    <h3>${escapeHTML(data.headline)}</h3>
    <p>${escapeHTML(data.promise)}</p>
    <div class="report-grid">
      <div class="report-card"><span>Calls/day</span><strong>${data.scoreboard?.calls || 0}</strong></div>
      <div class="report-card"><span>Conversations</span><strong>${data.scoreboard?.conversations || 0}</strong></div>
      <div class="report-card"><span>Appointments</span><strong>${data.scoreboard?.appointments || 0}</strong></div>
      <div class="report-card"><span>Applications</span><strong>${data.scoreboard?.applications || 0}</strong></div>
    </div>
    <h3>Today’s non-negotiables</h3><ul>${(data.today || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>14-day ramp</h3>${(data.fourteenDayRamp || []).map((item) => `<div class="resource-item"><span>${escapeHTML(item.day)}</span><p>${escapeHTML(item.focus)}</p></div>`).join("")}
    <h3>Safe scripts</h3><ul>${(data.scripts || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>
    <h3>Guardrails</h3><ul>${(data.guardrails || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`;
}

async function loadSuccessLock() {
  els.productionOutput.textContent = "Building new-agent success lock...";
  try {
    const data = await apiRequest("/api/agent/success-lock");
    els.productionOutput.innerHTML = renderSuccessLock(data);
  } catch (error) {
    els.productionOutput.textContent = `Success lock failed: ${error.message}`;
  }
}

async function loadDailyMoneyMap() {
  els.productionOutput.textContent = "Building today’s money map...";
  try {
    const data = await apiRequest("/api/production/money-map");
    els.productionOutput.innerHTML = renderMoneyMap(data);
  } catch (error) {
    els.productionOutput.textContent = `Money map failed: ${error.message}`;
  }
}

async function runUnderwritingNavigator() {
  els.productionOutput.textContent = "Reviewing field-underwriting signals...";
  try {
    const data = await apiRequest("/api/underwriting/navigator", { method: "POST", body: JSON.stringify({ leadId: selectedLead()?.id, intake: { notes: els.underwritingNotes.value } }) });
    els.productionOutput.innerHTML = renderUnderwritingNavigator(data);
  } catch (error) {
    els.productionOutput.textContent = `Underwriting navigator failed: ${error.message}`;
  }
}

async function buildProtectionBlueprint() {
  els.productionOutput.textContent = "Building client protection blueprint...";
  try {
    const data = await apiRequest("/api/protection/blueprint", {
      method: "POST",
      body: JSON.stringify({
        leadId: selectedLead()?.id,
        household: {
          mortgageBalance: numberValue("mortgageBalance"),
          annualIncome: numberValue("incomeReplacement"),
          incomeYears: 5,
          finalExpense: numberValue("finalExpense"),
          debt: 15000,
          existingCoverage: numberValue("existingCoverage")
        }
      })
    });
    els.productionOutput.innerHTML = renderProtectionBlueprint(data);
  } catch (error) {
    els.productionOutput.textContent = `Protection blueprint failed: ${error.message}`;
  }
}

async function loadPlacementCommand() {
  els.productionOutput.textContent = "Loading placement and persistency command center...";
  try {
    const data = await apiRequest("/api/placement/command-center");
    els.productionOutput.innerHTML = renderPlacementCommand(data);
  } catch (error) {
    els.productionOutput.textContent = `Placement command failed: ${error.message}`;
  }
}

async function runSalesCallCoach() {
  els.productionOutput.textContent = "Coaching the selected call...";
  try {
    const data = await apiRequest("/api/sales/coach", { method: "POST", body: JSON.stringify({ leadId: selectedLead()?.id, notes: els.salesCoachNotes.value }) });
    els.productionOutput.innerHTML = renderSalesCoach(data);
  } catch (error) {
    els.productionOutput.textContent = `Sales coach failed: ${error.message}`;
  }
}

function renderMetrics() {  els.metricTotal.textContent = state.leads.length;
  els.metricHot.textContent = state.leads.filter((lead) => lead.score >= 80 && lead.status !== "Appointment set").length;
  els.metricAppointments.textContent = state.leads.filter((lead) => lead.status === "Appointment set").length;
  els.metricApproval.textContent = state.leads.filter((lead) => lead.status === "Needs approval" || lead.status === "Hot").length;
}



function pipelineStageFor(lead) {
  const status = String(lead.status || "");
  if (/placed|policy placed/i.test(status)) return "Placed";
  if (/issued|application|submitted/i.test(status)) return "Application";
  if (/appointment/i.test(status)) return "Appointment";
  if (/no-show/i.test(status)) return "No-show rescue";
  if (/approved|ready/i.test(status)) return "Approved follow-up";
  if (Number(lead.score || 0) >= 80 || /hot/i.test(status)) return "Hot lead";
  return "New / nurture";
}

function pipelinePremiumFor(lead) {
  if (lead.annualPremium) return Number(lead.annualPremium || 0);
  if (/mortgage/i.test(`${lead.product} ${lead.source}`)) return 1800;
  if (/final expense/i.test(`${lead.product} ${lead.source}`)) return 900;
  if (/term/i.test(`${lead.product}`)) return 1200;
  return 1000;
}

function renderPipelineTracker() {
  if (!els.pipelineSummary || !els.pipelineColumns || !els.pipelineFollowups) return;
  const stages = ["Hot lead", "No-show rescue", "Approved follow-up", "Appointment", "Application", "Placed", "New / nurture"];
  const grouped = Object.fromEntries(stages.map((stage) => [stage, []]));
  state.leads.forEach((lead) => {
    const stage = pipelineStageFor(lead);
    grouped[stage] = grouped[stage] || [];
    grouped[stage].push(lead);
  });
  const premiumOpen = state.leads
    .filter((lead) => !/placed/i.test(lead.status || ""))
    .reduce((sum, lead) => sum + pipelinePremiumFor(lead), 0);
  const dueToday = state.leads.filter((lead) => Number(lead.score || 0) >= 75 && !/Appointment set|Policy placed/i.test(lead.status || "")).length;
  const booked = grouped.Appointment?.length || 0;
  const placed = grouped.Placed?.length || 0;
  els.pipelineMode.textContent = state.metrics?.storage?.provider === "postgres" ? "Postgres CRM" : "CRM pipeline";
  els.pipelineSummary.innerHTML = [
    ["Open premium opportunity", formatCurrency(premiumOpen), "Estimated annual premium in open pipeline"],
    ["Due today", String(dueToday), "Hot leads/no-shows needing a touch"],
    ["Booked", String(booked), "Appointments to confirm and prep"],
    ["Placed", String(placed), "Won policies tracked in pipeline"]
  ].map(([label, value, help]) => `<div><span>${escapeHTML(label)}</span><strong>${escapeHTML(value)}</strong><em>${escapeHTML(help)}</em></div>`).join("");
  els.pipelineColumns.innerHTML = stages.map((stage) => {
    const leads = grouped[stage] || [];
    const value = leads.reduce((sum, lead) => sum + pipelinePremiumFor(lead), 0);
    return `<article class="pipeline-stage"><span>${escapeHTML(stage)}</span><strong>${leads.length}</strong><em>${formatCurrency(value)} est.</em></article>`;
  }).join("");
  const followups = state.leads
    .filter((lead) => !/Appointment set|Policy placed/i.test(lead.status || ""))
    .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
    .slice(0, 6);
  els.pipelineFollowups.innerHTML = followups.map((lead) => `<button class="pipeline-followup" type="button" data-id="${escapeHTML(lead.id)}"><strong>${escapeHTML(lead.name)}</strong><span>${escapeHTML(pipelineStageFor(lead))} · score ${Number(lead.score || 0)}</span><small>${escapeHTML(lead.nextAction || "Follow up")}</small></button>`).join("") || "<p>No urgent follow-ups. Import leads or log new dispositions.</p>";
}


function scheduleTypeFor(lead) {
  const text = `${lead.status || ""} ${lead.nextAction || ""} ${lead.notes || ""}`;
  if (/appointment|confirm/i.test(text)) return "Appointment confirmation";
  if (/no-show|missed/i.test(text)) return "No-show recovery";
  if (/callback|call back/i.test(text)) return "Callback";
  if (/policy|delivery|payment/i.test(text)) return "Policy follow-up";
  return "Lead follow-up";
}

function schedulePriorityFor(lead) {
  if (/Appointment set/i.test(lead.status || "")) return 1;
  if (/No-show/i.test(lead.status || "")) return 2;
  if (Number(lead.score || 0) >= 80) return 3;
  return 4;
}

function renderScheduleBoard() {
  if (!els.scheduleSummary || !els.scheduleList) return;
  const scheduleItems = state.leads
    .filter((lead) => !/Policy placed|Do not contact/i.test(lead.status || ""))
    .sort((a, b) => schedulePriorityFor(a) - schedulePriorityFor(b) || Number(b.score || 0) - Number(a.score || 0))
    .slice(0, 8)
    .map((lead, index) => ({ lead, type: scheduleTypeFor(lead), block: index < 3 ? "Morning call block" : index < 6 ? "Afternoon follow-up" : "End-of-day closeout" }));
  const appointments = scheduleItems.filter((item) => /appointment/i.test(item.type)).length;
  const callbacks = scheduleItems.filter((item) => /callback|follow-up/i.test(item.type)).length;
  const rescues = scheduleItems.filter((item) => /no-show/i.test(item.type)).length;
  els.scheduleMode.textContent = `${scheduleItems.length} due`;
  els.scheduleSummary.innerHTML = [
    ["Appointments", appointments, "Confirm and prep"],
    ["Callbacks/follow-ups", callbacks, "Touch today"],
    ["No-show rescues", rescues, "Recover fast"],
    ["Closeout", scheduleItems.length, "Log outcomes"]
  ].map(([label, value, help]) => `<div><span>${escapeHTML(label)}</span><strong>${value}</strong><em>${escapeHTML(help)}</em></div>`).join("");
  els.scheduleList.innerHTML = scheduleItems.map(({ lead, type, block }) => `<button class="schedule-item" type="button" data-id="${escapeHTML(lead.id)}"><strong>${escapeHTML(block)}</strong><span>${escapeHTML(type)} · ${escapeHTML(lead.name)} · score ${Number(lead.score || 0)}</span><small>${escapeHTML(lead.nextAction || "Follow up and log outcome")}</small></button>`).join("") || "<p>No scheduled pipeline actions yet. Import leads or create appointments.</p>";
}

function renderCampaignAutopilot() {
  const lead = selectedLead();
  const playbooks = state.campaignLibrary.playbooks?.length ? state.campaignLibrary.playbooks : [
    { id: "speed-to-lead", name: "New Lead Speed-to-Lead", sequence: [] },
    { id: "no-show-recovery", name: "No-Show Recovery", sequence: [] },
    { id: "think-about-it", name: "Think-About-It Follow-up", sequence: [] },
    { id: "policy-delivery", name: "Policy Delivery + Referral", sequence: [] }
  ];
  const recommended = recommendedPlaybookId(lead);
  if (els.campaignPlaybook) {
    els.campaignPlaybook.innerHTML = playbooks.map((playbook) => `<option value="${escapeHTML(playbook.id)}">${escapeHTML(playbook.name)}</option>`).join("");
    els.campaignPlaybook.value = playbooks.some((playbook) => playbook.id === recommended) ? recommended : playbooks[0]?.id;
  }
  const dispositions = state.campaignLibrary.dispositions?.length ? state.campaignLibrary.dispositions : ["No answer", "Callback", "Booked", "No-show", "Think about it", "Not now", "Application submitted", "Policy issued", "Policy placed", "Payment issue"];
  if (els.dispositionButtons) {
    els.dispositionButtons.innerHTML = dispositions.map((disposition) => `<button class="btn disposition-btn" data-disposition="${escapeHTML(disposition)}" type="button">${escapeHTML(disposition)}</button>`).join("");
  }
  if (els.autopilotOutput) {
    const history = (lead?.dispositionHistory || []).slice(-2).map((item) => `<li>${escapeHTML(item.disposition)} → ${escapeHTML(item.status)} (${escapeHTML(item.timestamp)})</li>`).join("");
    els.autopilotOutput.innerHTML = history ? `<strong>Recent dispositions</strong><ul>${history}</ul>` : "Select a disposition to trigger the right follow-up workflow.";
  }
}

function recommendedPlaybookId(lead) {
  if (!lead) return "speed-to-lead";
  const text = `${lead.status} ${lead.product} ${lead.notes}`;
  if (/no-show/i.test(text)) return "no-show-recovery";
  if (/think|spouse|partner/i.test(text)) return "think-about-it";
  if (/issued|placed|application/i.test(text)) return "policy-delivery";
  return "speed-to-lead";
}

function campaignPreviewHTML(payload) {
  const playbook = payload.playbook || {};
  return `
    <strong>${escapeHTML(playbook.name || "Campaign sequence")}</strong>
    <p>${escapeHTML(playbook.goal || "Approved sequence preview.")}</p>
    <h3>Sequence</h3>
    <ul>${(playbook.sequence || []).map((step) => `<li>Day ${step.day} · ${escapeHTML(step.channel)} — ${escapeHTML(step.action)}</li>`).join("")}</ul>
    <h3>Controls</h3>
    <ul>${(payload.complianceChecks || []).map((check) => `<li>${escapeHTML(check)}</li>`).join("")}</ul>
    <p><strong>Next best action:</strong> ${escapeHTML(payload.nextBestAction || "Log disposition and follow approved sequence.")}</p>
  `;
}

async function previewSelectedCampaign() {
  const lead = selectedLead();
  if (!lead) return;
  try {
    const payload = await apiRequest(`/api/leads/${lead.id}/campaign-preview`, { method: "POST", body: JSON.stringify({ playbookId: els.campaignPlaybook.value }) });
    els.autopilotOutput.innerHTML = campaignPreviewHTML(payload);
  } catch (error) {
    els.autopilotOutput.textContent = `Campaign preview failed: ${error.message}`;
  }
}

async function logDisposition(disposition) {
  const lead = selectedLead();
  if (!lead) return;
  try {
    const payload = await apiRequest(`/api/leads/${lead.id}/disposition`, { method: "POST", body: JSON.stringify({ disposition }) });
    state.owner = payload.owner || state.owner;
    els.autopilotOutput.innerHTML = `<strong>Disposition logged: ${escapeHTML(disposition)}</strong><p>Sequence created: ${escapeHTML(payload.sequence?.playbookName || "Workflow sequence")} · ${escapeHTML(payload.sequence?.approvalStatus || "Needs approval")}</p><p>Task created: ${escapeHTML(payload.task?.title || "Next action task")}</p>${campaignPreviewHTML(payload.campaignPreview || {})}`;
    render();
  } catch (error) {
    els.autopilotOutput.textContent = `Disposition failed: ${error.message}`;
  }
}


function workflowQueueHTML(workflow) {
  const sequences = workflow.activeSequences || [];
  const tasks = workflow.tasks || [];
  return `
    <strong>Sequence activation state</strong>
    <div class="report-grid">
      <div class="report-card"><span>Needs approval</span><strong>${workflow.metrics?.sequencesNeedingApproval || 0}</strong></div>
      <div class="report-card"><span>Due tasks</span><strong>${workflow.metrics?.dueTasks || 0}</strong></div>
      <div class="report-card"><span>Pending tasks</span><strong>${workflow.metrics?.pendingApprovalTasks || 0}</strong></div>
      <div class="report-card"><span>Completed</span><strong>${workflow.metrics?.completedTasks || 0}</strong></div>
    </div>
    <h3>Active sequences</h3>
    <ul>${sequences.slice(-5).map((sequence) => `<li><strong>${escapeHTML(sequence.playbookName)}</strong> · ${escapeHTML(sequence.leadName)} · ${escapeHTML(sequence.status)} · next ${escapeHTML(sequence.channel || "—")} ${escapeHTML(sequence.nextDueDate || "")}</li>`).join("") || "<li>No active sequences yet. Log a disposition first.</li>"}</ul>
    <h3>Task queue</h3>
    <ul>${tasks.filter((task) => task.status !== "Completed").slice(0, 8).map((task) => `<li><strong>${escapeHTML(task.channel)}</strong> · ${escapeHTML(task.leadName)} · ${escapeHTML(task.status)} · due ${escapeHTML(task.dueDate)}<br><small>${escapeHTML(task.title)}</small></li>`).join("") || "<li>No open tasks yet.</li>"}</ul>
  `;
}

async function loadWorkflowQueue() {
  try {
    const payload = await apiRequest("/api/workflows");
    state.workflow = payload;
    els.autopilotOutput.innerHTML = workflowQueueHTML(payload);
  } catch (error) {
    els.autopilotOutput.textContent = `Workflow queue failed: ${error.message}`;
  }
}

function renderProductScripts() {
  if (!els.productScriptSelect) return;
  const products = state.scriptLibrary.products?.length ? state.scriptLibrary.products : [
    { id: "mortgage-protection", name: "Mortgage Protection" },
    { id: "final-expense", name: "Final Expense" },
    { id: "term-life", name: "Term Life" },
    { id: "whole-life", name: "Whole Life" }
  ];
  els.productScriptSelect.innerHTML = products.map((product) => `<option value="${escapeHTML(product.id)}">${escapeHTML(product.name)}</option>`).join("");
}

function currentProductId() {
  return els.productScriptSelect?.value || "mortgage-protection";
}

function objectionButtonsHTML() {
  const objections = state.scriptLibrary.objections?.length ? state.scriptLibrary.objections : ["Not interested", "Too expensive", "I already have coverage", "I need to talk to spouse", "Call me later"];
  return `<div class="objection-row">${objections.map((item) => `<button class="objection-chip" data-objection="${escapeHTML(item)}" type="button">${escapeHTML(item)}</button>`).join("")}</div>`;
}

function dialerQueueHTML(payload) {
  const rows = (payload.queue || []).slice(0, 8).map((item) => `<div class="resource-item"><span>${escapeHTML(item.leadName)} · score ${item.score} · ${escapeHTML(item.status)}</span><p>${escapeHTML(item.objective)}</p><p>${escapeHTML(item.nextBestAction)}</p></div>`).join("");
  return `<strong>AI Dialer Queue · ${payload.metrics?.callableLeads || 0} callable leads</strong><p>Voice: ${escapeHTML(payload.voice?.mode || "not-configured")} · ${escapeHTML(payload.voice?.safetyNote || "Live voice remains gated.")}</p>${rows}<h3>Dialer coaching</h3><ul>${(payload.coaching || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul>`;
}

async function loadDialerQueue() {
  try {
    const payload = await apiRequest("/api/dialer/queue");
    const html = dialerQueueHTML(payload);
    els.autopilotOutput.innerHTML = html;
    if (els.dialerPanelOutput) els.dialerPanelOutput.innerHTML = html;
  } catch (error) {
    els.autopilotOutput.textContent = `Dialer queue failed: ${error.message}`;
  }
}

async function showObjectionButtons() {
  els.dialerPanelOutput.innerHTML = `<div class="dialer-live-card"><span>Objection assist</span><h3>Tap the objection you hear</h3><p>Use these during the call. The response changes based on the product selected above.</p>${objectionButtonsHTML()}</div>`;
}

async function handleObjection(objection) {
  const lead = selectedLead();
  try {
    const payload = await apiRequest("/api/scripts/objection-response", { method: "POST", body: JSON.stringify({ leadId: lead?.id, productId: currentProductId(), objection }) });
    els.dialerPanelOutput.innerHTML = `<div class="dialer-live-card"><span>${escapeHTML(payload.product.name)} objection</span><h3>${escapeHTML(payload.objection)}</h3><p><strong>Say this:</strong> ${escapeHTML(payload.response)}</p><p><strong>Pivot:</strong> ${escapeHTML(payload.pivotQuestion)}</p><p><strong>Next:</strong> ${escapeHTML(payload.nextAction)}</p><p class="dialer-safe">${escapeHTML((payload.compliance || []).join(" "))}</p>${objectionButtonsHTML()}</div>`;
  } catch (error) {
    els.dialerPanelOutput.textContent = `Objection assist failed: ${error.message}`;
  }
}

async function powerDialNext() {
  try {
    const payload = await apiRequest("/api/dialer/next-best");
    if (payload.next?.leadId) {
      state.selectedId = payload.next.leadId;
      save();
    }
    const brief = payload.brief || {};
    const product = brief.productScript?.product || {};
    els.dialerPanelOutput.innerHTML = `<div class="dialer-live-card"><span>Next best call · ${escapeHTML(product.name || "Product script")}</span><h3>${escapeHTML(brief.leadName || "No callable lead")}</h3><p>${escapeHTML(payload.command || "No command available.")}</p><p><strong>Product explained:</strong> ${escapeHTML(brief.productScript?.bridge || "Select a product script for product-specific positioning.")}</p><p><strong>Opener:</strong> ${escapeHTML(brief.opener || "")}</p><ul>${(brief.discoveryQuestions || []).map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul><p class="dialer-safe">${escapeHTML(brief.complianceReminder || "")}</p>${objectionButtonsHTML()}</div>`;
    render();
  } catch (error) {
    els.dialerPanelOutput.textContent = `Power dialer failed: ${error.message}`;
  }
}

async function loadOldLeadSprint() {
  try {
    const sprint = await apiRequest("/api/dialer/revival-sprint?leadSpend=600&ageMonths=10");
    els.dialerPanelOutput.innerHTML = `<div class="dialer-live-card"><span>${escapeHTML(sprint.mode)}</span><h3>${formatCurrency(sprint.forecast.projectedCommission)} projected recovery</h3><p>${sprint.leadsToWork} callable old leads · ${formatCurrency(sprint.leadSpend)} sunk lead spend · break-even target ${sprint.forecast.breakEvenPolicies} placed policy/policies.</p><div class="report-grid"><div class="report-card"><span>Connects</span><strong>${sprint.forecast.connects}</strong></div><div class="report-card"><span>Appointments</span><strong>${sprint.forecast.appointments}</strong></div><div class="report-card"><span>Shows</span><strong>${sprint.forecast.shows}</strong></div><div class="report-card"><span>Placed</span><strong>${sprint.forecast.placedPolicies}</strong></div></div><h3>7-day sprint</h3><ul>${sprint.sprint.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul><p class="dialer-safe">${escapeHTML(sprint.compliance.join(" "))}</p></div>`;
  } catch (error) {
    els.dialerPanelOutput.textContent = `Old-lead sprint failed: ${error.message}`;
  }
}

async function logSelectedCallOutcome(outcome) {
  const lead = selectedLead();
  if (!lead) return;
  try {
    const payload = await apiRequest(`/api/leads/${lead.id}/call-outcome`, { method: "POST", body: JSON.stringify({ outcome, notes: `Logged from power dialer: ${outcome}`, actor: "crm-user" }) });
    applyServerState(payload);
    els.dialerPanelOutput.innerHTML = `<strong>Outcome logged:</strong> ${escapeHTML(payload.call.outcome)} for ${escapeHTML(payload.lead.name)}<p>Next task: ${escapeHTML(payload.task.title)}</p>`;
    render();
  } catch (error) {
    els.dialerPanelOutput.textContent = `Call outcome failed: ${error.message}`;
  }
}

async function loadCallBrief() {
  const lead = selectedLead();
  if (!lead) return;
  try {
    const brief = await apiRequest(`/api/leads/${lead.id}/call-brief`);
    els.autopilotOutput.innerHTML = `<strong>Call brief for ${escapeHTML(brief.leadName)}</strong><p><strong>Objective:</strong> ${escapeHTML(brief.objective)}</p><p><strong>Opener:</strong> ${escapeHTML(brief.opener)}</p><h3>Questions</h3><ul>${brief.discoveryQuestions.map((item) => `<li>${escapeHTML(item)}</li>`).join("")}</ul><p><strong>Likely objection:</strong> ${escapeHTML(brief.likelyObjection)}</p><p>${escapeHTML(brief.complianceReminder)}</p>`;
  } catch (error) {
    els.autopilotOutput.textContent = `Call brief failed: ${error.message}`;
  }
}

async function dialLiveTwilioCall() {
  const lead = selectedLead();
  if (!lead) return;
  try {
    const payload = await apiRequest(`/api/leads/${lead.id}/dial-live`, { method: "POST", body: JSON.stringify({ approved: true, actor: "crm-user" }) });
    els.autopilotOutput.innerHTML = `<strong>Live Twilio call started:</strong> ${escapeHTML(payload.call.status)} · ${escapeHTML(payload.call.twilioSid || "pending")}`;
  } catch (error) {
    els.autopilotOutput.textContent = `Live dial blocked: ${error.message}`;
  }
}

async function approveActiveSequence() {
  const sequenceId = state.activeSequenceId || state.workflow.activeSequences?.find((sequence) => sequence.status === "Needs approval")?.id;
  if (!sequenceId) {
    els.autopilotOutput.textContent = "No sequence needs approval yet. Log a disposition first.";
    return;
  }
  try {
    let payload;
    for (const role of ["agent", "manager", "compliance"]) {
      payload = await apiRequest(`/api/sequences/${sequenceId}/approve`, { method: "POST", body: JSON.stringify({ role, actor: `demo-${role}` }) });
    }
    state.workflow = payload.workflow;
    els.autopilotOutput.innerHTML = `<strong>Sequence fully approved.</strong>${workflowQueueHTML(payload.workflow)}`;
  } catch (error) {
    els.autopilotOutput.textContent = `Sequence approval failed: ${error.message}`;
  }
}

async function exportIntegrationJob() {
  try {
    const payload = await apiRequest("/api/integrations/google-sheets/export", { method: "POST", body: JSON.stringify({ records: "active sequences and task queue" }) });
    els.autopilotOutput.innerHTML = `<strong>Integration export staged:</strong> ${escapeHTML(payload.exportJob.provider)} · ${escapeHTML(payload.exportJob.status)}<p>${escapeHTML(payload.note || "")}</p>`;
  } catch (error) {
    els.autopilotOutput.textContent = `Integration export failed: ${error.message}`;
  }
}


function messageDeskHTML(payload) {
  const messaging = payload.messaging || state.messaging || {};
  const message = payload.message;
  const appointment = payload.appointment;
  return `
    <strong>Internal AI Texting + Booking Desk</strong>
    ${message ? `<p><strong>${escapeHTML(message.channel)} draft:</strong> ${escapeHTML(message.text)}</p><p>Status: ${escapeHTML(message.status)}${message.blockedReasons?.length ? ` · Blocked: ${escapeHTML(message.blockedReasons.join(" "))}` : ""}</p>` : ""}
    ${appointment ? `<p><strong>Appointment booked:</strong> ${escapeHTML(appointment.label)} · ${escapeHTML(appointment.status)}</p>` : ""}
    <div class="report-grid">
      <div class="report-card"><span>Ready drafts</span><strong>${messaging.metrics?.readyDrafts || 0}</strong></div>
      <div class="report-card"><span>Sent internal</span><strong>${messaging.metrics?.sentInternal || 0}</strong></div>
      <div class="report-card"><span>Inbound</span><strong>${messaging.metrics?.inbound || 0}</strong></div>
      <div class="report-card"><span>Booked</span><strong>${messaging.metrics?.bookedAppointments || 0}</strong></div>
    </div>
    <p>Twilio: ${escapeHTML(messaging.twilio?.mode || "not-configured")} · ${escapeHTML(messaging.twilio?.safetyNote || "Live SMS remains gated.")}</p>
  `;
}

async function draftClientText() {
  const lead = selectedLead();
  if (!lead) return;
  try {
    const payload = await apiRequest(`/api/leads/${lead.id}/message-draft`, { method: "POST", body: JSON.stringify({ intent: lead.status === "No-show" ? "no-show" : "appointment", sequenceId: state.activeSequenceId || "" }) });
    els.autopilotOutput.innerHTML = messageDeskHTML(payload);
  } catch (error) {
    els.autopilotOutput.textContent = `Message draft failed: ${error.message}`;
  }
}

async function sendInternalText() {
  if (!state.activeMessageId) {
    els.autopilotOutput.textContent = "Draft a client text first.";
    return;
  }
  try {
    const payload = await apiRequest(`/api/messages/${state.activeMessageId}/send`, { method: "POST", body: JSON.stringify({ approved: true, actor: "crm-user" }) });
    els.autopilotOutput.innerHTML = messageDeskHTML(payload);
  } catch (error) {
    els.autopilotOutput.textContent = `Internal send blocked: ${error.message}`;
  }
}

async function sendLiveTwilioText() {
  if (!state.activeMessageId) {
    els.autopilotOutput.textContent = "Draft a client text first.";
    return;
  }
  try {
    const payload = await apiRequest(`/api/messages/${state.activeMessageId}/send-live`, { method: "POST", body: JSON.stringify({ approved: true, actor: "crm-user" }) });
    els.autopilotOutput.innerHTML = messageDeskHTML(payload);
  } catch (error) {
    els.autopilotOutput.textContent = `Live Twilio send blocked: ${error.message}`;
  }
}

async function simulateClientReplyAndBook() {
  const lead = selectedLead();
  if (!lead) return;
  try {
    const inbound = await apiRequest(`/api/leads/${lead.id}/inbound-message`, { method: "POST", body: JSON.stringify({ text: "Yes, tomorrow evening works for me." }) });
    const slots = await apiRequest("/api/appointments/slots");
    const slotId = slots.slots?.find((slot) => slot.status === "open")?.id;
    const booked = await apiRequest(`/api/leads/${lead.id}/book-appointment`, { method: "POST", body: JSON.stringify({ slotId, actor: "crm-user" }) });
    els.autopilotOutput.innerHTML = `${messageDeskHTML(inbound)}${messageDeskHTML(booked)}`;
    render();
  } catch (error) {
    els.autopilotOutput.textContent = `Reply/booking simulation failed: ${error.message}`;
  }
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
  renderCampaignAutopilot();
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
  renderPipelineTracker();
  renderScheduleBoard();
  renderCalculators();
  renderRows();
  renderDetail();
  renderResources();
  renderProductScripts();
  renderLog();
}



els.scheduleList?.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-id]");
  if (!button) return;
  state.selectedId = button.dataset.id;
  save();
  render();
  document.getElementById("leadRows")?.scrollIntoView({ behavior: "smooth", block: "start" });
});

els.pipelineFollowups?.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-id]");
  if (!button) return;
  state.selectedId = button.dataset.id;
  save();
  render();
  document.getElementById("leadRows")?.scrollIntoView({ behavior: "smooth", block: "start" });
});

els.crmLeadForm?.addEventListener("submit", addCrmLead);
els.loadSelectedLead?.addEventListener("click", loadSelectedLeadIntoForm);
els.saveSelectedLead?.addEventListener("click", saveSelectedCrmLead);
els.clearCrmForm?.addEventListener("click", clearCrmLeadForm);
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
els.previewCampaign?.addEventListener("click", previewSelectedCampaign);
els.loadWorkflowQueue?.addEventListener("click", loadWorkflowQueue);
els.loadDialerQueue?.addEventListener("click", loadDialerQueue);
els.dialerRefresh?.addEventListener("click", loadDialerQueue);
els.powerDialNext?.addEventListener("click", powerDialNext);
els.showObjections?.addEventListener("click", showObjectionButtons);
els.dialerPanelOutput?.addEventListener("click", (event) => {
  const button = event.target.closest(".objection-chip");
  if (button) handleObjection(button.dataset.objection);
});
els.oldLeadSprint?.addEventListener("click", loadOldLeadSprint);
els.dialerPanelOutput?.closest(".dialer-command")?.addEventListener("click", (event) => {
  const button = event.target.closest(".outcome-btn");
  if (button) logSelectedCallOutcome(button.dataset.callOutcome);
});
els.callBrief?.addEventListener("click", loadCallBrief);
els.dialLiveTwilio?.addEventListener("click", dialLiveTwilioCall);
els.approveActiveSequence?.addEventListener("click", approveActiveSequence);
els.exportIntegrationJob?.addEventListener("click", exportIntegrationJob);
els.draftClientText?.addEventListener("click", draftClientText);
els.sendInternalText?.addEventListener("click", sendInternalText);
els.sendLiveTwilio?.addEventListener("click", sendLiveTwilioText);
els.simulateClientReply?.addEventListener("click", simulateClientReplyAndBook);
els.dispositionButtons?.addEventListener("click", (event) => {
  const button = event.target.closest(".disposition-btn");
  if (button) logDisposition(button.dataset.disposition);
});
[els.checkConsent, els.checkHuman, els.checkClaims].forEach((checkbox) => checkbox.addEventListener("change", updateApprovalState));
els.approveDraft.addEventListener("click", approveDraft);
els.markAppointment.addEventListener("click", markAppointment);
els.reviewDraftCompliance.addEventListener("click", reviewDraftCompliance);
els.clearLog.addEventListener("click", () => { state.log = []; save(); renderLog(); });
els.exportLog.addEventListener("click", exportLog);
els.resetDemo.addEventListener("click", resetDemo);
els.loadOwnerTower?.addEventListener("click", loadOwnerTower);
els.ownerDailyReport?.addEventListener("click", () => loadOwnerReport("daily"));
els.ownerWeeklyReport?.addEventListener("click", () => loadOwnerReport("weekly"));
els.rescueQueue?.addEventListener("click", (event) => {
  const button = event.target.closest(".rescue-reassign");
  if (button) reassignRescueLead(button.dataset.leadId);
});
els.previewImport.addEventListener("click", previewImport);
els.commitImport.addEventListener("click", commitImport);
els.rescoreLeads.addEventListener("click", rescoreLeads);
els.createCampaign.addEventListener("click", createCampaign);
els.loadApprovals.addEventListener("click", loadApprovals);
els.pilotReport.addEventListener("click", generatePilotReport);
els.fullReport.addEventListener("click", loadFullReport);
els.sourceAnalysis.addEventListener("click", loadSourceAnalysis);
els.agentSuccessPlan.addEventListener("click", loadAgentSuccessPlan);
els.complianceCommand?.addEventListener("click", loadComplianceCommand);
els.roiActionPlan?.addEventListener("click", loadRoiActionPlan);
els.loadMoneyMap.addEventListener("click", loadDailyMoneyMap);
els.successLock?.addEventListener("click", loadSuccessLock);
els.refreshMoneyMap.addEventListener("click", loadDailyMoneyMap);
els.runUnderwriting.addEventListener("click", runUnderwritingNavigator);
els.buildBlueprint.addEventListener("click", buildProtectionBlueprint);
els.loadPlacement.addEventListener("click", loadPlacementCommand);
els.runSalesCoach.addEventListener("click", runSalesCallCoach);
els.askCalculator.addEventListener("click", askCalculatorCoach);
els.startCalculatorVoice.addEventListener("click", startCalculatorVoiceInput);
els.calculatorInputs.forEach((input) => input?.addEventListener("input", renderCalculators));
document.querySelectorAll("[data-resource-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    state.resourceTab = button.dataset.resourceTab;
    document.querySelectorAll("[data-resource-tab]").forEach((tab) => tab.classList.toggle("active", tab === button));
    renderResources();
  renderProductScripts();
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

els.loginButton?.addEventListener("click", login);
els.logoutButton?.addEventListener("click", logout);

loadAuthStatus();
loadFromAPI().then(() => {
  render();
  askCopilot("next", "What is going on right now?");
});
