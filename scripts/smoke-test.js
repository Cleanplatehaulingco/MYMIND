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
  await request("/api/reset", { method: "POST" });
  const initial = await request("/api/leads");
  if (initial.leads.length < 5) throw new Error("Expected seeded leads");
  const resources = await request("/api/resources/life-insurance");
  if (!resources.playbooks?.length || !resources.objections?.length) throw new Error("Expected life insurance resources");
  const enterprise = await request("/api/enterprise/summary");
  if (!enterprise.agents?.length || !enterprise.campaigns?.length) throw new Error("Expected enterprise agency data");
  if (enterprise.metrics.agencyProjectedPremium <= 0) throw new Error("Expected projected premium metrics");

  const importCsv = "name,phone,email,state,product,source,lastTouch,notes,consent\nPilot Lead,555-9999,pilot@example.com,TX,Mortgage protection,Old CRM import,2026-06-01,Homeowner no-show with mortgage context,Web form opt-in recorded";
  const preview = await request("/api/leads/import-preview", { method: "POST", body: { csv: importCsv } });
  if (preview.summary.validLeads !== 1) throw new Error("Expected import preview to validate one lead");
  const committed = await request("/api/leads/import-commit", { method: "POST", body: { csv: importCsv } });
  if (committed.metrics.total <= initial.metrics.total) throw new Error("Expected committed import to increase lead count");
  const rescored = await request("/api/leads/rescore", { method: "POST" });
  if (!rescored.scored?.length) throw new Error("Expected rescored leads");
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
