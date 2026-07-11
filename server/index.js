const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");
const crypto = require("node:crypto");
const { createStorage, readJSON } = require("./storage");

const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(rootDir, "data");
const seedPath = path.join(dataDir, "seed.json");
const storePath = process.env.DATA_PATH || path.join(dataDir, "store.json");
const resourcesPath = path.join(dataDir, "life-insurance-resources.json");
const port = Number(process.env.PORT || 5000);
const deploymentMarker = "internal-crm-no-landing-2026-07-11";
const storage = createStorage({
  provider: process.env.DB_PROVIDER || "json",
  seedPath,
  storePath,
  databaseUrl: process.env.DATABASE_URL || ""
});

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};


function authConfig() {
  return {
    password: process.env.APP_LOGIN_PASSWORD || "",
    sessionSecret: process.env.SESSION_SECRET || process.env.APP_LOGIN_PASSWORD || "dev-session-secret",
    required: Boolean(process.env.APP_LOGIN_PASSWORD)
  };
}

function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || "").split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
    const index = part.indexOf("=");
    return index === -1 ? [part, ""] : [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
  }));
}

function signSession(payload) {
  const config = authConfig();
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", config.sessionSecret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

function verifySession(token = "") {
  const config = authConfig();
  const [body, signature] = String(token).split(".");
  if (!body || !signature) return null;
  const expected = crypto.createHmac("sha256", config.sessionSecret).update(body).digest("base64url");
  if (Buffer.byteLength(signature) !== Buffer.byteLength(expected)) return null;
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (payload.expiresAt && Date.now() > payload.expiresAt) return null;
    return payload;
  } catch {
    return null;
  }
}

function currentUser(req) {
  const config = authConfig();
  if (!config.required) return { id: "dev-owner", name: "Development Owner", role: "owner", organizationId: "org-demo", authMode: "dev-unlocked" };
  const session = verifySession(parseCookies(req).raa_session);
  return session || null;
}

function setSessionCookie(res, user) {
  const token = signSession({ ...user, expiresAt: Date.now() + 1000 * 60 * 60 * 12 });
  res.setHeader("set-cookie", `raa_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`);
}

function clearSessionCookie(res) {
  res.setHeader("set-cookie", "raa_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
}

function requireAuth(req, res) {
  const user = currentUser(req);
  if (!user) {
    sendJSON(res, 401, { error: "Authentication required", loginRequired: true });
    return null;
  }
  return user;
}

function ensureSecurityCollections(store) {
  store.organizations = store.organizations || [{ id: "org-demo", name: store.agency?.name || "Demo Agency", status: "active" }];
  store.users = store.users || [
    { id: "user-owner", organizationId: "org-demo", name: "Agency Owner", role: "owner", status: "active" },
    { id: "user-agent", organizationId: "org-demo", name: "Licensed Agent", role: "agent", status: "active" },
    { id: "user-compliance", organizationId: "org-demo", name: "Compliance Reviewer", role: "compliance", status: "active" }
  ];
}

function ensureStore() {
  storage.ensure();
}

function loadStore() {
  const store = storage.load();
  ensureSecurityCollections(store);
  return store;
}

function saveStore(store) {
  storage.save(store);
}

function resetStore() {
  const seed = storage.reset();
  ensureSecurityCollections(seed);
  return seed;
}

function storageStatus() {
  return { ...storage.status(), dbProvider: process.env.DB_PROVIDER || "json" };
function readJSON(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeJSON(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function ensureStore() {
  if (!fs.existsSync(storePath)) {
    writeJSON(storePath, readJSON(seedPath));
  }
}

function loadStore() {
  ensureStore();
  return readJSON(storePath);
}

function saveStore(store) {
  writeJSON(storePath, store);
}

function sendJSON(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(body);
}

function sendText(res, status, body) {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function now() {
  return new Date().toISOString();
}

function findLead(store, id) {
  return store.leads.find((lead) => lead.id === id);
}

function cleanLeadPatch(body = {}) {
  const allowed = ["name", "phone", "email", "state", "product", "status", "source", "nextAction", "notes", "consent"];
  return Object.fromEntries(allowed.map((key) => [key, typeof body[key] === "string" ? body[key].trim() : body[key]]).filter(([, value]) => value !== undefined && value !== null && value !== ""));
}

function createManualLead(body = {}) {
  const patch = cleanLeadPatch(body);
  const lead = {
    id: `lead-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    name: patch.name || "New Lead",
    phone: patch.phone || "",
    email: patch.email || "",
    state: String(patch.state || "").toUpperCase(),
    source: patch.source || "Manual CRM entry",
    product: patch.product || "Life insurance review",
    status: patch.status || "New",
    score: 60,
    lastTouch: now().slice(0, 10),
    nextAction: patch.nextAction || "Call and log outcome",
    notes: patch.notes || "",
    consent: patch.consent || "Needs review",
    conversionBucket: "Manual CRM entry"
  };
  applyScore(lead);
  return lead;
}

function draftFor(lead) {
  const firstName = lead.name.split(" ")[0];
  const opener = lead.status === "No-show"
    ? `Hi ${firstName}, sorry we missed each other for the appointment.`
    : `Hi ${firstName}, this is a quick follow-up on your earlier request about ${lead.product.toLowerCase()}.`;
  return `${opener} Are you still interested in reviewing options with a licensed agent? If so, I can send over a couple of times for a short conversation. No pressure — just want to make sure you have the information you asked for.`;
}

function audit(store, action, lead, message, actor = "demo-user") {
  const event = {
    id: `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    action,
    leadId: lead.id,
    leadName: lead.name,
    message,
    actor,
    timestamp: now()
  };
  store.auditEvents.push(event);
  return event;
}

function metrics(store) {
  const agents = store.agents || [];
  const campaigns = store.campaigns || [];
  const projectedPremium = agents.reduce((sum, agent) => sum + Number(agent.projectedPremium || 0), 0);
  const appointments = agents.reduce((sum, agent) => sum + Number(agent.appointments || 0), 0);
  const hotLeads = agents.reduce((sum, agent) => sum + Number(agent.hotLeads || 0), 0);
  return {
    total: store.leads.length,
    hot: store.leads.filter((lead) => lead.score >= 80 && lead.status !== "Appointment set").length,
    appointments: store.leads.filter((lead) => lead.status === "Appointment set").length,
    needsApproval: store.leads.filter((lead) => lead.status === "Needs approval" || lead.status === "Hot").length,
    agencyProjectedPremium: projectedPremium,
    agencyAppointments: appointments,
    agencyHotLeads: hotLeads,
    activeAgents: agents.length,
    activeCampaigns: campaigns.length
  };
}



const campaignPlaybooks = [
  {
    id: "speed-to-lead",
    name: "New Lead Speed-to-Lead",
    trigger: "New inquiry or imported hot lead",
    complianceLevel: "Consent/source required before outbound activation",
    goal: "Create a licensed review appointment while the request is fresh.",
    sequence: [
      { day: 0, channel: "Call", action: "Call within the first protected call block and log disposition." },
      { day: 0, channel: "SMS", action: "Permission-based follow-up tied to the original request." },
      { day: 1, channel: "Email", action: "Send approved intro and calendar options." },
      { day: 3, channel: "SMS", action: "Close-loop question: still worth reviewing or close out?" }
    ]
  },
  {
    id: "no-show-recovery",
    name: "No-Show Recovery",
    trigger: "Missed appointment or call no-show",
    complianceLevel: "Approved templates only; no pressure language",
    goal: "Recover appointments the agent already earned once.",
    sequence: [
      { day: 0, channel: "SMS", action: "Acknowledge missed appointment and offer two reschedule windows." },
      { day: 1, channel: "Call", action: "Call once and leave a clean callback note if needed." },
      { day: 3, channel: "Email", action: "Send value recap and calendar link." },
      { day: 7, channel: "SMS", action: "Final soft close-out message." }
    ]
  },
  {
    id: "think-about-it",
    name: "Think-About-It Follow-up",
    trigger: "Prospect said they need to think or talk to spouse",
    complianceLevel: "Avoid urgency; use education and next-step clarity",
    goal: "Bring spouse/decision-maker into a clear next appointment.",
    sequence: [
      { day: 0, channel: "SMS", action: "Offer to include spouse/partner on a short review." },
      { day: 2, channel: "Email", action: "Send approved recap of what was discussed." },
      { day: 5, channel: "Call", action: "Ask what question is still unresolved." },
      { day: 10, channel: "SMS", action: "Close-loop message with two options." }
    ]
  },
  {
    id: "policy-delivery",
    name: "Policy Delivery + Referral",
    trigger: "Policy issued or placed",
    complianceLevel: "Carrier-approved delivery language only",
    goal: "Protect placement, reduce chargeback risk, and ask for referrals after value is delivered.",
    sequence: [
      { day: 0, channel: "Call", action: "Deliver policy, confirm payment, beneficiary, and understanding." },
      { day: 2, channel: "SMS", action: "Confirm everything is set and ask if any questions remain." },
      { day: 14, channel: "Call", action: "Persistency check-in and referral prompt." },
      { day: 30, channel: "Email", action: "Annual review reminder and service touchpoint." }
    ]
  },
  {
    id: "missed-payment-save",
    name: "Missed Payment Persistency Save",
    trigger: "Payment issue or pending lapse risk",
    complianceLevel: "Service-only; do not make coverage promises",
    goal: "Save persistency and protect agent/agency commission.",
    sequence: [
      { day: 0, channel: "Call", action: "Service call to resolve payment issue." },
      { day: 0, channel: "SMS", action: "Approved service reminder with support path." },
      { day: 2, channel: "Call", action: "Second service attempt if unresolved." },
      { day: 5, channel: "Email", action: "Service close-loop and agency support info." }
    ]
  }
];

const dispositionRules = {
  "No answer": { status: "Attempted", nextAction: "Queue approved no-answer follow-up and retry in the next call block.", playbookId: "speed-to-lead", scoreDelta: -2 },
  "Wrong number": { status: "Bad contact", nextAction: "Suppress phone outreach, verify email/source, and request data cleanup.", playbookId: "speed-to-lead", scoreDelta: -20 },
  "Callback": { status: "Callback set", nextAction: "Schedule callback, send approved confirmation, and lock calendar task.", playbookId: "speed-to-lead", scoreDelta: 8 },
  "Booked": { status: "Appointment set", nextAction: "Send prep checklist and appointment confirmation.", playbookId: "speed-to-lead", scoreDelta: 15 },
  "No-show": { status: "No-show", nextAction: "Launch no-show recovery with two reschedule windows.", playbookId: "no-show-recovery", scoreDelta: 5 },
  "Think about it": { status: "Think about it", nextAction: "Launch spouse/decision follow-up and ask what question is unresolved.", playbookId: "think-about-it", scoreDelta: 3 },
  "Not now": { status: "Nurture", nextAction: "Move to not-now nurture and set a future review date.", playbookId: "think-about-it", scoreDelta: -4 },
  "Application submitted": { status: "Application submitted", nextAction: "Move to underwriting pending checklist and collect requirements.", playbookId: "policy-delivery", scoreDelta: 12 },
  "Policy issued": { status: "Policy issued", nextAction: "Schedule policy delivery call and payment confirmation.", playbookId: "policy-delivery", scoreDelta: 15 },
  "Policy placed": { status: "Policy placed", nextAction: "Run 30-day persistency check-in and referral ask.", playbookId: "policy-delivery", scoreDelta: 18 },
  "Payment issue": { status: "Payment issue", nextAction: "Launch missed-payment persistency save workflow.", playbookId: "missed-payment-save", scoreDelta: -6 }
};


function addDaysISO(days) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + Number(days || 0));
  return date.toISOString().slice(0, 10);
}

function ensureWorkflowCollections(store) {
  store.activeSequences = store.activeSequences || [];
  store.tasks = store.tasks || [];
  store.sequenceApprovals = store.sequenceApprovals || [];
  store.messages = store.messages || [];
  store.calls = store.calls || [];
  store.appointments = store.appointments || [];
  store.appointmentSlots = store.appointmentSlots || defaultAppointmentSlots();
  store.suppressionList = store.suppressionList || [];
  store.consentLedger = store.consentLedger || defaultConsentLedger(store);
  store.complianceTeam = store.complianceTeam || defaultComplianceTeam();
  store.integrations = store.integrations || [
    { id: "google-sheets", name: "Google Sheets", status: "planned", mode: "import-export", nextStep: "Connect OAuth/service account after pilot data model is stable." },
    { id: "gohighlevel", name: "GoHighLevel", status: "planned", mode: "import-export", nextStep: "Build CSV/API adapter before live SMS sending." },
    { id: "sms", name: "SMS Provider", status: "blocked-until-compliance", mode: "outbound", nextStep: "Wait for opt-out, quiet hours, DNC suppression, consent, and approvals." }
  ];
}

function requiredSequenceApprovals() {
  return [
    { role: "agent", label: "Licensed agent review", approved: false, approvedBy: null, approvedAt: null },
    { role: "manager", label: "Manager/upline approval", approved: false, approvedBy: null, approvedAt: null },
    { role: "compliance", label: "Compliance reviewer approval", approved: false, approvedBy: null, approvedAt: null }
  ];
}


function defaultAppointmentSlots() {
  return [
    { id: "slot-morning-1", label: "Tomorrow 9:00 AM", date: addDaysISO(1), time: "09:00", status: "open" },
    { id: "slot-midday-1", label: "Tomorrow 12:30 PM", date: addDaysISO(1), time: "12:30", status: "open" },
    { id: "slot-evening-1", label: "Tomorrow 6:00 PM", date: addDaysISO(1), time: "18:00", status: "open" },
    { id: "slot-morning-2", label: "Two days from now 10:00 AM", date: addDaysISO(2), time: "10:00", status: "open" }
  ];
}

function defaultComplianceTeam() {
  return [
    { role: "licensed-agent", name: "Licensed producer", responsibility: "Approve final client-facing language and call notes before use." },
    { role: "manager", name: "Agency manager/upline", responsibility: "Approve campaigns, agent permissions, reassignment, and production rescue plays." },
    { role: "compliance-reviewer", name: "Compliance reviewer", responsibility: "Review risky claims, templates, disclosures, suppression controls, and audit exports." },
    { role: "legal-counsel", name: "Outside insurance counsel", responsibility: "Review state/TCPA/DNC policy, privacy terms, enterprise contracts, and live-integration launch gates." }
  ];
}

function defaultConsentLedger(store) {
  return (store.leads || []).map((lead) => ({
    leadId: lead.id,
    leadName: lead.name,
    source: lead.source || "Unknown",
    consentText: lead.consent || "Needs review",
    status: /recorded|confirmed|opt-in|permission/i.test(lead.consent || "") ? "Verified" : "Needs review",
    updatedAt: now()
  }));
}

function quietHoursStatus(date = new Date()) {
  const utcHour = date.getUTCHours();
  const allowed = utcHour >= 13 && utcHour < 23;
  return {
    allowed,
    timezonePolicy: "Demo policy: outbound sends should be staged for local 9 AM-8 PM windows after lead timezone is known.",
    currentUtcHour: utcHour,
    note: allowed ? "Within conservative demo send window." : "Outside conservative demo send window; stage for next approved window."
  };
}

function appEnvironment() {
  return String(process.env.APP_ENV || process.env.NODE_ENV || "test").toLowerCase();
}

function liveOutreachEnabled() {
  return String(process.env.LIVE_OUTREACH_ENABLED || "false").toLowerCase() === "true";
}

function runtimeStatus() {
  return {
    ok: true,
    time: now(),
    appEnv: appEnvironment(),
    deploymentMarker,
    liveOutreachEnabled: liveOutreachEnabled(),
    storage: storageStatus(),
    safety: liveOutreachEnabled()
      ? "Live outreach can only proceed through provider-specific gates, consent/source verification, suppression checks, quiet-hours checks, and licensed approval."
      : "Global live outreach is disabled. The app is safe for test/demo workflows."
  };
}

function twilioConfig() {
  return {
    accountSid: process.env.TWILIO_ACCOUNT_SID || "",
    authToken: process.env.TWILIO_AUTH_TOKEN || "",
    fromNumber: process.env.TWILIO_FROM_NUMBER || "",
    voiceFromNumber: process.env.TWILIO_VOICE_FROM_NUMBER || process.env.TWILIO_FROM_NUMBER || "",
    liveEnabled: liveOutreachEnabled() && String(process.env.TWILIO_LIVE_SMS_ENABLED || "false").toLowerCase() === "true",
    voiceEnabled: liveOutreachEnabled() && String(process.env.TWILIO_VOICE_ENABLED || "false").toLowerCase() === "true"
  };
}

function twilioStatus() {
  const config = twilioConfig();
  const configured = Boolean(config.accountSid && config.authToken && config.fromNumber);
  return {
    provider: "twilio",
    configured,
    globalLiveOutreachEnabled: liveOutreachEnabled(),
    liveEnabled: config.liveEnabled,
    mode: configured && config.liveEnabled ? "live-gated" : configured ? "configured-disabled" : "not-configured",
    requiredEnv: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER", "TWILIO_LIVE_SMS_ENABLED"],
    safetyNote: "Live SMS requires human approval, verified consent/source, no suppression hit, quiet-hours clearance, and agency/legal signoff."
  };
}

function twilioVoiceStatus() {
  const config = twilioConfig();
  const configured = Boolean(config.accountSid && config.authToken && config.voiceFromNumber);
  return {
    provider: "twilio-voice",
    configured,
    globalLiveOutreachEnabled: liveOutreachEnabled(),
    liveEnabled: config.voiceEnabled,
    mode: configured && config.voiceEnabled ? "live-gated" : configured ? "configured-disabled" : "not-configured",
    requiredEnv: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_VOICE_FROM_NUMBER", "TWILIO_VOICE_ENABLED"],
    safetyNote: "Live dialing requires consent/source verification, suppression checks, quiet-hours clearance, agent approval, and call recording/disclosure policy approval."
  };
}

async function sendTwilioCall({ to, leadName }) {
  const config = twilioConfig();
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Calls.json`;
  const twiml = `<Response><Say voice="alice">Connecting Revenue Atlas call for ${String(leadName || "lead").replace(/[<>&]/g, "")}. Please wait while the licensed agent joins.</Say></Response>`;
  const params = new URLSearchParams({ To: to, From: config.voiceFromNumber, Twiml: twiml });
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded"
    },
    body: params
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.message || `Twilio call failed with status ${response.status}`);
  }
  return payload;
}

async function sendTwilioSms({ to, body }) {
  const config = twilioConfig();
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`;
  const params = new URLSearchParams({ To: to, From: config.fromNumber, Body: body });
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${config.accountSid}:${config.authToken}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded"
    },
    body: params
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.message || `Twilio send failed with status ${response.status}`);
  }
  return payload;
}

function safeTextDraft({ lead, intent = "appointment" }) {
  const firstName = (lead.name || "there").split(" ")[0];
  if (intent === "no-show") {
    return `Hi ${firstName}, sorry we missed each other. If reviewing the life insurance information you requested is still useful, I have two short openings available. Want me to send times?`;
  }
  if (intent === "policy-delivery") {
    return `Hi ${firstName}, quick service note: your policy review/delivery step may need attention. Would you like a short call with a licensed agent to confirm everything is set?`;
  }
  if (intent === "payment-save") {
    return `Hi ${firstName}, quick service follow-up from the agency. There may be a payment item to review. Would a short support call today help?`;
  }
  return `Hi ${firstName}, quick follow-up on the life insurance information you requested. If this is still a priority, I can send two times for a short review with a licensed agent. No pressure—should I send times?`;
}

function messageComplianceGate(store, lead, sequenceId = "") {
  ensureWorkflowCollections(store);
  const sequence = sequenceId ? store.activeSequences?.find((item) => item.id === sequenceId) : null;
  const consentOk = /recorded|confirmed|opt-in|permission/i.test(lead.consent || "");
  const sequenceOk = !sequence || sequence.status === "Active";
  const contactOk = Boolean(lead.phone || lead.email);
  const suppressed = store.suppressionList.some((item) => item.leadId === lead.id || (lead.phone && item.value === lead.phone) || (lead.email && item.value === lead.email));
  const quietHours = quietHoursStatus();
  const blockedReasons = [
    !contactOk && "Lead has no phone/email contact path.",
    !consentOk && "Consent/source is not verified.",
    !sequenceOk && "Sequence is not fully approved by agent, manager, and compliance.",
    suppressed && "Lead is on the suppression/DNC/opt-out list."
  ].filter(Boolean);
  return { allowed: blockedReasons.length === 0, blockedReasons, sequence, quietHours, liveSendReady: blockedReasons.length === 0 && quietHours.allowed };
}

function createMessageDraft(store, lead, { intent = "appointment", sequenceId = "" } = {}) {
  ensureWorkflowCollections(store);
  const text = safeTextDraft({ lead, intent });
  const review = complianceReviewText(text);
  const gate = messageComplianceGate(store, lead, sequenceId);
  const message = {
    id: `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    leadId: lead.id,
    leadName: lead.name,
    sequenceId,
    direction: "outbound",
    channel: lead.phone ? "SMS" : "Email",
    intent,
    text,
    status: gate.allowed && review.riskLevel !== "high" ? "Ready for licensed approval" : "Blocked",
    complianceReview: review,
    quietHours: gate.quietHours,
    liveSendReady: gate.liveSendReady,
    blockedReasons: [...gate.blockedReasons, ...(review.riskLevel === "high" ? ["High-risk compliance language detected."] : [])],
    approved: false,
    sentAt: null,
    createdAt: now()
  };
  store.messages.push(message);
  return message;
}

function sendInternalMessage(store, messageId, { approved = false, actor = "demo-agent" } = {}) {
  ensureWorkflowCollections(store);
  const message = store.messages.find((item) => item.id === messageId);
  if (!message) return null;
  const lead = findLead(store, message.leadId);
  if (!lead) return { message, error: "Lead not found" };
  const gate = messageComplianceGate(store, lead, message.sequenceId);
  if (!approved) return { message, error: "Licensed human approval is required before internal send simulation." };
  if (!gate.allowed || message.blockedReasons.length) return { message, error: [...gate.blockedReasons, ...message.blockedReasons].join(" ") };
  message.approved = true;
  message.approvedBy = actor;
  message.status = "Sent internally";
  message.sentAt = now();
  audit(store, "Internal message sent", lead, message.text, actor);
  return { message, lead };
}

async function sendLiveTwilioMessage(store, messageId, { approved = false, actor = "demo-agent" } = {}) {
  ensureWorkflowCollections(store);
  const message = store.messages.find((item) => item.id === messageId);
  if (!message) return null;
  const lead = findLead(store, message.leadId);
  if (!lead) return { message, error: "Lead not found" };
  const status = twilioStatus();
  const gate = messageComplianceGate(store, lead, message.sequenceId);
  if (!approved) return { message, error: "Licensed human approval is required before live SMS." };
  if (!status.configured) return { message, error: "Twilio is not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER." };
  if (!status.liveEnabled) return { message, error: "Twilio is configured but TWILIO_LIVE_SMS_ENABLED is not true." };
  if (message.channel !== "SMS" || !lead.phone) return { message, error: "Live Twilio send requires a lead phone number and SMS channel." };
  if (!gate.liveSendReady || message.blockedReasons.length) return { message, error: [...gate.blockedReasons, ...message.blockedReasons, gate.quietHours?.note].filter(Boolean).join(" ") };
  const twilio = await sendTwilioSms({ to: lead.phone, body: message.text });
  message.approved = true;
  message.approvedBy = actor;
  message.status = "Sent live via Twilio";
  message.sentAt = now();
  message.twilioSid = twilio.sid;
  audit(store, "Live Twilio SMS sent", lead, message.text, actor);
  return { message, lead, twilio: { sid: twilio.sid, status: twilio.status } };
}

function recordInboundMessage(store, lead, { text = "", channel = "SMS" } = {}) {
  ensureWorkflowCollections(store);
  const message = {
    id: `msg-in-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    leadId: lead.id,
    leadName: lead.name,
    direction: "inbound",
    channel,
    text,
    status: "Received",
    createdAt: now()
  };
  store.messages.push(message);
  const lower = String(text).toLowerCase();
  const bookingIntent = /yes|book|schedule|tomorrow|morning|afternoon|evening|time|call/i.test(lower);
  const stopIntent = /stop|unsubscribe|do not text|don't text/i.test(lower);
  if (stopIntent) {
    lead.status = "Do not contact";
    lead.nextAction = "Suppress outreach and update opt-out records.";
    if (lead.phone && !store.suppressionList.some((item) => item.value === lead.phone)) {
      store.suppressionList.push({ leadId: lead.id, value: lead.phone, channel: "SMS", reason: "Inbound opt-out", createdAt: now() });
    }
    if (lead.email && !store.suppressionList.some((item) => item.value === lead.email)) {
      store.suppressionList.push({ leadId: lead.id, value: lead.email, channel: "Email", reason: "Inbound opt-out", createdAt: now() });
    }
    audit(store, "Opt-out received", lead, text);
  } else if (bookingIntent) {
    lead.status = "Booking intent";
    lead.nextAction = "Offer two appointment slots or book selected time.";
    audit(store, "Booking intent received", lead, text);
  } else {
    audit(store, "Inbound message received", lead, text);
  }
  return { message, bookingIntent, stopIntent };
}

function bookAppointment(store, lead, { slotId = "", actor = "demo-agent" } = {}) {
  ensureWorkflowCollections(store);
  const openSlot = store.appointmentSlots.find((slot) => slot.id === slotId && slot.status === "open") || store.appointmentSlots.find((slot) => slot.status === "open");
  if (!openSlot) return { error: "No open appointment slots available." };
  openSlot.status = "booked";
  openSlot.leadId = lead.id;
  const appointment = {
    id: `appt-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    leadId: lead.id,
    leadName: lead.name,
    slotId: openSlot.id,
    label: openSlot.label,
    date: openSlot.date,
    time: openSlot.time,
    status: "Booked",
    bookedBy: actor,
    createdAt: now(),
    confirmationTaskId: null
  };
  store.appointments.push(appointment);
  lead.status = "Appointment set";
  lead.nextAction = `Appointment booked for ${openSlot.label}; send prep checklist and confirmation.`;
  const sequence = store.activeSequences?.find((item) => item.leadId === lead.id && item.status === "Active");
  const task = {
    id: `task-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    leadId: lead.id,
    leadName: lead.name,
    sequenceId: sequence?.id || "manual-booking",
    playbookId: sequence?.playbookId || "appointment-confirmation",
    channel: "SMS",
    title: `Send appointment confirmation for ${openSlot.label}`,
    dueDate: addDaysISO(0),
    status: "Due",
    approvalStatus: "Approved booking confirmation required",
    owner: lead.assignedAgent || "Unassigned",
    createdAt: now(),
    completedAt: null
  };
  store.tasks.push(task);
  appointment.confirmationTaskId = task.id;
  audit(store, "Appointment booked", lead, appointment.label, actor);
  return { appointment, lead, task };
}

function productScriptLibrary() {
  return {
    products: [
      { id: "mortgage-protection", name: "Mortgage Protection", description: "Helps a homeowner review life insurance options intended to help protect the family from mortgage burden if an income earner dies.", safePositioning: "We are not replacing the mortgage or promising approval; we are reviewing protection options with a licensed agent." },
      { id: "final-expense", name: "Final Expense", description: "Helps a client review coverage options intended to help reduce burial/funeral and final-bill burden on family.", safePositioning: "We are discussing options that may help with final expenses; final eligibility and pricing depend on carrier underwriting." },
      { id: "term-life", name: "Term Life", description: "Temporary life insurance designed for a selected period, often used for income, debt, child, or mortgage protection needs.", safePositioning: "We can compare available options after confirming goals, budget, health context, and existing coverage." },
      { id: "whole-life", name: "Whole Life", description: "Permanent life insurance designed to last as long as premiums are paid, often used for final expense or long-term protection planning.", safePositioning: "Policy features must be reviewed with approved carrier materials and a licensed agent." }
    ],
    objections: ["Not interested", "Too expensive", "I already have coverage", "I need to talk to spouse", "Call me later", "I do not trust insurance", "Is this a scam?", "I am healthy"]
  };
}

function scriptForProduct(productId = "mortgage-protection", lead = {}) {
  const product = productScriptLibrary().products.find((item) => item.id === productId) || productScriptLibrary().products[0];
  const firstName = String(lead.name || "there").split(" ")[0];
  return {
    product,
    opener: `Hi ${firstName}, this is the licensed agent following up on the ${product.name.toLowerCase()} information you requested. Is this still something you want to review for a few minutes?`,
    bridge: `${product.description} ${product.safePositioning}`,
    discovery: [
      "What made you request the information originally?",
      "Who are you trying to protect if something happens unexpectedly?",
      "Do you currently have any personal or work coverage in place?",
      "What monthly budget would feel comfortable if options are available?"
    ],
    close: "If it still makes sense, the next step is a short licensed review where we confirm details and see what options may be available.",
    compliance: ["Do not quote or promise approval on this call.", "Use approved carrier materials for product specifics.", "Keep the call permission-based and tied to the original request."]
  };
}

function objectionResponse({ productId = "mortgage-protection", objection = "Not interested", lead = {} } = {}) {
  const script = scriptForProduct(productId, lead);
  const responses = {
    "Not interested": "I understand. Before I close this out, was the original request about protecting family, mortgage, final expenses, or just comparing information?",
    "Too expensive": "That makes sense. The first step is not committing to anything; it is seeing if anything fits your budget and goals. What monthly range would feel comfortable if options are available?",
    "I already have coverage": "Good, I am glad you have something in place. Is it work coverage, personal coverage, or both? The reason I ask is to see whether there is still a gap worth reviewing.",
    "I need to talk to spouse": "Absolutely. Would it be easier to schedule a short review when you are both available so the information is clear for both of you?",
    "Call me later": "No problem. I can either close this out or schedule a specific time so you do not keep getting random follow-ups. Would tomorrow morning or evening be better?",
    "I do not trust insurance": "I hear you. My goal is not to pressure you; it is to answer the request and help you understand options with approved information. What part are you most concerned about?",
    "Is this a scam?": "Fair question. I am a licensed agent following up on information requested through the lead source. You do not need to share sensitive information by text; we can keep this to a basic licensed review and you can verify details before moving forward.",
    "I am healthy": "That is good. A lot of people review coverage while they are healthy because options may be easier to evaluate before something changes. Is protecting family or debt still a priority?"
  };
  return {
    product: script.product,
    objection,
    response: responses[objection] || responses["Not interested"],
    pivotQuestion: "Is this still worth a short licensed review, or should I close it out?",
    nextAction: "If interested, book appointment. If not, log outcome and trigger the correct follow-up/closeout task.",
    compliance: script.compliance
  };
}

function callBrief(lead) {
  const productScript = scriptForProduct(/final/i.test(lead.product || "") ? "final-expense" : /term/i.test(lead.product || "") ? "term-life" : "mortgage-protection", lead);
  return {
    leadId: lead.id,
    leadName: lead.name,
    score: lead.score || 0,
    objective: lead.status === "No-show" ? "Recover the missed appointment and offer two windows." : "Confirm the original request and book a licensed review.",
    opener: productScript.opener,
    productScript,
    discoveryQuestions: [
      "What made you request the information originally?",
      "Is this mainly for mortgage protection, family income, final expenses, or something else?",
      "Do you have any coverage in place now that we should account for?",
      "If this still matters, would morning or evening be better for a full review?"
    ],
    likelyObjection: lead.status === "No-show" ? "I got busy / call me later" : "I need to think about it",
    complianceReminder: "Do not quote, promise approval, imply savings, or recommend coverage until the licensed review and approved materials are used.",
    nextBestAction: lead.nextAction || "Call first, then log disposition and trigger the approved follow-up sequence."
  };
}

function dialerQueue(store) {
  ensureWorkflowCollections(store);
  const leads = [...(store.leads || [])]
    .filter((lead) => lead.phone && !/do not contact/i.test(lead.status || ""))
    .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
    .slice(0, 25)
    .map((lead) => ({
      ...callBrief(lead),
      phone: lead.phone,
      source: lead.source,
      status: lead.status,
      consent: lead.consent
    }));
  return {
    generatedAt: now(),
    voice: twilioVoiceStatus(),
    queue: leads,
    metrics: {
      callableLeads: leads.length,
      callsToday: store.calls.filter((call) => String(call.createdAt || "").slice(0, 10) === now().slice(0, 10)).length,
      bookedFromCalls: store.calls.filter((call) => call.outcome === "Booked appointment").length,
      suppressions: store.suppressionList.length
    },
    coaching: ["Call highest-score leads first.", "Log every disposition immediately.", "If interested, book the appointment before ending the call.", "If no answer, trigger the approved no-answer follow-up task."]
  };
}

async function dialLiveTwilio(store, lead, { approved = false, actor = "demo-agent" } = {}) {
  ensureWorkflowCollections(store);
  const status = twilioVoiceStatus();
  const gate = messageComplianceGate(store, lead, "");
  if (!approved) return { error: "Agent approval is required before live dialing." };
  if (!status.configured) return { error: "Twilio Voice is not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_VOICE_FROM_NUMBER." };
  if (!status.liveEnabled) return { error: "Twilio Voice is configured but TWILIO_VOICE_ENABLED is not true." };
  if (!lead.phone) return { error: "Lead has no phone number." };
  if (!gate.liveSendReady) return { error: [...gate.blockedReasons, gate.quietHours?.note].filter(Boolean).join(" ") };
  const twilio = await sendTwilioCall({ to: lead.phone, leadName: lead.name });
  const call = { id: `call-${Date.now()}-${Math.random().toString(16).slice(2)}`, leadId: lead.id, leadName: lead.name, phone: lead.phone, status: "Dialed live via Twilio", twilioSid: twilio.sid, actor, createdAt: now(), outcome: "In progress" };
  store.calls.push(call);
  audit(store, "Live Twilio call started", lead, call.status, actor);
  return { call, lead, twilio: { sid: twilio.sid, status: twilio.status } };
}

function logCallOutcome(store, callId, { outcome = "No answer", notes = "", actor = "demo-agent" } = {}) {
  ensureWorkflowCollections(store);
  const call = store.calls.find((item) => item.id === callId) || null;
  if (!call) return null;
  call.outcome = outcome;
  call.notes = notes;
  call.completedAt = now();
  const lead = findLead(store, call.leadId);
  if (lead) {
    lead.status = outcome === "Booked appointment" ? "Appointment set" : outcome;
    lead.nextAction = outcome === "No answer" ? "Trigger approved no-answer follow-up text/email." : "Review call notes and trigger the next approved sequence.";
    audit(store, "Call outcome logged", lead, `${outcome} · ${notes}`, actor);
  }
  return { call, lead };
}

function logLeadCallOutcome(store, lead, { outcome = "No answer", notes = "", actor = "demo-agent" } = {}) {
  ensureWorkflowCollections(store);
  const call = {
    id: `call-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    leadId: lead.id,
    leadName: lead.name,
    phone: lead.phone || "",
    status: "Manual/power dial logged",
    actor,
    createdAt: now(),
    completedAt: now(),
    outcome,
    notes
  };
  store.calls.push(call);
  const task = {
    id: `task-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    leadId: lead.id,
    leadName: lead.name,
    sequenceId: "power-dialer",
    playbookId: outcome === "No answer" ? "no-answer-follow-up" : "call-outcome",
    channel: outcome === "Booked appointment" ? "SMS" : "Call",
    title: outcome === "Booked appointment" ? "Send appointment confirmation and prep checklist" : `Follow up after call outcome: ${outcome}`,
    dueDate: addDaysISO(outcome === "Callback requested" ? 1 : 0),
    status: "Due",
    approvalStatus: "Needs licensed review",
    owner: lead.assignedAgent || "Unassigned",
    createdAt: now(),
    completedAt: null
  };
  store.tasks.push(task);
  lead.status = outcome === "Booked appointment" ? "Appointment set" : outcome;
  lead.nextAction = task.title;
  audit(store, "Power dialer outcome logged", lead, `${outcome} · ${notes}`, actor);
  return { call, lead, task };
}

function nextBestDial(store) {
  const queue = dialerQueue(store);
  const next = queue.queue[0] || null;
  return {
    generatedAt: now(),
    next,
    brief: next ? callBrief(next) : null,
    queueMetrics: queue.metrics,
    voice: queue.voice,
    command: next ? `Call ${next.leadName} first. Objective: ${next.objective}` : "No callable leads available.",
    ownerProof: "Every call should end with a logged outcome, task, and next action."
  };
}

function newAgentSuccessLock(store) {
  ensureWorkflowCollections(store);
  const queue = dialerQueue(store);
  const hot = queue.queue.filter((lead) => Number(lead.score || 0) >= 80).length;
  const callable = queue.metrics.callableLeads || 0;
  return {
    generatedAt: now(),
    headline: "New Agent Success Lock",
    promise: "If a brand-new licensed agent follows this daily operating system, they always know who to call, what to say, what to log, and what to do next.",
    today: [
      `Call the first ${Math.min(25, callable)} callable leads from the AI dialer queue before admin work.`,
      `Prioritize ${hot} hot leads and every no-show before touching cold/stale leads.`,
      "Use the call brief opener, ask the discovery questions, and book the next appointment before ending the call.",
      "Log every outcome immediately so Revenue Atlas creates the next task.",
      "End the day by reviewing appointments, callbacks, no-answers, and tomorrow's first call block."
    ],
    fourteenDayRamp: [
      { day: "Days 1-2", focus: "Import leads, verify consent/source, learn the power dialer, complete 50 outcome logs." },
      { day: "Days 3-5", focus: "Run two call blocks per day, book first appointments, practice no-answer and spouse objections." },
      { day: "Days 6-10", focus: "Run no-show recovery, complete protection blueprints, submit clean applications." },
      { day: "Days 11-14", focus: "Placement follow-through, policy delivery, referrals, and manager coaching review." }
    ],
    scoreboard: { calls: 50, conversations: 8, appointments: 3, applications: 1, outcomesLogged: "100%" },
    scripts: [
      "Opener: I am following up on the life insurance information you requested. Is this still something you want to review with a licensed agent?",
      "No-answer follow-up: Sorry I missed you. If this is still useful, I can send two times for a short review.",
      "Spouse objection: That makes sense. Would it help to schedule a short review when you are both available?",
      "Too expensive: I understand. The first step is just confirming what you wanted to protect and what options may be available."
    ],
    guardrails: [
      "Do not promise approval, price, savings, or coverage.",
      "Use approved messaging and log consent/source blockers.",
      "A licensed human approves client-facing messages and recommendations.",
      "Ask for the appointment; do not try to solve the whole case by text."
    ],
    managerCoaching: [
      "Review outcome logs daily, not just sales.",
      "Coach agents on call blocks, speed-to-lead, and appointment setting.",
      "Reassign untouched hot leads after 24 hours.",
      "Celebrate logged activity and clean follow-through, not random busywork."
    ]
  };
}

function oldLeadRevivalSprint(store, { leadSpend = 600, ageMonths = 10, licensedAgent = true } = {}) {
  ensureWorkflowCollections(store);
  const callable = dialerQueue(store).queue;
  const targetLeads = callable.filter((lead) => /old|crm|vendor|facebook|meta|lead/i.test(`${lead.source} ${lead.status}`)).slice(0, 100);
  const leadsToWork = targetLeads.length || callable.length;
  const assumptions = { connectRate: 0.18, bookingRate: 0.35, showRate: 0.65, placementRate: 0.22, averageCommission: 900 };
  const connects = leadsToWork * assumptions.connectRate;
  const appointments = connects * assumptions.bookingRate;
  const shows = appointments * assumptions.showRate;
  const placedPolicies = shows * assumptions.placementRate;
  const projectedCommission = Math.round(placedPolicies * assumptions.averageCommission);
  const breakEvenPolicies = Math.ceil(Number(leadSpend || 0) / assumptions.averageCommission);
  return {
    generatedAt: now(),
    mode: licensedAgent ? "Licensed-agent revival sprint" : "Assistant prep mode - licensed agent required for client advice",
    leadSpend: Number(leadSpend || 0),
    ageMonths: Number(ageMonths || 0),
    leadsToWork,
    assumptions,
    forecast: { connects: Math.round(connects), appointments: Math.round(appointments), shows: Math.round(shows), placedPolicies: Number(placedPolicies.toFixed(1)), projectedCommission, breakEvenPolicies },
    sprint: [
      "Day 1: import the old leads, verify phone/email, tag consent/source, and suppress opt-outs.",
      "Days 2-4: call the top-scored 25 leads per day; log every outcome before moving to the next call.",
      "Days 5-7: run no-answer callback blocks and send only approved follow-up texts/emails.",
      "Week 2: focus on booked appointments, no-show recovery, policy applications, and referral asks."
    ],
    callBlock: [
      "Open with the original request, not a hard pitch.",
      "Ask whether protecting the family/mortgage/final expenses is still worth reviewing.",
      "If yes, book the shortest licensed review appointment while on the call.",
      "If no answer, trigger the approved no-answer follow-up and callback task."
    ],
    compliance: [
      "You are licensed, so the product can support your workflow, but it still must not auto-advise or auto-send without approval.",
      "Use permission-based language because the leads are 10 months old.",
      "Do not promise price, approval, savings, or coverage on the first revival call."
    ]
  };
}

function messagingDesk(store) {
  ensureWorkflowCollections(store);
  return {
    messages: store.messages,
    appointments: store.appointments,
    slots: store.appointmentSlots,
    complianceTeam: store.complianceTeam,
    suppressionCount: store.suppressionList.length,
    quietHours: quietHoursStatus(),
    twilio: twilioStatus(),
    metrics: {
      readyDrafts: store.messages.filter((item) => item.status === "Ready for licensed approval").length,
      sentInternal: store.messages.filter((item) => item.status === "Sent internally").length,
      inbound: store.messages.filter((item) => item.direction === "inbound").length,
      bookedAppointments: store.appointments.filter((item) => item.status === "Booked").length
    }
  };
}

function complianceCommandCenter(store) {
  ensureWorkflowCollections(store);
  const messages = store.messages || [];
  const riskyMessages = messages.filter((message) => ["high", "medium"].includes(message.complianceReview?.riskLevel));
  const consentNeedsReview = (store.consentLedger || []).filter((item) => item.status !== "Verified");
  return {
    generatedAt: now(),
    team: store.complianceTeam,
    readinessScore: Math.max(0, 100 - riskyMessages.length * 8 - consentNeedsReview.length * 5 - store.suppressionList.length * 2),
    liveMessagingStatus: "Blocked until SMS provider, opt-out automation, DNC suppression, quiet hours, consent ledger, and agency/legal approvals are complete.",
    controls: [
      { name: "Licensed human approval", status: "Active", owner: "Licensed producer" },
      { name: "Campaign approval by role", status: "Active", owner: "Manager + compliance reviewer" },
      { name: "Risky-claim detection", status: "Active", owner: "Compliance reviewer" },
      { name: "Consent ledger", status: consentNeedsReview.length ? "Needs cleanup" : "Ready", owner: "Ops" },
      { name: "Suppression/DNC list", status: "Demo mode", owner: "Legal/compliance" },
      { name: "Quiet hours", status: "Policy drafted", owner: "Legal/compliance" },
      { name: "Live SMS integration", status: "Blocked", owner: "Engineering + legal" }
    ],
    reviewQueues: { riskyMessages: riskyMessages.length, consentNeedsReview: consentNeedsReview.length, suppressionCount: store.suppressionList.length },
    nextLegalActions: [
      "Have outside counsel review TCPA, DNC, state insurance advertising, privacy, and record-retention rules before live SMS.",
      "Approve standard text templates per product line and lead source.",
      "Document opt-out handling, quiet-hours policy, consumer consent proof, and audit export format.",
      "Require agency owner signoff before turning on any live outbound provider."
    ]
  };
}

function roiActionPlan(store) {
  ensureWorkflowCollections(store);
  const leads = [...(store.leads || [])].sort((a, b) => Number(b.score || 0) - Number(a.score || 0));
  const hot = leads.filter((lead) => Number(lead.score || 0) >= 80);
  const noShows = leads.filter((lead) => /no-show/i.test(lead.status || ""));
  const consentBlocked = leads.filter((lead) => /pending|needs confirmation|review/i.test(lead.consent || ""));
  const appointments = store.appointments || [];
  const estimatedCommission = Math.round((hot.length * 0.12 + noShows.length * 0.18) * 900);
  return {
    generatedAt: now(),
    headline: "Highest-ROI actions for the next production block",
    estimatedCommissionOpportunity: estimatedCommission,
    ownerPriorities: [
      `Work ${Math.min(10, hot.length)} hot leads before any admin work.`,
      `Run no-show recovery on ${noShows.length} leads with two approved appointment windows.`,
      `Clear ${consentBlocked.length} consent/source blockers so compliant follow-up can start.`,
      `Confirm ${appointments.filter((item) => item.status === "Booked").length} booked appointments and create prep tasks.`
    ],
    agentInstructions: hot.slice(0, 5).map((lead) => ({ leadId: lead.id, leadName: lead.name, score: lead.score, action: lead.nextAction || "Call first, then send approved follow-up." })),
    ownerControls: ["Reassign untouched hot leads after 24 hours.", "Review blocked messages daily.", "Compare booked appointments and placed premium by lead source every Friday."],
    complianceNotes: ["ROI actions are operational recommendations, not insurance advice.", "Outbound messaging remains human-approved and audit-logged."]
  };
}

function taskFromStep({ store, lead, sequence, step, status = "Pending approval" }) {
  const task = {
    id: `task-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    leadId: lead.id,
    leadName: lead.name,
    sequenceId: sequence.id,
    playbookId: sequence.playbookId,
    channel: step.channel,
    title: `${step.channel}: ${step.action}`,
    dueDate: addDaysISO(step.day),
    status,
    approvalStatus: sequence.applianceStatus || sequence.approvalStatus,
    owner: lead.assignedAgent || "Unassigned",
    createdAt: now(),
    completedAt: null
  };
  store.tasks.push(task);
  return task;
}

function enrollLeadInSequence(store, lead, playbook, disposition) {
  ensureWorkflowCollections(store);
  const existing = store.activeSequences.find((sequence) => sequence.leadId === lead.id && sequence.playbookId === playbook.id && !/Completed|Cancelled/i.test(sequence.status));
  if (existing) {
    return { sequence: existing, task: store.tasks.find((task) => task.sequenceId === existing.id && task.status !== "Completed") || null, reused: true };
  }
  const sequence = {
    id: `seq-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    leadId: lead.id,
    leadName: lead.name,
    playbookId: playbook.id,
    playbookName: playbook.name,
    disposition,
    currentStepIndex: 0,
    nextDueDate: addDaysISO(playbook.sequence[0]?.day || 0),
    channel: playbook.sequence[0]?.channel || "Call",
    status: "Needs approval",
    approvalStatus: "Needs sequence approval",
    requiredApprovals: requiredSequenceApprovals(),
    completionHistory: [],
    createdAt: now(),
    updatedAt: now()
  };
  store.activeSequences.push(sequence);
  const task = taskFromStep({ store, lead, sequence, step: playbook.sequence[0] || { day: 0, channel: "Call", action: lead.nextAction }, status: "Pending approval" });
  return { sequence, task, reused: false };
}

function approveSequence(store, sequenceId, role, actor = "demo-approver") {
  ensureWorkflowCollections(store);
  const sequence = store.activeSequences.find((item) => item.id === sequenceId);
  if (!sequence) return null;
  const approval = sequence.requiredApprovals.find((item) => item.role === role);
  if (!approval) return { sequence, error: "Unknown approval role" };
  approval.approved = true;
  approval.approvedBy = actor;
  approval.approvedAt = now();
  sequence.updatedAt = now();
  const allApproved = sequence.requiredApprovals.every((item) => item.approved);
  sequence.approvalStatus = allApproved ? "Approved" : "Partially approved";
  sequence.status = allApproved ? "Active" : "Needs approval";
  store.tasks.filter((task) => task.sequenceId === sequence.id && task.status === "Pending approval").forEach((task) => {
    task.approvalStatus = sequence.approvalStatus;
    if (allApproved) task.status = "Due";
  });
  store.sequenceApprovals.push({ id: `approval-${Date.now()}`, sequenceId, role, actor, approvedAt: now(), allApproved });
  return { sequence, allApproved };
}

function completeSequenceTask(store, taskId, actor = "demo-user") {
  ensureWorkflowCollections(store);
  const task = store.tasks.find((item) => item.id === taskId);
  if (!task) return null;
  const sequence = store.activeSequences.find((item) => item.id === task.sequenceId);
  const lead = findLead(store, task.leadId);
  if (!sequence || !lead) return { task, error: "Missing sequence or lead" };
  task.status = "Completed";
  task.completedAt = now();
  sequence.completionHistory.push({ taskId: task.id, channel: task.channel, title: task.title, completedAt: task.completedAt, actor });
  sequence.currentStepIndex += 1;
  const playbook = campaignById(sequence.playbookId);
  const nextStep = playbook.sequence[sequence.currentStepIndex];
  if (nextStep) {
    sequence.nextDueDate = addDaysISO(nextStep.day);
    sequence.channel = nextStep.channel;
    const nextTask = taskFromStep({ store, lead, sequence, step: nextStep, status: sequence.status === "Active" ? "Due" : "Pending approval" });
    sequence.updatedAt = now();
    return { task, sequence, nextTask };
  }
  sequence.status = "Completed";
  sequence.nextDueDate = null;
  sequence.updatedAt = now();
  return { task, sequence, nextTask: null };
}

function workflowSummary(store) {
  ensureWorkflowCollections(store);
  return {
    activeSequences: store.activeSequences,
    tasks: store.tasks,
    approvals: store.sequenceApprovals,
    integrations: store.integrations,
    metrics: {
      sequencesNeedingApproval: store.activeSequences.filter((sequence) => sequence.status === "Needs approval").length,
      dueTasks: store.tasks.filter((task) => task.status === "Due").length,
      pendingApprovalTasks: store.tasks.filter((task) => task.status === "Pending approval").length,
      completedTasks: store.tasks.filter((task) => task.status === "Completed").length
    }
  };
}

function campaignById(id) {
  return campaignPlaybooks.find((playbook) => playbook.id === id) || campaignPlaybooks[0];
}

function campaignRecommendationForLead(lead, disposition = "") {
  const rule = dispositionRules[disposition];
  if (rule) return campaignById(rule.playbookId);
  const haystack = `${lead.status || ""} ${lead.product || ""} ${lead.notes || ""}`;
  if (/no-show/i.test(haystack)) return campaignById("no-show-recovery");
  if (/think|spouse|partner/i.test(haystack)) return campaignById("think-about-it");
  if (/issued|placed|application/i.test(haystack)) return campaignById("policy-delivery");
  return campaignById("speed-to-lead");
}

function previewCampaignForLead(lead, playbookId = "") {
  const playbook = playbookId ? campaignById(playbookId) : campaignRecommendationForLead(lead);
  return {
    lead: { id: lead.id, name: lead.name, status: lead.status, product: lead.product, source: lead.source },
    playbook,
    complianceChecks: [
      "Consent/source verified before activation.",
      "Licensed human approves outbound copy.",
      "DNC/opt-out suppression checked.",
      "Quiet hours and state rules configured before live sends."
    ],
    nextBestAction: playbook.sequence[0]?.action || lead.nextAction
  };
}

function applyDisposition(store, lead, disposition, actor = "demo-manager") {
  const rule = dispositionRules[disposition] || dispositionRules["No answer"];
  const previousStatus = lead.status;
  lead.status = rule.status;
  lead.score = Math.max(0, Math.min(100, Number(lead.score || 0) + rule.scoreDelta));
  lead.lastTouch = now().slice(0, 10);
  lead.nextAction = rule.nextAction;
  lead.dispositionHistory = lead.dispositionHistory || [];
  const playbook = campaignById(rule.playbookId);
  const event = { disposition, previousStatus, status: lead.status, playbookId: playbook.id, timestamp: now(), actor };
  lead.dispositionHistory.push(event);
  audit(store, "Disposition logged", lead, `${disposition}: ${rule.nextAction}`, actor);
  const enrollment = enrollLeadInSequence(store, lead, playbook, disposition);
  return { lead, disposition: event, playbook, campaignPreview: previewCampaignForLead(lead, playbook.id), sequence: enrollment.sequence, task: enrollment.task, workflow: workflowSummary(store) };
}

function parseDateValue(value) {
  const time = Date.parse(value || "");
  return Number.isNaN(time) ? null : time;
}

function daysSince(value) {
  const time = parseDateValue(value);
  if (!time) return 999;
  return Math.max(0, Math.floor((Date.now() - time) / 86_400_000));
}

function agentByAssignment(store, assignment) {
  const agents = store.agents || [];
  if (!assignment) return null;
  return agents.find((agent) => agent.id === assignment || agent.name === assignment) || null;
}

function leadEstimatedPremium(lead) {
  if (lead.annualPremium) return Number(lead.annualPremium || 0);
  if (/mortgage/i.test(`${lead.product} ${lead.source}`)) return 2200;
  if (/final expense|burial/i.test(`${lead.product} ${lead.notes}`)) return 1200;
  if (/iul|cash value/i.test(`${lead.product} ${lead.notes}`)) return 3200;
  return 1500;
}

function sourceSpendMap(store) {
  return Object.fromEntries((store.leadSources || []).map((source) => [source.name, Number(source.spend || 0)]));
}

function sourceRoiTable(store) {
  const spend = sourceSpendMap(store);
  return sourceAnalysis(store).map((source) => {
    const sourceLeads = (store.leads || []).filter((lead) => (lead.source || "Unknown") === source.source);
    const sourceSpend = spend[source.source] || Math.max(0, source.leads * 18);
    const apps = sourceLeads.filter((lead) => /Application|Policy issued|Policy placed/i.test(lead.status || "")).length;
    const placed = sourceLeads.filter((lead) => /Policy placed/i.test(lead.status || "")).length;
    const projectedPlacedPremium = sourceLeads.reduce((sum, lead) => {
      const probability = /Policy placed/i.test(lead.status || "") ? 1 : Number(lead.score || 0) >= 85 ? 0.28 : Number(lead.score || 0) >= 70 ? 0.16 : 0.07;
      return sum + leadEstimatedPremium(lead) * probability;
    }, 0);
    const roi = sourceSpend ? projectedPlacedPremium / sourceSpend : 0;
    const recommendation = roi >= 2.5 && source.blockedForReview === 0
      ? "Scale this source and protect speed-to-lead."
      : source.blockedForReview > Math.max(1, source.leads * 0.25)
        ? "Pause scaling until consent/source documentation is cleaned."
        : roi < 1
          ? "Do not buy more until scripts, targeting, or vendor quality improves."
          : "Keep testing with tighter agent follow-up and appointment recovery.";
    return {
      source: source.source,
      spend: Math.round(sourceSpend),
      leads: source.leads,
      contacted: sourceLeads.filter((lead) => /contact|approved|appointment|policy/i.test(`${lead.status} ${lead.lastTouch}`)).length,
      appointments: source.appointmentOrPlaced,
      applications: apps,
      placedPolicies: placed,
      projectedPlacedPremium: Math.round(projectedPlacedPremium),
      roi: Number(roi.toFixed(2)),
      recommendation
    };
  }).sort((a, b) => b.roi - a.roi);
}

function rescueQueue(store) {
  const agents = store.agents || [];
  return (store.leads || [])
    .filter((lead) => {
      const staleDays = daysSince(lead.lastTouch);
      const highIntent = Number(lead.score || 0) >= 78 || /No-show|Hot/i.test(lead.status || "");
      const notDone = !/Appointment set|Policy placed|Do not contact/i.test(lead.status || "");
      return highIntent && notDone && staleDays >= 3;
    })
    .map((lead) => {
      const assigned = agentByAssignment(store, lead.assignedAgent) || agents[0] || { id: "unassigned", name: "Unassigned" };
      const rescueReason = /No-show/i.test(lead.status || "")
        ? "No-show with prior appointment intent needs manager rescue."
        : daysSince(lead.lastTouch) >= 7
          ? "Hot lead has gone untouched for a week or more."
          : "High-score lead is outside the speed-to-lead window.";
      return {
        leadId: lead.id,
        leadName: lead.name,
        product: lead.product,
        source: lead.source,
        score: lead.score,
        status: lead.status,
        assignedAgentId: assigned.id,
        assignedAgent: assigned.name,
        daysUntouched: daysSince(lead.lastTouch),
        estimatedPremium: Math.round(leadEstimatedPremium(lead)),
        rescueReason,
        recommendedAction: "Escalate today: agent call block first, then reassign if no action is logged."
      };
    })
    .sort((a, b) => (b.score + b.daysUntouched) - (a.score + a.daysUntouched));
}

function ownerControlTower(store) {
  const agents = store.agents || [];
  const sources = sourceRoiTable(store);
  const rescue = rescueQueue(store);
  const weeklyReport = ownerReport(store, "weekly");
  const alerts = [
    ...rescue.slice(0, 3).map((item) => ({ severity: "high", message: `${item.leadName} is a ${item.score}-score ${item.status.toLowerCase()} lead untouched for ${item.daysUntouched} days.` })),
    ...sources.filter((source) => source.roi < 1).slice(0, 2).map((source) => ({ severity: "medium", message: `${source.source} is under 1.0x projected ROI; review spend before buying more.` })),
    ...sources.filter((source) => /consent/i.test(source.recommendation)).slice(0, 2).map((source) => ({ severity: "medium", message: `${source.source} has consent/source cleanup risk before campaign activation.` }))
  ];
  const agentControls = agents.map((agent) => {
    const assignedRescue = rescue.filter((item) => item.assignedAgentId === agent.id || item.assignedAgent === agent.name);
    const activityScore = Math.min(100, Math.round(Number(agent.appointments || 0) * 2.2 + Number(agent.draftsApproved || 0) * 0.25 + Number(agent.noShowsRecovered || 0) * 3));
    return {
      id: agent.id,
      name: agent.name,
      upline: agent.upline,
      status: agent.status,
      activityScore,
      rescueCount: assignedRescue.length,
      rescuePremiumAtRisk: assignedRescue.reduce((sum, item) => sum + item.estimatedPremium, 0),
      managerAction: assignedRescue.length
        ? "Review rescue queue and require same-day touch or reassign."
        : activityScore < 60
          ? "Set a protected call block and inspect daily closeout."
          : "Keep current play active and use as a benchmark."
    };
  }).sort((a, b) => b.rescuePremiumAtRisk - a.rescuePremiumAtRisk || a.activityScore - b.activityScore);
  return {
    generatedAt: now(),
    ownerSummary: {
      projectedWeeklyPremium: metrics(store).agencyProjectedPremium,
      premiumTarget: Number(store.agency?.weeklyPremiumTarget || 0),
      rescueLeads: rescue.length,
      rescuePremiumAtRisk: rescue.reduce((sum, item) => sum + item.estimatedPremium, 0),
      sourcesUnderReview: sources.filter((source) => source.roi < 1 || /Pause|consent/i.test(source.recommendation)).length,
      activeAgents: agents.length
    },
    alerts,
    sourceRoi: sources,
    rescueQueue: rescue,
    agentControls,
    dailyReport: ownerReport(store, "daily"),
    weeklyReport
  };
}

function ownerReport(store, cadence = "daily") {
  const rescue = rescueQueue(store);
  const sources = sourceRoiTable(store);
  const agents = store.agents || [];
  const topAgent = [...agents].sort((a, b) => Number(b.projectedPremium || 0) - Number(a.projectedPremium || 0))[0];
  return {
    cadence,
    generatedAt: now(),
    headline: cadence === "weekly"
      ? "Weekly owner report: protect premium by rescuing untouched hot leads and cutting weak sources."
      : "Daily owner report: work rescue queue before buying more leads.",
    wins: [
      topAgent ? `${topAgent.name} leads projected premium at ${Math.round(Number(topAgent.placementRate || 0) * 100)}% placement.` : "No agent data loaded yet.",
      `${sources.filter((source) => source.roi >= 2).length} lead sources are projected above 2.0x ROI.`,
      `${rescue.length} high-intent leads are available for rescue control.`
    ],
    risks: [
      rescue.length ? `${rescue.length} high-intent leads need same-day touch or reassignment.` : "No high-intent stale leads currently flagged.",
      `${sources.filter((source) => source.roi < 1).length} sources are projected below 1.0x ROI.`,
      "Compliance status must remain approved before any outbound campaign activation."
    ],
    nextActions: [
      "Run the agent rescue queue before admin work.",
      "Pause or reduce spend on sources below 1.0x projected ROI.",
      "Require managers to close the day with touched, reassigned, or documented rescue leads.",
      "Use the weekly report to decide which source to scale, pause, or coach."
    ]
  };
}

function enterpriseSnapshot(store) {
  const agents = store.agents || [];
  const campaigns = store.campaigns || [];
  const totals = metrics(store);
  const weeklyPremiumTarget = Number(store.agency?.weeklyPremiumTarget || 1);
  const appointmentTarget = Number(store.agency?.appointmentTarget || 1);
  const leaderboard = [...agents].sort((a, b) => Number(b.projectedPremium || 0) - Number(a.projectedPremium || 0));
  return {
    agency: store.agency,
    metrics: {
      ...totals,
      premiumTargetProgress: totals.agencyProjectedPremium / weeklyPremiumTarget,
      appointmentTargetProgress: totals.agencyAppointments / appointmentTarget
    },
    agents,
    campaigns,
    leaderboard,
    adoptionRisks: [
      "Agents with low activity need daily hot-lead call blocks.",
      "Campaigns with consent review status must not activate outbound sending.",
      "Placement coaching should focus on agents below target placement rate."
    ]
  };
}


function gradeFor(score) {
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  return "D";
}

function scoreLead(lead) {
  let score = 45;
  const positiveSignals = [];
  const negativeSignals = [];
  const text = `${lead.product || ""} ${lead.source || ""} ${lead.notes || ""} ${lead.status || ""}`.toLowerCase();
  const consent = String(lead.consent || "").toLowerCase();
  if (/no-show|appointment/.test(text)) { score += 18; positiveSignals.push("Prior appointment/no-show intent"); }
  if (/mortgage|homeowner|home/.test(text)) { score += 14; positiveSignals.push("Mortgage/homeowner protection context"); }
  if (/final expense|burial|spouse|family|kids/.test(text)) { score += 12; positiveSignals.push("Family/final-expense context"); }
  if (/referral/.test(text)) { score += 12; positiveSignals.push("Referral or warm trust source"); }
  if (/opened|clicked|reply|engagement/.test(text)) { score += 10; positiveSignals.push("Engagement signal present"); }
  if (/recorded|confirmed|opt-in/.test(consent)) { score += 8; positiveSignals.push("Consent/source appears verified"); }
  if (/pending|needs confirmation|unclear|missing/.test(consent)) { score -= 28; negativeSignals.push("Consent/source needs review before activation"); }
  if (!lead.phone && !lead.email) { score -= 20; negativeSignals.push("Missing phone/email contact path"); }
  if (/old crm|older than|stale/.test(text)) { score -= 4; negativeSignals.push("Older/stale lead requires reactivation angle"); }
  score = Math.max(0, Math.min(100, score));
  const bucket = /no-show/i.test(text) ? "No-show recovery"
    : /mortgage|homeowner|home/.test(text) ? "Mortgage protection revival"
    : /final expense|burial|spouse|family/.test(text) ? "Final expense family context"
    : /referral/.test(text) ? "Referral conversion"
    : "Soft reactivation";
  const recommendedAction = leadToolRecommendation({ ...lead, score, conversionBucket: bucket });
  return { score, grade: gradeFor(score), conversionBucket: bucket, positiveSignals, negativeSignals, recommendedAction, blockers: negativeSignals.filter((signal) => /consent|Missing/.test(signal)) };
}

function applyScore(lead) {
  const scored = scoreLead(lead);
  lead.score = scored.score;
  lead.grade = scored.grade;
  lead.conversionBucket = scored.conversionBucket;
  lead.scoreExplanation = scored;
  lead.nextAction = scored.recommendedAction;
  return scored;
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];
    if (char === '"' && quoted && next === '"') { value += '"'; i += 1; continue; }
    if (char === '"') { quoted = !quoted; continue; }
    if (char === ',' && !quoted) { row.push(value.trim()); value = ""; continue; }
    if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') i += 1;
      row.push(value.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      value = "";
      continue;
    }
    value += char;
  }
  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function normalizeImportedLead(record, index) {
  const lead = {
    id: `lead-import-${Date.now()}-${index}`,
    name: record.name || record.full_name || record.fullName || "Unknown Lead",
    phone: record.phone || "",
    email: record.email || "",
    state: record.state || record.st || "",
    source: record.source || record.lead_source || record.leadSource || "CSV import",
    product: record.product || record.product_interest || record.productInterest || "Life insurance review",
    status: record.status || "Imported",
    score: 0,
    lastTouch: record.last_touch || record.lastTouch || record.last_contact || "",
    notes: record.notes || record.note || "",
    consent: record.consent || record.consent_status || record.consentStatus || "Needs source review",
    assignedAgent: record.assigned_agent || record.assignedAgent || record.agent || "Unassigned"
  };
  applyScore(lead);
  return lead;
}

function importPreview(csvText) {
  const rows = parseCSV(csvText || "");
  if (rows.length < 2) return { headers: [], preview: [], leads: [], summary: { totalRows: 0, validLeads: 0, blockedForReview: 0, missingContact: 0 } };
  const headers = rows[0].map((h) => h.trim());
  const records = rows.slice(1).map((cells) => Object.fromEntries(headers.map((header, i) => [header, cells[i] || ""])));
  const leads = records.map(normalizeImportedLead);
  return { headers, preview: leads.slice(0, 10), leads, summary: { totalRows: leads.length, validLeads: leads.filter((lead) => lead.name && (lead.phone || lead.email)).length, blockedForReview: leads.filter((lead) => lead.scoreExplanation?.blockers?.length).length, missingContact: leads.filter((lead) => !lead.phone && !lead.email).length } };
}

function pilotReport(store) {
  const leads = store.leads || [];
  const auditEvents = store.auditEvents || [];
  const agents = store.agents || [];
  const campaigns = store.campaigns || [];
  return { generatedAt: now(), summary: { leadsImported: leads.length, hotLeads: leads.filter((lead) => Number(lead.score || 0) >= 80).length, blockedForConsentReview: leads.filter((lead) => /pending|needs confirmation|review/i.test(lead.consent || "")).length, draftsApproved: auditEvents.filter((event) => event.action === "Draft approved").length, appointmentsSet: leads.filter((lead) => lead.status === "Appointment set").length, projectedPremium: metrics(store).agencyProjectedPremium, activeAgents: agents.length, activeCampaigns: campaigns.length }, topAgents: [...agents].sort((a,b) => Number(b.projectedPremium||0)-Number(a.projectedPremium||0)).slice(0,5), bestCampaigns: [...campaigns].sort((a,b) => Number(b.projectedPremium||0)-Number(a.projectedPremium||0)).slice(0,5), complianceFlags: campaigns.filter((campaign) => /review|required/i.test(campaign.complianceStatus || "")) };
}

function groupBy(items, keyFn) {
  return items.reduce((acc, item) => {
    const key = keyFn(item) || "Unknown";
    acc[key] = acc[key] || [];
    acc[key].push(item);
    return acc;
  }, {});
}

function sourceAnalysis(store) {
  const leads = store.leads || [];
  return Object.entries(groupBy(leads, (lead) => lead.source)).map(([source, sourceLeads]) => {
    const avgScore = sourceLeads.reduce((sum, lead) => sum + Number(lead.score || 0), 0) / Math.max(1, sourceLeads.length);
    const blocked = sourceLeads.filter((lead) => /pending|needs confirmation|review/i.test(lead.consent || "")).length;
    const appointments = sourceLeads.filter((lead) => /Appointment|Policy placed/i.test(lead.status || "")).length;
    return {
      source,
      leads: sourceLeads.length,
      averageScore: Math.round(avgScore),
      blockedForReview: blocked,
      appointmentOrPlaced: appointments,
      recommendation: blocked > sourceLeads.length * 0.25
        ? "Clean consent/source documentation before activation."
        : avgScore >= 75
          ? "Prioritize this source in hot-lead call blocks."
          : "Use low-pressure nurture and test a better opener."
    };
  }).sort((a, b) => b.averageScore - a.averageScore);
}

function agentSuccessPlan(store, agentId = "") {
  const agents = store.agents || [];
  const agent = agents.find((item) => item.id === agentId) || agents[0] || { name: "Agent", hotLeads: 0, appointments: 0, noShowsRecovered: 0, projectedPremium: 0, placementRate: 0 };
  const placementRate = Number(agent.placementRate || 0);
  const activityScore = Math.min(100, Math.round((agent.hotLeads || 0) * 0.8 + (agent.appointments || 0) * 2 + (agent.noShowsRecovered || 0) * 3));
  const focus = placementRate < 0.6 ? "Placement coaching" : activityScore < 70 ? "Daily activity lift" : "Scale winning campaigns";
  return {
    agent,
    activityScore,
    focus,
    today: [
      "Call top 10 hot leads before admin work.",
      "Run one no-show recovery block.",
      "Approve safe drafts only after consent/source review.",
      "Book the next licensed review instead of pitching by text."
    ],
    coaching: [
      placementRate < 0.6 ? "Review call recordings or notes for needs discovery and application completion gaps." : "Use current placement performance as a benchmark for newer agents.",
      (agent.noShowsRecovered || 0) < 5 ? "Add a dedicated no-show recovery hour." : "Keep no-show recovery play active.",
      "Ask for referrals after positive calls and placed policies."
    ],
    managerNote: `${agent.name} should focus on ${focus.toLowerCase()} this week.`
  };
}

function fullEnterpriseReport(store) {
  const leads = store.leads || [];
  const agents = store.agents || [];
  const campaigns = store.campaigns || [];
  const auditEvents = store.auditEvents || [];
  const totals = metrics(store);
  const hotLeads = leads.filter((lead) => Number(lead.score || 0) >= 80);
  const blocked = leads.filter((lead) => /pending|needs confirmation|review/i.test(lead.consent || ""));
  const policyPlaced = leads.filter((lead) => /Policy placed/i.test(lead.status || ""));
  const annualPremium = leads.reduce((sum, lead) => sum + Number(lead.annualPremium || 0), 0);
  const sources = sourceAnalysis(store);
  const topAgents = [...agents].sort((a, b) => Number(b.projectedPremium || 0) - Number(a.projectedPremium || 0)).slice(0, 5);
  const stuckAgents = agents.filter((agent) => Number(agent.placementRate || 0) < 0.6 || Number(agent.appointments || 0) < 10);
  return {
    generatedAt: now(),
    executiveSummary: {
      headline: "Revenue Atlas AI is measuring old-lead opportunity, agent activity, compliance blockers, and production lift in one operating layer.",
      projectedWeeklyPremium: totals.agencyProjectedPremium,
      trackedAnnualPremium: annualPremium,
      hotLeadOpportunity: hotLeads.length,
      consentReviewBacklog: blocked.length,
      activeAgents: agents.length,
      activeCampaigns: campaigns.length,
      policiesPlaced: policyPlaced.length
    },
    conversionFunnel: {
      totalLeads: leads.length,
      hotLeads: hotLeads.length,
      approvedDrafts: auditEvents.filter((event) => event.action === "Draft approved").length,
      appointmentsSet: leads.filter((lead) => /Appointment set|Policy placed/i.test(lead.status || "")).length,
      policiesPlaced: policyPlaced.length
    },
    sourceAnalysis: sources,
    campaignAnalysis: campaigns.map((campaign) => ({
      name: campaign.name,
      segment: campaign.segment,
      leads: campaign.leads,
      projectedPremium: campaign.projectedPremium,
      replyRate: campaign.replyRate,
      bookingRate: campaign.bookingRate,
      complianceStatus: campaign.complianceStatus,
      recommendation: /review|Draft/i.test(`${campaign.complianceStatus} ${campaign.status}`) ? "Route through approval center before activation." : "Keep active and compare booked appointments by source."
    })),
    agentCoaching: agents.map((agent) => agentSuccessPlan(store, agent.id)),
    leadershipActions: [
      "Start each day with the hot-lead leaderboard and no-show recovery queue.",
      "Require source/consent cleanup before any outbound activation.",
      "Coach low-placement agents from the agent success plan instead of giving them more leads.",
      "Use the pilot report weekly to show premium, appointments, approvals, and compliance blockers."
    ],
    complianceSummary: {
      blockedLeads: blocked.length,
      approvalEvents: auditEvents.filter((event) => /approved|approval/i.test(event.action)).length,
      warning: "This report is operational analysis, not legal, financial, tax, mortgage, or insurance advice."
    }
  };
}


function priorityLeads(store, limit = 10) {
  return [...(store.leads || [])]
    .filter((lead) => !/Policy placed|Do not contact/i.test(lead.status || ""))
    .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))
    .slice(0, limit);
}

function dailyMoneyMap(store) {
  const leads = store.leads || [];
  const agents = store.agents || [];
  const hot = priorityLeads(store, 10);
  const noShows = leads.filter((lead) => /no-show/i.test(`${lead.status} ${lead.notes}`)).slice(0, 5);
  const needsApproval = leads.filter((lead) => /Needs approval|pending|review|needs confirmation/i.test(`${lead.status} ${lead.consent}`)).slice(0, 5);
  const placed = leads.filter((lead) => /Policy placed/i.test(lead.status || ""));
  const averageCommission = placed.length
    ? placed.reduce((sum, lead) => sum + Number(lead.commissionEstimate || 0), 0) / placed.length
    : 900;
  const targetAppointments = Math.max(8, Math.ceil((store.agency?.appointmentTarget || 180) / Math.max(1, agents.length || 10) / 5));
  const bookingRate = 0.35;
  const conversationsNeeded = Math.ceil(targetAppointments / bookingRate);
  return {
    generatedAt: now(),
    headline: "Start with the money, not the CRM.",
    todayScore: Math.min(100, Math.round(hot.length * 7 + noShows.length * 5 - needsApproval.length * 3)),
    moneyPriorities: [
      ...hot.slice(0, 4).map((lead) => ({ leadId: lead.id, name: lead.name, priority: "Hot lead call", reason: lead.conversionBucket || lead.nextAction, action: lead.nextAction })),
      ...noShows.slice(0, 3).map((lead) => ({ leadId: lead.id, name: lead.name, priority: "No-show recovery", reason: "Already agreed to talk once", action: "Offer two reschedule windows and log outcome." })),
      ...needsApproval.slice(0, 3).map((lead) => ({ leadId: lead.id, name: lead.name, priority: "Consent/source cleanup", reason: lead.consent, action: "Verify source before outbound activation." }))
    ].slice(0, 10),
    productionMath: {
      targetAppointments,
      conversationsNeeded,
      suggestedCalls: Math.ceil(conversationsNeeded * 2.5),
      averageCommission: Math.round(averageCommission),
      estimatedCommissionAtTarget: Math.round(targetAppointments * 0.2 * averageCommission)
    },
    callBlocks: [
      "8:30-10:00 · top-score hot leads and recent inquiries",
      "10:15-11:00 · no-show recovery with two time options",
      "1:00-2:00 · consent-cleared old lead revival",
      "3:30-4:00 · policy delivery, pending requirements, referral asks"
    ],
    managerCoaching: agents.map((agent) => ({
      agentId: agent.id,
      name: agent.name,
      focus: Number(agent.placementRate || 0) < 0.6 ? "Placement and application completion" : Number(agent.hotLeads || 0) < 20 ? "Activity lift" : "Scale hot-lead blocks",
      action: Number(agent.placementRate || 0) < 0.6 ? "Review pending/app notes before assigning more leads." : "Protect the morning call block and track appointments."
    })),
    disclaimer: "Operational coaching only. Licensed agents and agency leadership remain responsible for advice, approvals, and compliance."
  };
}

function underwritingNavigator({ lead = null, intake = {} } = {}) {
  const text = `${lead?.notes || ""} ${lead?.product || ""} ${JSON.stringify(intake)}`.toLowerCase();
  const concerns = [];
  if (/diabetes|a1c|insulin/.test(text)) concerns.push("Diabetes/A1C history: collect diagnosis date, A1C, medications, complications, and doctor follow-up.");
  if (/tobacco|nicotine|smok/.test(text)) concerns.push("Tobacco/nicotine: confirm product, frequency, quit date, and carrier-specific classification rules.");
  if (/dui|driving|ticket|license/.test(text)) concerns.push("Driving history: document dates, violations, license status, and any court requirements.");
  if (/cancer|heart|stroke|copd|kidney/.test(text)) concerns.push("Major health history: collect dates, treatment, current status, doctors, and records that may be requested.");
  if (/declin|postpone|rated/.test(text)) concerns.push("Prior adverse decision: collect carrier, date, stated reason, and what changed since then.");
  if (!concerns.length) concerns.push("No major red flag detected from available notes; complete full field-underwriting intake before application.");
  return {
    lead: lead ? { id: lead.id, name: lead.name, product: lead.product } : null,
    fitSummary: concerns.length > 1 ? "Needs field-underwriting cleanup before application." : "Proceed with full intake and carrier/product fit review.",
    concerns,
    questionsToAsk: [
      "What medications are you currently taking, and what are they for?",
      "Any hospitalizations, surgeries, or specialist visits in the last 5 years?",
      "Any tobacco, nicotine, marijuana, or vaping use?",
      "Have you ever been declined, rated, or postponed for coverage?",
      "What monthly budget range feels comfortable if coverage is available?"
    ],
    documentsToCollect: ["Medication list", "Primary doctor name", "Recent labs if available", "Prior policy or decline notes", "Beneficiary and banking/payment readiness"],
    safePositioning: "We are collecting details to see what options may be available; final underwriting and approval belong to the carrier.",
    blockedPhrases: ["guaranteed approval", "no health questions for everyone", "best/cheapest rate", "you will qualify"]
  };
}

function protectionBlueprint({ lead = null, household = {} } = {}) {
  const mortgage = numeric(household.mortgageBalance, 250000);
  const income = numeric(household.annualIncome, 75000);
  const years = numeric(household.incomeYears, 5);
  const finalExpense = numeric(household.finalExpense, 20000);
  const debt = numeric(household.debt, 15000);
  const existing = numeric(household.existingCoverage, 100000);
  const targetNeed = Math.max(0, mortgage + income * years + finalExpense + debt - existing);
  return {
    lead: lead ? { id: lead.id, name: lead.name, product: lead.product } : null,
    householdInputs: { mortgage, income, years, finalExpense, debt, existing },
    estimatedProtectionGap: targetNeed,
    blueprint: [
      { category: "Home protection", amount: mortgage, reason: "Mortgage or housing obligation to confirm with client." },
      { category: "Income replacement", amount: income * years, reason: `${years} years of income support planning assumption.` },
      { category: "Final expenses", amount: finalExpense, reason: "Planning estimate for burial/final-expense conversation." },
      { category: "Debt cleanup", amount: debt, reason: "Known debt that could burden survivors." }
    ],
    callFlow: [
      "Confirm family, mortgage, income, debt, existing coverage, and budget comfort.",
      "Show the gap as a planning estimate, not a recommendation or quote.",
      "Ask which obligation matters most to protect first.",
      "Move to licensed product review only after facts are confirmed."
    ],
    clientSummary: `Based on the planning assumptions entered, there may be a ${formatMoney(targetNeed)} protection gap to review with a licensed agent.`,
    disclaimer: "Planning estimate only; not a quote, recommendation, legal/tax advice, underwriting result, or final needs analysis."
  };
}

function placementCommandCenter(store) {
  const leads = store.leads || [];
  const activeApps = leads.filter((lead) => /Appointment set|Application submitted|Policy issued|Policy placed/i.test(lead.status || ""));
  const syntheticPending = activeApps.map((lead, index) => ({
    leadId: lead.id,
    name: lead.name,
    carrier: lead.carrier || ["Mutual Demo", "Family Secure", "Atlas Life"][index % 3],
    product: lead.product,
    status: /Policy placed/i.test(lead.status || "") ? "Placed" : index % 3 === 0 ? "Missing requirements" : index % 3 === 1 ? "Policy delivery" : "Underwriting review",
    annualPremium: Number(lead.annualPremium || 1200 + index * 180),
    commissionEstimate: Number(lead.commissionEstimate || 900 + index * 120),
    nextAction: /Policy placed/i.test(lead.status || "") ? "Schedule persistency check-in and referral ask." : index % 3 === 0 ? "Collect missing requirements/labs/payment details." : index % 3 === 1 ? "Deliver policy and confirm payment/banking." : "Check underwriting status and update client."
  }));
  const atRisk = syntheticPending.filter((item) => /Missing|delivery/i.test(item.status));
  return {
    generatedAt: now(),
    summary: {
      activeApplications: syntheticPending.length,
      atRiskPlacements: atRisk.length,
      projectedAnnualPremium: syntheticPending.reduce((sum, item) => sum + item.annualPremium, 0),
      commissionAtRisk: atRisk.reduce((sum, item) => sum + item.commissionEstimate, 0)
    },
    pending: syntheticPending,
    alerts: atRisk.map((item) => `${item.name}: ${item.nextAction}`),
    persistencyPlays: [
      "Policy delivery call within 24 hours of issue.",
      "Payment confirmation and beneficiary verification.",
      "30-day check-in to reduce early lapse/chargeback risk.",
      "Referral ask after successful delivery."
    ]
  };
}

function salesCoach({ lead = null, notes = "" } = {}) {
  const context = `${lead?.notes || ""} ${lead?.product || ""} ${notes}`.toLowerCase();
  const objection = /expensive|cost|afford|price/.test(context) ? "Price concern"
    : /work|job|employer/.test(context) ? "Has work coverage"
    : /think|spouse|wife|husband|partner/.test(context) ? "Needs spouse/think-it-over"
    : /trust|scam|insurance companies/.test(context) ? "Trust concern"
    : "General protection conversation";
  const responses = {
    "Price concern": "I understand. Before we talk numbers, can I ask which part matters most to protect first: mortgage, income, or final expenses?",
    "Has work coverage": "That may be helpful. Do you know if it stays with you if the job changes, and whether the amount matches your current family needs?",
    "Needs spouse/think-it-over": "That makes sense. Would it be useful to schedule a short review with both of you so the same information is heard at the same time?",
    "Trust concern": "I hear you. My goal is not pressure; it is to confirm the information you requested and help you compare options with a licensed review.",
    "General protection conversation": "What changed that made you request the information, and what would you want protected first if something happened?"
  };
  return {
    lead: lead ? { id: lead.id, name: lead.name, product: lead.product, status: lead.status } : null,
    detectedObjection: objection,
    callObjective: lead ? `Move ${lead.name} to a clear next step without pitching by text.` : "Create a clear next step without pressure.",
    opener: lead ? `Hi ${lead.name.split(" ")[0]}, quick follow-up on the ${lead.product.toLowerCase()} information you requested.` : "Quick follow-up on the life insurance information you requested.",
    responseIdeas: [responses[objection]],
    questions: [
      "What made you request the information originally?",
      "Who would be financially affected if something happened?",
      "What coverage do you already have, and when was it last reviewed?",
      "What monthly budget would feel comfortable if options are available?"
    ],
    afterCallActions: ["Log disposition", "Schedule next appointment or close-out", "Send approved recap", "If positive, ask for referral after value is delivered"],
    complianceNotes: ["Do not promise approval, savings, or specific premiums.", "Use approved materials for product details.", "Licensed human remains responsible for recommendations and final communication."]
      activeAgents: agents.length,
      activeCampaigns: campaigns.length,
      policiesPlaced: policyPlaced.length
    },
    conversionFunnel: {
      totalLeads: leads.length,
      hotLeads: hotLeads.length,
      approvedDrafts: auditEvents.filter((event) => event.action === "Draft approved").length,
      appointmentsSet: leads.filter((lead) => /Appointment set|Policy placed/i.test(lead.status || "")).length,
      policiesPlaced: policyPlaced.length
    },
    sourceAnalysis: sources,
    campaignAnalysis: campaigns.map((campaign) => ({
      name: campaign.name,
      segment: campaign.segment,
      leads: campaign.leads,
      projectedPremium: campaign.projectedPremium,
      replyRate: campaign.replyRate,
      bookingRate: campaign.bookingRate,
      complianceStatus: campaign.complianceStatus,
      recommendation: /review|Draft/i.test(`${campaign.complianceStatus} ${campaign.status}`) ? "Route through approval center before activation." : "Keep active and compare booked appointments by source."
    })),
    agentCoaching: agents.map((agent) => agentSuccessPlan(store, agent.id)),
    leadershipActions: [
      "Start each day with the hot-lead leaderboard and no-show recovery queue.",
      "Require source/consent cleanup before any outbound activation.",
      "Coach low-placement agents from the agent success plan instead of giving them more leads.",
      "Use the pilot report weekly to show premium, appointments, approvals, and compliance blockers."
    ],
    complianceSummary: {
      blockedLeads: blocked.length,
      approvalEvents: auditEvents.filter((event) => /approved|approval/i.test(event.action)).length,
      warning: "This report is operational analysis, not legal, financial, tax, mortgage, or insurance advice."
    }
  };
}


function numeric(value, fallback = 0) {
  const number = Number(String(value ?? "").replace(/[$,%\s,]/g, ""));
  return Number.isFinite(number) ? number : fallback;
}

function labeledNumber(text, labels, fallback = 0) {
  const source = String(text || "");
  const labelPattern = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const after = new RegExp(`(?:${labelPattern})[^0-9$%]{0,30}([$]?[0-9][0-9,.]*)(%)?`, "i").exec(source);
  if (after) return numeric(after[1], fallback);
  const before = new RegExp(`([$]?[0-9][0-9,.]*)(%)?[^0-9$%]{0,30}(?:${labelPattern})`, "i").exec(source);
  if (before) return numeric(before[1], fallback);
  return fallback;
}

function rate(value, fallback = 0) {
  const parsed = numeric(value, fallback);
  return Math.max(0, parsed) / 100;
}

function calculatorAssist({ question = "", inputs = {}, lead = null } = {}) {
  const q = String(question || "");
  const lower = q.toLowerCase();
  const coverageInputs = {
    mortgageBalance: numeric(inputs.mortgageBalance, labeledNumber(q, ["mortgage", "mortgage balance", "home loan"], 250000)),
    incomeReplacement: numeric(inputs.incomeReplacement, labeledNumber(q, ["income", "income replacement"], 150000)),
    finalExpense: numeric(inputs.finalExpense, labeledNumber(q, ["final expense", "burial", "funeral"], 20000)),
    existingCoverage: numeric(inputs.existingCoverage, labeledNumber(q, ["existing coverage", "current coverage", "already have"], 100000))
  };
  const roiInputs = {
    oldLeads: numeric(inputs.oldLeads, labeledNumber(q, ["old leads", "leads", "stale leads"], 500)),
    replyRate: numeric(inputs.replyRate, labeledNumber(q, ["reply", "response", "reply rate"], 8)),
    bookingRate: numeric(inputs.bookingRate, labeledNumber(q, ["booking", "book", "appointment"], 35)),
    closeRate: numeric(inputs.closeRate, labeledNumber(q, ["close", "placement", "sell", "issue"], 20)),
    averageCommission: numeric(inputs.averageCommission, labeledNumber(q, ["average commission", "avg commission", "commission"], 900))
  };
  const coverageGap = Math.max(0, coverageInputs.mortgageBalance + coverageInputs.incomeReplacement + coverageInputs.finalExpense - coverageInputs.existingCoverage);
  const replies = roiInputs.oldLeads * rate(roiInputs.replyRate);
  const appointments = replies * rate(roiInputs.bookingRate);
  const placedPolicies = appointments * rate(roiInputs.closeRate);
  const commissionOpportunity = placedPolicies * roiInputs.averageCommission;
  const targetAppointments = numeric(inputs.targetAppointments, labeledNumber(q, ["target appointments", "appointments needed", "appointments"], 10));
  const conversationsNeeded = rate(roiInputs.bookingRate) > 0 ? targetAppointments / rate(roiInputs.bookingRate) : 0;
  const intent = /coverage|mortgage|income|burial|funeral|need|gap/.test(lower) ? "coverage-gap"
    : /appointment|calls|activity|dial|talk/.test(lower) ? "activity-target"
    : "lead-revival-roi";
  const leadContext = lead ? `${lead.name} (${lead.product}, score ${lead.score})` : "the active life-insurance book";
  const base = {
    generatedAt: now(),
    intent,
    leadContext,
    inputs: { ...coverageInputs, ...roiInputs, targetAppointments },
    complianceNotes: [
      "Use this as planning math only; it is not a policy illustration, quote, recommendation, underwriting statement, or legal advice.",
      "A licensed producer must verify client facts, carrier rules, state requirements, consent, and suitability before any recommendation or outbound message.",
      "Do not promise approval, savings, guaranteed benefits, or specific premium without carrier-approved materials."
    ]
  };
  if (intent === "coverage-gap") {
    return {
      ...base,
      answer: `Estimated planning gap: ${formatMoney(coverageGap)} before a licensed needs analysis.`,
      calculation: [
        `Mortgage balance ${formatMoney(coverageInputs.mortgageBalance)}`,
        `+ income replacement ${formatMoney(coverageInputs.incomeReplacement)}`,
        `+ final expense ${formatMoney(coverageInputs.finalExpense)}`,
        `- existing coverage ${formatMoney(coverageInputs.existingCoverage)}`,
        `= ${formatMoney(coverageGap)} planning gap`
      ],
      nextActions: [
        "Ask permission to confirm mortgage balance, income replacement goal, final expense goal, debts, and existing coverage.",
        "Move the prospect to a licensed review instead of pitching a face amount in chat.",
        "Log assumptions so the manager can audit how the number was produced."
      ]
    };
  }
  if (intent === "activity-target") {
    return {
      ...base,
      answer: `To target ${Math.round(targetAppointments)} appointments at a ${roiInputs.bookingRate}% booking rate, plan for about ${Math.ceil(conversationsNeeded)} qualified conversations.`,
      calculation: [
        `${Math.round(targetAppointments)} appointment target ÷ ${roiInputs.bookingRate}% booking rate`,
        `= ${Math.ceil(conversationsNeeded)} qualified conversations needed`,
        `At ${roiInputs.replyRate}% reply rate, ${roiInputs.oldLeads} old leads can create about ${Math.round(replies)} replies.`
      ],
      nextActions: [
        "Work the hottest consent-cleared leads before buying new leads.",
        "Split activity into call blocks, text/email follow-up, and no-show recovery blocks.",
        "Review actual booked appointments daily and adjust the reply/booking assumptions."
      ]
    };
  }
  return {
    ...base,
    answer: `${Math.round(roiInputs.oldLeads)} old leads can produce an estimated ${Math.round(replies)} replies, ${Math.round(appointments)} appointments, ${placedPolicies.toFixed(1)} placed policies, and ${formatMoney(commissionOpportunity)} in commission opportunity.`,
    calculation: [
      `${roiInputs.oldLeads} leads × ${roiInputs.replyRate}% reply = ${Math.round(replies)} replies`,
      `${Math.round(replies)} replies × ${roiInputs.bookingRate}% booking = ${Math.round(appointments)} appointments`,
      `${Math.round(appointments)} appointments × ${roiInputs.closeRate}% close = ${placedPolicies.toFixed(1)} placed policies`,
      `${placedPolicies.toFixed(1)} placed policies × ${formatMoney(roiInputs.averageCommission)} avg commission = ${formatMoney(commissionOpportunity)}`
    ],
    nextActions: [
      "Create a no-show and old-lead revival campaign with verified consent/source records first.",
      "Have agents call the highest score leads before admin work, then use compliant permission-based follow-up.",
      "Track replies, appointments, placed premium, chargebacks, and compliance flags by source."
    ]
  };
}

function formatMoney(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Math.max(0, Number(value) || 0));
}

const complianceRules = [
  { pattern: /\bguarantee(?:d|s)?\b|\bwill be approved\b|\bapproval is guaranteed\b/i, severity: "high", issue: "Guarantee or approval promise", replacement: "review options with a licensed agent" },
  { pattern: /\bcheapest\b|\bsave (?:you )?money\b|\blower your premium\b|\bbest rate\b/i, severity: "high", issue: "Unsupported savings or best-rate claim", replacement: "compare available options based on your current situation" },
  { pattern: /\bno medical exam\b|\bno health questions\b|\binstant coverage\b/i, severity: "medium", issue: "Product/underwriting claim needs carrier-specific substantiation", replacement: "see what options may be available" },
  { pattern: /\binvestment\b|\btax[- ]?free retirement\b|\bmarket returns\b/i, severity: "high", issue: "Potential financial, tax, or performance claim", replacement: "policy features must be reviewed with approved carrier materials" },
  { pattern: /\bact now\b|\blast chance\b|\blimited time\b|\bmust decide today\b/i, severity: "medium", issue: "Pressure or misleading urgency", replacement: "if this is still a priority, we can schedule a short review" },
  { pattern: /\bfree\b|\bgovernment endorsed\b|\bstate program\b/i, severity: "medium", issue: "Potentially misleading offer/source language", replacement: "information you requested" }
];

function complianceReviewText(text = "") {
  const message = String(text || "");
  const flags = complianceRules.filter((rule) => rule.pattern.test(message)).map((rule) => ({ severity: rule.severity, issue: rule.issue, suggestedReplacement: rule.replacement }));
  const high = flags.some((flag) => flag.severity === "high");
  const medium = flags.some((flag) => flag.severity === "medium");
  const missingPermission = !/requested|permission|interested|review|licensed agent|short conversation/i.test(message);
  if (missingPermission) flags.push({ severity: "low", issue: "Message may not be clearly permission-based", suggestedReplacement: "Tie the outreach to the original request and ask if they still want a licensed review." });
  const riskLevel = high ? "high" : medium ? "medium" : flags.length ? "low" : "clear";
  return {
    riskLevel,
    flags,
    approvedLanguageAlternatives: [
      "Quick follow-up on the life insurance information you requested — is this still something you want to review with a licensed agent?",
      "No pressure; I can either send two times for a short review or close this out if it is no longer needed.",
      "Before anything is discussed, I want to confirm the information is accurate and that a licensed agent reviews it with you."
    ],
    requiredActions: riskLevel === "high"
      ? ["Rewrite flagged language before approval.", "Route to licensed/compliance review.", "Use only carrier-approved or agency-approved claims."]
      : ["Confirm consent/source.", "Licensed human must review before sending.", "Log the final approved version."],
    disclaimer: "Compliance review is a guardrail, not legal advice. Final approval belongs to the licensed producer and the agency/compliance team."
  };
}

function leadToolRecommendation(lead) {
  if (lead.status === "No-show") return "Use the No-Show Recovery Sprint and offer two reschedule windows.";
  if (/mortgage|homeowner/i.test(`${lead.product} ${lead.source} ${lead.notes}`)) return "Use the Mortgage Protection Revival playbook and keep the message tied to the original home-protection request.";
  if (/final expense|burial|spouse/i.test(`${lead.product} ${lead.notes}`)) return "Use the Final Expense Family Context follow-up and move toward a short licensed review.";
  if (/referral/i.test(lead.source)) return "Use the Referral Ask workflow after confirming the appointment.";
  return "Use a soft reactivation message and ask whether the original request is still worth reviewing.";
}

function copilotGuidance({ lead, draft, checks = {}, question = "What should I do next?", auditEvents = [] }) {
  const missingChecks = [
    !checks.consent && "verify consent/source",
    !checks.human && "complete licensed human review",
    !checks.claims && "confirm no guarantees/advice/misleading urgency"
  ].filter(Boolean);
  const sourceWarning = /pending|needs confirmation/i.test(lead.consent)
    ? `Do not activate outbound follow-up yet: ${lead.consent}.`
    : `Consent/source note on page: ${lead.consent}.`;
  const proofLine = auditEvents.length
    ? `Recent audit proof: ${auditEvents.map((event) => event.action).join(", ")}.`
    : "No audit events for this lead yet. Create proof by approving a draft or logging an appointment outcome.";
  const nextStep = missingChecks.length
    ? `Before approval, ${missingChecks.join(", ")}.`
    : "All approval checks are marked. If the draft still looks accurate and compliant for the client, approve and log it.";

  return {
    summary: `${lead.name} is a ${lead.status} lead scored ${lead.score}/100 for ${lead.product}.`,
    bullets: [
      `Top-conversion bucket: ${lead.conversionBucket || "Standard reactivation"}.`,
      `Current next action: ${lead.nextAction}.`,
      `Recommended life-insurance tool: ${leadToolRecommendation(lead)}`,
      sourceWarning,
      proofLine,
      nextStep,
      "If this is an old lead, use soft reactivation or no-show recovery instead of a hard pitch.",
      `Question received: ${question}`
    ],
    safeDraft: draft || draftFor(lead),
    disclaimer: "Advisory only. A licensed human must approve outbound communication."
  };
}

function routeAPI(req, res, url) {
  const statusPaths = new Set(["/api/healthz", "/api/status", "/api/runtime/status", "/api/version"]);
  if (req.method === "GET" && statusPaths.has(url.pathname)) {
    sendJSON(res, 200, runtimeStatus());
    return true;
  }

  const storageStatusPaths = new Set(["/api/storage/status", "/api/storage-status", "/storage/status"]);
  if (req.method === "GET" && storageStatusPaths.has(url.pathname)) {
    sendJSON(res, 200, storageStatus());
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/me") {
    const user = currentUser(req);
    sendJSON(res, user ? 200 : 401, { user, authRequired: authConfig().required, roles: ["owner", "manager", "agent", "compliance", "admin"] });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    parseBody(req).then((body) => {
      const config = authConfig();
      if (!config.required) {
        const devUser = { id: "dev-owner", name: "Development Owner", role: body.role || "owner", organizationId: "org-demo", authMode: "dev-unlocked" };
        setSessionCookie(res, devUser);
        sendJSON(res, 200, { user: devUser, authRequired: false });
        return;
      }
      if (!body.password || body.password !== config.password) {
        sendJSON(res, 401, { error: "Invalid password" });
        return;
      }
      const role = ["owner", "manager", "agent", "compliance", "admin"].includes(body.role) ? body.role : "owner";
      const user = { id: `user-${role}`, name: body.name || `Revenue Atlas ${role}`, role, organizationId: "org-demo", authMode: "password" };
      setSessionCookie(res, user);
      sendJSON(res, 200, { user, authRequired: true });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/auth/logout") {
    clearSessionCookie(res);
    sendJSON(res, 200, { ok: true });
    return true;
  }

  const user = requireAuth(req, res);
  if (!user) return true;
  const store = loadStore();
  store.currentUser = user;

  const store = loadStore();

  if (req.method === "GET" && url.pathname === "/api/healthz") {
    sendJSON(res, 200, { ok: true, time: now() });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/leads") {
    sendJSON(res, 200, { leads: store.leads, auditEvents: store.auditEvents, metrics: metrics(store), agency: store.agency, agents: store.agents || [], campaigns: store.campaigns || [] });
    return true;
  }


  if (req.method === "POST" && url.pathname === "/api/leads") {
    parseBody(req).then((body) => {
      if (!String(body.name || "").trim()) {
        sendJSON(res, 422, { error: "Lead name is required" });
        return;
      }
      const lead = createManualLead(body);
      store.leads.unshift(lead);
      audit(store, "Lead added", lead, `Manual CRM entry created for ${lead.product}.`, user.id || "crm-user");
      saveStore(store);
      sendJSON(res, 201, { lead, leads: store.leads, auditEvents: store.auditEvents, metrics: metrics(store), owner: ownerControlTower(store) });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const leadUpdateMatch = url.pathname.match(/^\/api\/leads\/([^/]+)$/);
  if (req.method === "PATCH" && leadUpdateMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, leadUpdateMatch[1]);
      if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return; }
      const patch = cleanLeadPatch(body);
      Object.assign(lead, patch, { lastTouch: now().slice(0, 10) });
      applyScore(lead);
      audit(store, "Lead updated", lead, `CRM fields updated. Status: ${lead.status}.`, user.id || "crm-user");
      saveStore(store);
      sendJSON(res, 200, { lead, leads: store.leads, auditEvents: store.auditEvents, metrics: metrics(store), owner: ownerControlTower(store) });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/enterprise/summary") {
    sendJSON(res, 200, enterpriseSnapshot(store));
    return true;
  }


  if (req.method === "GET" && url.pathname === "/api/owner/control-tower") {
    sendJSON(res, 200, ownerControlTower(store));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/owner/report") {
    sendJSON(res, 200, ownerReport(store, url.searchParams.get("cadence") || "daily"));
    return true;
  }

  const reassignMatch = url.pathname.match(/^\/api\/owner\/rescue\/([^/]+)\/reassign$/);
  if (req.method === "POST" && reassignMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, reassignMatch[1]);
      if (!lead) {
        sendJSON(res, 404, { error: "Lead not found" });
        return;
      }
      const agent = (store.agents || []).find((item) => item.id === body.agentId || item.name === body.agentName) || (store.agents || [])[0];
      if (!agent) {
        sendJSON(res, 422, { error: "No agent available for reassignment." });
        return;
      }
      lead.assignedAgent = agent.id;
      lead.status = "Rescue reassigned";
      lead.nextAction = `Manager reassigned rescue lead to ${agent.name}; require same-day call and closeout note.`;
      audit(store, "Lead reassigned", lead, `Owner rescue workflow reassigned lead to ${agent.name}.`);
      saveStore(store);
      sendJSON(res, 200, { lead, auditEvents: store.auditEvents, metrics: metrics(store), owner: ownerControlTower(store) });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/resources/life-insurance") {
    sendJSON(res, 200, readJSON(resourcesPath));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/reset") {
    const seed = resetStore();
    sendJSON(res, 200, { ok: true, ...seed, metrics: metrics(seed), storage: storageStatus() });
    const seed = readJSON(seedPath);
    saveStore(seed);
    sendJSON(res, 200, { ok: true, ...seed, metrics: metrics(seed) });
    return true;
  }


  if (req.method === "POST" && url.pathname === "/api/leads/import-preview") {
    parseBody(req).then((body) => {
      const { leads, ...preview } = importPreview(body.csv || "");
      sendJSON(res, 200, preview);
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/leads/import-commit") {
    parseBody(req).then((body) => {
      const preview = importPreview(body.csv || "");
      store.leads.push(...preview.leads);
      preview.leads.forEach((lead) => audit(store, "Lead imported", lead, `Imported from CSV with grade ${lead.grade}`));
      saveStore(store);
      sendJSON(res, 200, { ...preview, leads: store.leads, auditEvents: store.auditEvents, metrics: metrics(store) });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const scoreMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/score$/);
  if (req.method === "POST" && scoreMatch) {
    const lead = findLead(store, scoreMatch[1]);
    if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return true; }
    const score = applyScore(lead);
    audit(store, "Lead scored", lead, `Grade ${score.grade}: ${score.recommendedAction}`);
    saveStore(store);
    sendJSON(res, 200, { lead, score, auditEvents: store.auditEvents, metrics: metrics(store) });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/leads/rescore") {
    const scored = store.leads.map((lead) => ({ id: lead.id, ...applyScore(lead) }));
    saveStore(store);
    sendJSON(res, 200, { scored, leads: store.leads, metrics: metrics(store) });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/campaigns") {
    sendJSON(res, 200, { campaigns: store.campaigns || [] });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/campaign-library") {
    sendJSON(res, 200, { playbooks: campaignPlaybooks, dispositions: Object.keys(dispositionRules) });
    return true;
  }

  const campaignPreviewMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/campaign-preview$/);
  if (req.method === "POST" && campaignPreviewMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, campaignPreviewMatch[1]);
      if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return; }
      sendJSON(res, 200, previewCampaignForLead(lead, body.playbookId || ""));
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const dispositionMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/disposition$/);
  if (req.method === "POST" && dispositionMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, dispositionMatch[1]);
      if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return; }
      const result = applyDisposition(store, lead, body.disposition || "No answer", body.actor || "demo-user");
      saveStore(store);
      sendJSON(res, 200, { ...result, leads: store.leads, auditEvents: store.auditEvents, metrics: metrics(store), owner: ownerControlTower(store) });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/workflows") {
    sendJSON(res, 200, workflowSummary(store));
    return true;
  }

  const sequenceApproveMatch = url.pathname.match(/^\/api\/sequences\/([^/]+)\/approve$/);
  if (req.method === "POST" && sequenceApproveMatch) {
    parseBody(req).then((body) => {
      const result = approveSequence(store, sequenceApproveMatch[1], body.role || "agent", body.actor || "demo-approver");
      if (!result) { sendJSON(res, 404, { error: "Sequence not found" }); return; }
      if (result.error) { sendJSON(res, 422, { error: result.error, sequence: result.sequence }); return; }
      saveStore(store);
      sendJSON(res, 200, { ...result, workflow: workflowSummary(store), auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const taskCompleteMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)\/complete$/);
  if (req.method === "POST" && taskCompleteMatch) {
    parseBody(req).then((body) => {
      const result = completeSequenceTask(store, taskCompleteMatch[1], body.actor || "demo-user");
      if (!result) { sendJSON(res, 404, { error: "Task not found" }); return; }
      saveStore(store);
      sendJSON(res, 200, { ...result, workflow: workflowSummary(store), auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/tasks") {
    ensureWorkflowCollections(store);
    sendJSON(res, 200, { tasks: store.tasks, workflow: workflowSummary(store) });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/integrations") {
    ensureWorkflowCollections(store);
    sendJSON(res, 200, { integrations: store.integrations });
    return true;
  }

  const integrationExportMatch = url.pathname.match(/^\/api\/integrations\/([^/]+)\/export$/);
  if (req.method === "POST" && integrationExportMatch) {
    parseBody(req).then((body) => {
      ensureWorkflowCollections(store);
      const provider = integrationExportMatch[1];
      const allowed = ["google-sheets", "gohighlevel"].includes(provider);
      if (!allowed) { sendJSON(res, 422, { error: "Live outbound integrations are blocked until consent, opt-out, DNC, quiet hours, and approvals are complete." }); return; }
      const exportJob = { id: `export-${Date.now()}`, provider, mode: "demo-export", records: body.records || "active leads/tasks", status: "Ready for adapter", createdAt: now() };
      store.integrationJobs = store.integrationJobs || [];
      store.integrationJobs.push(exportJob);
      saveStore(store);
      sendJSON(res, 200, { exportJob, integrations: store.integrations, note: "Demo export job recorded. Build provider credentials before production sync." });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/scripts/product-library") {
    sendJSON(res, 200, productScriptLibrary());
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/scripts/objection-response") {
    parseBody(req).then((body) => {
      const lead = body.leadId ? findLead(store, body.leadId) : {};
      sendJSON(res, 200, objectionResponse({ productId: body.productId || "mortgage-protection", objection: body.objection || "Not interested", lead: lead || {} }));
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/agent/success-lock") {
    sendJSON(res, 200, newAgentSuccessLock(store));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/dialer/next-best") {
    sendJSON(res, 200, nextBestDial(store));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/dialer/revival-sprint") {
    const leadSpend = Number(url.searchParams.get("leadSpend") || 600);
    const ageMonths = Number(url.searchParams.get("ageMonths") || 10);
    sendJSON(res, 200, oldLeadRevivalSprint(store, { leadSpend, ageMonths, licensedAgent: true }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/dialer/queue") {
    sendJSON(res, 200, dialerQueue(store));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/integrations/twilio/voice-status") {
    sendJSON(res, 200, twilioVoiceStatus());
    return true;
  }

  const callBriefMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/call-brief$/);
  if (req.method === "GET" && callBriefMatch) {
    const lead = findLead(store, callBriefMatch[1]);
    if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return true; }
    sendJSON(res, 200, callBrief(lead));
    return true;
  }

  const dialLiveMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/dial-live$/);
  if (req.method === "POST" && dialLiveMatch) {
    parseBody(req).then(async (body) => {
      const lead = findLead(store, dialLiveMatch[1]);
      if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return; }
      const result = await dialLiveTwilio(store, lead, { approved: Boolean(body.approved), actor: body.actor || "demo-agent" });
      if (result.error) { sendJSON(res, 422, { error: result.error, voice: twilioVoiceStatus() }); return; }
      saveStore(store);
      sendJSON(res, 200, { ...result, dialer: dialerQueue(store), auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const leadCallOutcomeMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/call-outcome$/);
  if (req.method === "POST" && leadCallOutcomeMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, leadCallOutcomeMatch[1]);
      if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return; }
      const result = logLeadCallOutcome(store, lead, { outcome: body.outcome || "No answer", notes: body.notes || "", actor: body.actor || "demo-agent" });
      saveStore(store);
      sendJSON(res, 200, { ...result, dialer: dialerQueue(store), workflow: workflowSummary(store), auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const callOutcomeMatch = url.pathname.match(/^\/api\/calls\/([^/]+)\/outcome$/);
  if (req.method === "POST" && callOutcomeMatch) {
    parseBody(req).then((body) => {
      const result = logCallOutcome(store, callOutcomeMatch[1], { outcome: body.outcome, notes: body.notes, actor: body.actor || "demo-agent" });
      if (!result) { sendJSON(res, 404, { error: "Call not found" }); return; }
      saveStore(store);
      sendJSON(res, 200, { ...result, dialer: dialerQueue(store), auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/messaging/desk") {
    sendJSON(res, 200, messagingDesk(store));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/compliance/command-center") {
    sendJSON(res, 200, complianceCommandCenter(store));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/roi/action-plan") {
    sendJSON(res, 200, roiActionPlan(store));
    return true;
  }

  const messageDraftMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/message-draft$/);
  if (req.method === "POST" && messageDraftMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, messageDraftMatch[1]);
      if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return; }
      const message = createMessageDraft(store, lead, { intent: body.intent || "appointment", sequenceId: body.sequenceId || "" });
      saveStore(store);
      sendJSON(res, 200, { message, messaging: messagingDesk(store) });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const messageSendMatch = url.pathname.match(/^\/api\/messages\/([^/]+)\/send$/);
  if (req.method === "POST" && messageSendMatch) {
    parseBody(req).then((body) => {
      const result = sendInternalMessage(store, messageSendMatch[1], { approved: Boolean(body.approved), actor: body.actor || "demo-agent" });
      if (!result) { sendJSON(res, 404, { error: "Message not found" }); return; }
      if (result.error) { sendJSON(res, 422, { error: result.error, message: result.message }); return; }
      saveStore(store);
      sendJSON(res, 200, { ...result, messaging: messagingDesk(store), auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const liveMessageSendMatch = url.pathname.match(/^\/api\/messages\/([^/]+)\/send-live$/);
  if (req.method === "POST" && liveMessageSendMatch) {
    parseBody(req).then(async (body) => {
      const result = await sendLiveTwilioMessage(store, liveMessageSendMatch[1], { approved: Boolean(body.approved), actor: body.actor || "demo-agent" });
      if (!result) { sendJSON(res, 404, { error: "Message not found" }); return; }
      if (result.error) { sendJSON(res, 422, { error: result.error, message: result.message, twilio: twilioStatus() }); return; }
      saveStore(store);
      sendJSON(res, 200, { ...result, messaging: messagingDesk(store), auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/integrations/twilio/status") {
    sendJSON(res, 200, twilioStatus());
    return true;
  }

  const inboundMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/inbound-message$/);
  if (req.method === "POST" && inboundMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, inboundMatch[1]);
      if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return; }
      const result = recordInboundMessage(store, lead, { text: body.text || "", channel: body.channel || "SMS" });
      saveStore(store);
      sendJSON(res, 200, { ...result, lead, messaging: messagingDesk(store), auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/appointments/slots") {
    ensureWorkflowCollections(store);
    sendJSON(res, 200, { slots: store.appointmentSlots, appointments: store.appointments });
    return true;
  }

  const bookAppointmentMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/book-appointment$/);
  if (req.method === "POST" && bookAppointmentMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, bookAppointmentMatch[1]);
      if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return; }
      const result = bookAppointment(store, lead, { slotId: body.slotId || "", actor: body.actor || "demo-agent" });
      if (result.error) { sendJSON(res, 422, { error: result.error }); return; }
      saveStore(store);
      sendJSON(res, 200, { ...result, messaging: messagingDesk(store), leads: store.leads, metrics: metrics(store), auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/campaigns") {
    parseBody(req).then((body) => {
      const campaign = { id: `camp-${Date.now()}`, name: body.name || "Lead Revival Campaign", segment: body.segment || "Hot stale leads", leads: Number(body.leads || store.leads.filter((lead) => Number(lead.score || 0) >= 70).length), replyRate: Number(body.replyRate || 0.1), bookingRate: Number(body.bookingRate || 0.3), projectedPremium: Number(body.projectedPremium || 50000), complianceStatus: "Draft - needs approval", status: "Draft" };
      store.campaigns = store.campaigns || [];
      store.campaigns.push(campaign);
      saveStore(store);
      sendJSON(res, 200, { campaign, campaigns: store.campaigns, metrics: metrics(store) });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const campaignApproveMatch = url.pathname.match(/^\/api\/campaigns\/([^/]+)\/approve$/);
  if (req.method === "POST" && campaignApproveMatch) {
    const campaign = (store.campaigns || []).find((item) => item.id === campaignApproveMatch[1]);
    if (!campaign) { sendJSON(res, 404, { error: "Campaign not found" }); return true; }
    campaign.status = "Approved";
    campaign.complianceStatus = "Approved templates only";
    saveStore(store);
    sendJSON(res, 200, { campaign, campaigns: store.campaigns, metrics: metrics(store) });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/approvals") {
    const leadApprovals = store.leads.filter((lead) => lead.status === "Needs approval" || /pending|needs confirmation|review/i.test(lead.consent || ""));
    const campaignApprovals = (store.campaigns || []).filter((campaign) => /review|Draft/i.test(`${campaign.complianceStatus} ${campaign.status}`));
    sendJSON(res, 200, { leadApprovals, campaignApprovals, total: leadApprovals.length + campaignApprovals.length });
    return true;
  }

  const outcomeMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/outcome$/);
  if (req.method === "POST" && outcomeMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, outcomeMatch[1]);
      if (!lead) { sendJSON(res, 404, { error: "Lead not found" }); return; }
      lead.status = body.status || lead.status;
      lead.outcome = body.outcome || lead.outcome || {};
      lead.annualPremium = Number(body.annualPremium || lead.annualPremium || 0);
      lead.commissionEstimate = Number(body.commissionEstimate || lead.commissionEstimate || 0);
      audit(store, "Outcome updated", lead, `${lead.status} · premium ${lead.annualPremium || 0}`);
      saveStore(store);
      sendJSON(res, 200, { lead, auditEvents: store.auditEvents, metrics: metrics(store) });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const agentMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/scorecard$/);
  if (req.method === "GET" && agentMatch) {
    const agent = (store.agents || []).find((item) => item.id === agentMatch[1]);
    if (!agent) { sendJSON(res, 404, { error: "Agent not found" }); return true; }
    const activityScore = Math.min(100, Math.round((agent.hotLeads || 0) * 0.8 + (agent.appointments || 0) * 2 + (agent.noShowsRecovered || 0) * 3));
    sendJSON(res, 200, { agent, activityScore, coachingRecommendation: activityScore < 70 ? "Run a daily hot-lead call block and no-show recovery hour." : "Keep scaling approved campaigns and referral asks." });
    return true;
  }




  if (req.method === "GET" && url.pathname === "/api/production/money-map") {
    sendJSON(res, 200, dailyMoneyMap(store));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/underwriting/navigator") {
    parseBody(req).then((body) => {
      const lead = body.leadId ? findLead(store, body.leadId) : null;
      sendJSON(res, 200, underwritingNavigator({ lead, intake: body.intake || {} }));
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/protection/blueprint") {
    parseBody(req).then((body) => {
      const lead = body.leadId ? findLead(store, body.leadId) : null;
      sendJSON(res, 200, protectionBlueprint({ lead, household: body.household || {} }));
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/placement/command-center") {
    sendJSON(res, 200, placementCommandCenter(store));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/sales/coach") {
    parseBody(req).then((body) => {
      const lead = body.leadId ? findLead(store, body.leadId) : null;
      sendJSON(res, 200, salesCoach({ lead, notes: body.notes || "" }));
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/calculator/assist") {
    parseBody(req).then((body) => {
      const lead = body.leadId ? findLead(store, body.leadId) : null;
      const response = calculatorAssist({ question: body.question, inputs: body.inputs, lead });
      sendJSON(res, 200, response);
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/compliance/review") {
    parseBody(req).then((body) => {
      sendJSON(res, 200, complianceReviewText(body.text || ""));
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/reports/full") {
    sendJSON(res, 200, fullEnterpriseReport(store));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/analysis/sources") {
    sendJSON(res, 200, { sources: sourceAnalysis(store) });
    return true;
  }

  const successMatch = url.pathname.match(/^\/api\/agents\/([^/]+)\/success-plan$/);
  if (req.method === "GET" && successMatch) {
    sendJSON(res, 200, agentSuccessPlan(store, successMatch[1]));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/reports/pilot") {
    sendJSON(res, 200, pilotReport(store));
    return true;
  }

  const draftMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/draft$/);
  if (req.method === "POST" && draftMatch) {
    const lead = findLead(store, draftMatch[1]);
    if (!lead) {
      sendJSON(res, 404, { error: "Lead not found" });
      return true;
    }
    const draft = draftFor(lead);
    audit(store, "Draft generated", lead, draft);
    saveStore(store);
    sendJSON(res, 200, { draft, lead, auditEvents: store.auditEvents, metrics: metrics(store) });
    return true;
  }

  const approveMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/approve$/);
  if (req.method === "POST" && approveMatch) {
    parseBody(req).then((body) => {
      const lead = findLead(store, approveMatch[1]);
      if (!lead) {
        sendJSON(res, 404, { error: "Lead not found" });
        return;
      }
      const checks = body.checks || {};
      if (!checks.consent || !checks.human || !checks.claims) {
        sendJSON(res, 422, { error: "Consent/source, licensed review, and risky-claim checks are required before approval." });
        return;
      }
      const review = complianceReviewText(body.draft || draftFor(lead));
      if (review.riskLevel === "high") {
        sendJSON(res, 422, { error: "High-risk compliance language detected. Rewrite and route through licensed/compliance review before approval.", review });
        return;
      }
      lead.status = "Approved";
      lead.nextAction = "Approved draft ready for compliant outbound workflow";
      audit(store, "Draft approved", lead, body.draft || draftFor(lead));
      saveStore(store);
      sendJSON(res, 200, { lead, auditEvents: store.auditEvents, metrics: metrics(store) });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  const appointmentMatch = url.pathname.match(/^\/api\/leads\/([^/]+)\/appointment$/);
  if (req.method === "POST" && appointmentMatch) {
    const lead = findLead(store, appointmentMatch[1]);
    if (!lead) {
      sendJSON(res, 404, { error: "Lead not found" });
      return true;
    }
    lead.status = "Appointment set";
    lead.score = Math.max(lead.score, 95);
    lead.nextAction = "Confirm appointment and send prep checklist";
    audit(store, "Appointment marked", lead, "Lead marked as appointment set from the workbench.");
    saveStore(store);
    sendJSON(res, 200, { lead, auditEvents: store.auditEvents, metrics: metrics(store) });
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/copilot/respond") {
    parseBody(req).then((body) => {
      const lead = findLead(store, body.leadId) || store.leads[0];
      const leadEvents = store.auditEvents.filter((event) => event.leadId === lead.id).slice(-3);
      const guidance = copilotGuidance({
        lead,
        draft: body.draft,
        checks: body.checks,
        question: body.question,
        auditEvents: leadEvents
      });
      audit(store, "Copilot guidance generated", lead, guidance.summary);
      saveStore(store);
      sendJSON(res, 200, { guidance, auditEvents: store.auditEvents });
    }).catch((error) => sendJSON(res, 400, { error: error.message }));
    return true;
  }

  return false;
}

function safeStaticPath(urlPath) {
  const requested = urlPath === "/" ? "/app.html" : decodeURIComponent(urlPath);
  const requested = urlPath === "/" ? "/index.html" : decodeURIComponent(urlPath);
  const filePath = path.resolve(rootDir, `.${requested}`);
  if (!filePath.startsWith(rootDir)) return null;
  return filePath;
}

function serveStatic(req, res, url) {
  const filePath = safeStaticPath(url.pathname);
  if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    sendText(res, 404, "Not found");
    return;
  }
  const ext = path.extname(filePath);
  const type = contentTypes[ext] || "application/octet-stream";
  const headers = { "content-type": type };
  if (type === "text/html") {
    headers["cache-control"] = "no-store, no-cache, must-revalidate, proxy-revalidate";
    headers.pragma = "no-cache";
    headers.expires = "0";
  }
  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const apiLikePath = url.pathname.startsWith("/api/") || url.pathname === "/storage/status";
  if (apiLikePath && routeAPI(req, res, url)) return;
  res.writeHead(200, { "content-type": contentTypes[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
}

ensureStore();

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname.startsWith("/api/") && routeAPI(req, res, url)) return;
  serveStatic(req, res, url);
});

server.listen(port, () => {
  console.log(`Revenue Atlas AI running at http://127.0.0.1:${port}`);
});
