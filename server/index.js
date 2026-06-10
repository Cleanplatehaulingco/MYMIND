const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const rootDir = path.resolve(__dirname, "..");
const dataDir = path.join(rootDir, "data");
const seedPath = path.join(dataDir, "seed.json");
const storePath = process.env.DATA_PATH || path.join(dataDir, "store.json");
const resourcesPath = path.join(dataDir, "life-insurance-resources.json");
const port = Number(process.env.PORT || 5000);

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
  const store = loadStore();

  if (req.method === "GET" && url.pathname === "/api/healthz") {
    sendJSON(res, 200, { ok: true, time: now() });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/leads") {
    sendJSON(res, 200, { leads: store.leads, auditEvents: store.auditEvents, metrics: metrics(store), agency: store.agency, agents: store.agents || [], campaigns: store.campaigns || [] });
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/enterprise/summary") {
    sendJSON(res, 200, enterpriseSnapshot(store));
    return true;
  }

  if (req.method === "GET" && url.pathname === "/api/resources/life-insurance") {
    sendJSON(res, 200, readJSON(resourcesPath));
    return true;
  }

  if (req.method === "POST" && url.pathname === "/api/reset") {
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
