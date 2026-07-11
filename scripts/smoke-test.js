const http = require("node:http");
const { spawn } = require("node:child_process");

const port = Number(process.env.TEST_PORT || 5099);
const baseURL = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["server/index.js"], {
  env: { ...process.env, PORT: String(port), DATA_PATH: "data/test-store.json" },
  stdio: ["ignore", "pipe", "pipe"]
});

function request(path, options = {}) {
  const body = options.body ? JSON.stringify(options.body) : undefined;
  return new Promise((resolve, reject) => {
    const req = http.request(`${baseURL}${path}`, {
      method: options.method || "GET",
      headers: body ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) } : undefined
    }, (res) => {
      let raw = "";
      res.on("data", (chunk) => { raw += chunk; });
      res.on("end", () => {
        const payload = raw ? JSON.parse(raw) : {};
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`${res.statusCode}: ${payload.error || raw}`));
          return;
        }
        resolve(payload);
      });
    });
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function waitForServer() {
  for (let i = 0; i < 40; i += 1) {
    try {
      await request("/api/healthz");
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Server did not start in time");
}

async function main() {
  await waitForServer();
  const runtime = await request("/api/status");
  if (runtime.liveOutreachEnabled !== false || runtime.storage?.provider !== "json") throw new Error("Expected safe test runtime status");
  const version = await request("/api/version");
  if (version.deploymentMarker !== "internal-crm-no-landing-2026-07-11") throw new Error("Expected internal CRM deployment marker");
  const storage = await request("/api/storage-status");
  if (storage.provider !== "json" || storage.ready !== true) throw new Error("Expected JSON storage adapter status");
  await request("/api/reset", { method: "POST" });
  const me = await request("/api/me");
  if (!me.user?.role || me.authRequired !== false) throw new Error("Expected dev-unlocked auth status");
  const initial = await request("/api/leads");
  if (initial.leads.length < 5) throw new Error("Expected seeded leads");
  const manual = await request("/api/leads", { method: "POST", body: { name: "Manual CRM Lead", phone: "555-1212", email: "manual@example.com", state: "MI", product: "Life insurance review", source: "Manual entry", status: "Hot", nextAction: "Call from CRM dialer", notes: "Added from smoke test", consent: "Existing client service" } });
  if (!manual.lead?.id || manual.lead.name !== "Manual CRM Lead") throw new Error("Expected manual CRM lead creation");
  const updatedManual = await request(`/api/leads/${manual.lead.id}`, { method: "PATCH", body: { status: "Callback set", notes: "Updated from CRM form" } });
  if (updatedManual.lead.status !== "Callback set" || !updatedManual.lead.notes.includes("Updated")) throw new Error("Expected manual CRM lead update");
  await request("/api/reset", { method: "POST" });
  const initial = await request("/api/leads");
  if (initial.leads.length < 5) throw new Error("Expected seeded leads");
  const resources = await request("/api/resources/life-insurance");
  if (!resources.playbooks?.length || !resources.objections?.length) throw new Error("Expected life insurance resources");
  const enterprise = await request("/api/enterprise/summary");
  if (!enterprise.agents?.length || !enterprise.campaigns?.length) throw new Error("Expected enterprise agency data");
  if (enterprise.metrics.agencyProjectedPremium <= 0) throw new Error("Expected projected premium metrics");
  const owner = await request("/api/owner/control-tower");
  if (!owner.ownerSummary || !Array.isArray(owner.sourceRoi) || !Array.isArray(owner.rescueQueue)) throw new Error("Expected owner control tower");
  const ownerDaily = await request("/api/owner/report?cadence=daily");
  if (!ownerDaily.nextActions?.length) throw new Error("Expected owner daily report");
  if (owner.rescueQueue.length) {
    const reassigned = await request(`/api/owner/rescue/${owner.rescueQueue[0].leadId}/reassign`, { method: "POST", body: { agentId: enterprise.agents[0].id } });
    if (reassigned.lead.status !== "Rescue reassigned") throw new Error("Expected rescue reassignment workflow");
  }

  const importCsv = "name,phone,email,state,product,source,lastTouch,notes,consent\nPilot Lead,555-9999,pilot@example.com,TX,Mortgage protection,Old CRM import,2026-06-01,Homeowner no-show with mortgage context,Web form opt-in recorded";
  const preview = await request("/api/leads/import-preview", { method: "POST", body: { csv: importCsv } });
  if (preview.summary.validLeads !== 1) throw new Error("Expected import preview to validate one lead");
  const committed = await request("/api/leads/import-commit", { method: "POST", body: { csv: importCsv } });
  if (committed.metrics.total <= initial.metrics.total) throw new Error("Expected committed import to increase lead count");
  const rescored = await request("/api/leads/rescore", { method: "POST" });
  if (!rescored.scored?.length) throw new Error("Expected rescored leads");
  const library = await request("/api/campaign-library");
  if (!library.playbooks?.length || !library.dispositions?.includes("Booked")) throw new Error("Expected campaign library and dispositions");
  const previewSequence = await request(`/api/leads/${initial.leads[0].id}/campaign-preview`, { method: "POST", body: { playbookId: "speed-to-lead" } });
  if (!previewSequence.playbook?.sequence?.length) throw new Error("Expected campaign preview sequence");
  const disposition = await request(`/api/leads/${initial.leads[0].id}/disposition`, { method: "POST", body: { disposition: "Booked" } });
  if (disposition.lead.status !== "Appointment set" || !disposition.campaignPreview?.playbook || !disposition.sequence?.id || !disposition.task?.id) throw new Error("Expected disposition engine to update lead and create sequence/task");
  const workflow = await request("/api/workflows");
  if (!workflow.activeSequences?.length || !workflow.tasks?.length) throw new Error("Expected workflow sequences and task queue");
  for (const role of ["agent", "manager", "compliance"]) {
    await request(`/api/sequences/${disposition.sequence.id}/approve`, { method: "POST", body: { role, actor: `test-${role}` } });
  }
  const approvedWorkflow = await request("/api/workflows");
  if (!approvedWorkflow.activeSequences.some((sequence) => sequence.id === disposition.sequence.id && sequence.status === "Active")) throw new Error("Expected fully approved sequence to activate");
  const exportJob = await request("/api/integrations/google-sheets/export", { method: "POST", body: { records: "test export" } });
  if (exportJob.exportJob?.provider !== "google-sheets") throw new Error("Expected Google Sheets export job stub");
  const messageDraft = await request(`/api/leads/${initial.leads[0].id}/message-draft`, { method: "POST", body: { intent: "appointment", sequenceId: disposition.sequence.id } });
  if (!messageDraft.message?.text || messageDraft.message.status !== "Ready for licensed approval") throw new Error("Expected ready internal message draft");
  const sentMessage = await request(`/api/messages/${messageDraft.message.id}/send`, { method: "POST", body: { approved: true, actor: "test-agent" } });
  if (sentMessage.message.status !== "Sent internally") throw new Error("Expected internal message send simulation");
  const twilioStatus = await request("/api/integrations/twilio/status");
  if (twilioStatus.provider !== "twilio" || !twilioStatus.requiredEnv?.includes("TWILIO_LIVE_SMS_ENABLED")) throw new Error("Expected Twilio status endpoint");
  const voiceStatus = await request("/api/integrations/twilio/voice-status");
  if (voiceStatus.provider !== "twilio-voice" || !voiceStatus.requiredEnv?.includes("TWILIO_VOICE_ENABLED")) throw new Error("Expected Twilio Voice status endpoint");
  const dialer = await request("/api/dialer/queue");
  if (!dialer.queue?.length || !dialer.metrics) throw new Error("Expected AI dialer queue");
  const nextDial = await request("/api/dialer/next-best");
  if (!nextDial.next?.leadId || !nextDial.brief?.opener) throw new Error("Expected next-best dialer command");
  const revivalSprint = await request("/api/dialer/revival-sprint?leadSpend=600&ageMonths=10");
  if (revivalSprint.leadSpend !== 600 || !revivalSprint.forecast?.breakEvenPolicies) throw new Error("Expected old-lead revival sprint forecast");
  const callOutcome = await request(`/api/leads/${nextDial.next.leadId}/call-outcome`, { method: "POST", body: { outcome: "Callback requested", notes: "Smoke test callback", actor: "test-agent" } });
  if (!callOutcome.call?.id || !callOutcome.task?.id) throw new Error("Expected call outcome task creation");
  const callBrief = await request(`/api/leads/${initial.leads[0].id}/call-brief`);
  if (!callBrief.opener || !callBrief.discoveryQuestions?.length || !callBrief.productScript?.product) throw new Error("Expected product-aware call brief");
  const scriptLibrary = await request("/api/scripts/product-library");
  if (!scriptLibrary.products?.length || !scriptLibrary.objections?.includes("Too expensive")) throw new Error("Expected product script library");
  const objection = await request("/api/scripts/objection-response", { method: "POST", body: { leadId: initial.leads[0].id, productId: "mortgage-protection", objection: "Too expensive" } });
  if (!objection.response || !objection.pivotQuestion) throw new Error("Expected objection response");
  let liveDialBlocked = false;
  try {
    await request(`/api/leads/${initial.leads[0].id}/dial-live`, { method: "POST", body: { approved: true, actor: "test-agent" } });
  } catch (error) {
    liveDialBlocked = /Twilio Voice|VOICE_ENABLED|configured/.test(error.message);
  }
  if (!liveDialBlocked) throw new Error("Expected live Twilio dialing to stay gated without env approval");
  let liveSendBlocked = false;
  try {
    await request(`/api/messages/${messageDraft.message.id}/send-live`, { method: "POST", body: { approved: true, actor: "test-agent" } });
  } catch (error) {
    liveSendBlocked = /Twilio|LIVE_SMS|configured/.test(error.message);
  }
  if (!liveSendBlocked) throw new Error("Expected live Twilio send to stay gated without env approval");
  const inbound = await request(`/api/leads/${initial.leads[0].id}/inbound-message`, { method: "POST", body: { text: "Yes, tomorrow evening works" } });
  if (!inbound.bookingIntent) throw new Error("Expected inbound booking intent detection");
  const slots = await request("/api/appointments/slots");
  if (!slots.slots?.length) throw new Error("Expected appointment slots");
  const booking = await request(`/api/leads/${initial.leads[0].id}/book-appointment`, { method: "POST", body: { slotId: slots.slots[0].id, actor: "test-agent" } });
  if (booking.appointment.status !== "Booked" || booking.lead.status !== "Appointment set") throw new Error("Expected booked appointment");
  const complianceCommand = await request("/api/compliance/command-center");
  if (!complianceCommand.team?.length || !complianceCommand.controls?.length) throw new Error("Expected compliance/legal command center");
  const roiPlan = await request("/api/roi/action-plan");
  if (!roiPlan.ownerPriorities?.length || typeof roiPlan.estimatedCommissionOpportunity !== "number") throw new Error("Expected ROI action plan");
  const campaign = await request("/api/campaigns", { method: "POST", body: { name: "Pilot Campaign", projectedPremium: 42000 } });
  if (!campaign.campaign?.id) throw new Error("Expected campaign creation");
  const approvals = await request("/api/approvals");
  if (typeof approvals.total !== "number") throw new Error("Expected approval queue");
  const report = await request("/api/reports/pilot");
  if (!report.summary?.leadsImported) throw new Error("Expected pilot report summary");
  const fullReport = await request("/api/reports/full");
  if (!fullReport.executiveSummary?.hotLeadOpportunity && fullReport.executiveSummary?.hotLeadOpportunity !== 0) throw new Error("Expected full enterprise report");
  const sources = await request("/api/analysis/sources");
  if (!Array.isArray(sources.sources)) throw new Error("Expected source analysis");
  const successPlan = await request(`/api/agents/${enterprise.agents[0].id}/success-plan`);
  if (!successPlan.today?.length || !successPlan.coaching?.length) throw new Error("Expected agent success plan");

  const moneyMap = await request("/api/production/money-map");
  if (!moneyMap.moneyPriorities?.length || !moneyMap.productionMath?.targetAppointments) throw new Error("Expected daily money map priorities");
  const successLock = await request("/api/agent/success-lock");
  if (!successLock.today?.length || !successLock.fourteenDayRamp?.length || !successLock.scripts?.length) throw new Error("Expected new-agent success lock");
  const underwriting = await request("/api/underwriting/navigator", { method: "POST", body: { leadId: initial.leads[0].id, intake: { notes: "diabetes medication and prior tobacco" } } });
  if (!underwriting.concerns?.length || !underwriting.questionsToAsk?.length) throw new Error("Expected underwriting navigator output");
  const blueprint = await request("/api/protection/blueprint", { method: "POST", body: { leadId: initial.leads[0].id, household: { mortgageBalance: 250000, annualIncome: 80000, incomeYears: 5, finalExpense: 20000, debt: 10000, existingCoverage: 100000 } } });
  if (!blueprint.estimatedProtectionGap || !blueprint.blueprint?.length) throw new Error("Expected protection blueprint output");
  const placement = await request("/api/placement/command-center");
  if (!placement.summary || !Array.isArray(placement.pending)) throw new Error("Expected placement command center output");
  const coach = await request("/api/sales/coach", { method: "POST", body: { leadId: initial.leads[0].id, notes: "client says too expensive and wants spouse" } });
  if (!coach.detectedObjection || !coach.responseIdeas?.length) throw new Error("Expected sales coach output");

  const calculator = await request("/api/calculator/assist", {
    method: "POST",
    body: { question: "If I have 1000 old leads, 8% reply, 35% booking, 20% close and $900 commission, what is it worth?", inputs: { oldLeads: 1000, replyRate: 8, bookingRate: 35, closeRate: 20, averageCommission: 900 } }
  });
  if (!calculator.answer?.includes("commission") || !calculator.calculation?.length) throw new Error("Expected AI calculator response");
  const compliance = await request("/api/compliance/review", { method: "POST", body: { text: "Guaranteed approval and cheapest coverage if you act now." } });
  if (compliance.riskLevel !== "high" || !compliance.flags?.length) throw new Error("Expected compliance review flags");

  const lead = committed.leads[0];
  const draft = await request(`/api/leads/${lead.id}/draft`, { method: "POST" });
  if (!draft.draft.includes("licensed agent")) throw new Error("Draft did not include safe licensed-agent language");
  let blockedRiskyApproval = false;
  try {
    await request(`/api/leads/${lead.id}/approve`, { method: "POST", body: { draft: "Guaranteed approval and cheapest coverage if you act now.", checks: { consent: true, human: true, claims: true } } });
  } catch (error) {
    blockedRiskyApproval = /High-risk compliance language/.test(error.message);
  }
  if (!blockedRiskyApproval) throw new Error("Expected high-risk draft approval to be blocked");

  const approved = await request(`/api/leads/${lead.id}/approve`, {
    method: "POST",
    body: { draft: draft.draft, checks: { consent: true, human: true, claims: true } }
  });
  if (approved.lead.status !== "Approved") throw new Error("Lead was not approved");

  const appointment = await request(`/api/leads/${lead.id}/appointment`, { method: "POST" });
  if (appointment.lead.status !== "Appointment set") throw new Error("Appointment was not set");
  const outcome = await request(`/api/leads/${lead.id}/outcome`, { method: "POST", body: { status: "Policy placed", annualPremium: 1200, commissionEstimate: 900 } });
  if (outcome.lead.status !== "Policy placed") throw new Error("Outcome was not updated");

  const copilot = await request("/api/copilot/respond", {
    method: "POST",
    body: { leadId: lead.id, draft: draft.draft, checks: { consent: true, human: true, claims: true }, question: "Prep me for the call" }
  });
  if (!copilot.guidance.summary.includes(lead.name)) throw new Error("Copilot did not reference lead context");

  console.log("Smoke test passed");
}

main().then(() => {
  child.kill();
}).catch((error) => {
  console.error(error);
  child.kill();
  process.exitCode = 1;
});
