const http = require("node:http");
const { spawn, spawnSync } = require("node:child_process");

const requirePostgres = process.env.REQUIRE_POSTGRES_SMOKE === "true";
const databaseUrl = process.env.DATABASE_URL || "";
const port = Number(process.env.TEST_PORT || 5107);
const baseURL = `http://127.0.0.1:${port}`;

function skip(message) {
  const prefix = requirePostgres ? "Postgres smoke test failed" : "Postgres smoke test skipped";
  console.warn(`${prefix}: ${message}`);
  process.exit(requirePostgres ? 1 : 0);
}

if (!databaseUrl) skip("DATABASE_URL is not set.");

const psqlCheck = spawnSync("psql", ["--version"], { encoding: "utf8" });
if (psqlCheck.error) skip("psql is not installed or not available on PATH.");

const migration = spawnSync(process.execPath, ["scripts/migrate-postgres.js"], {
  env: { ...process.env, DATABASE_URL: databaseUrl },
  encoding: "utf8",
  stdio: "pipe"
});
if (migration.status !== 0) {
  console.error(migration.stdout || "");
  console.error(migration.stderr || "");
  throw new Error("Postgres migration failed before smoke test.");
}

const child = spawn(process.execPath, ["server/index.js"], {
  env: { ...process.env, PORT: String(port), DB_PROVIDER: "postgres", DATABASE_URL: databaseUrl },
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
  for (let i = 0; i < 50; i += 1) {
    try {
      await request("/api/healthz");
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw new Error("Postgres-backed server did not start in time.");
}

async function main() {
  await waitForServer();
  const status = await request("/api/storage/status");
  if (status.provider !== "postgres" || status.mode !== "postgres-psql-adapter") throw new Error("Expected Postgres storage adapter status.");
  await request("/api/reset", { method: "POST" });
  const initial = await request("/api/leads");
  if (!initial.leads?.length) throw new Error("Expected seeded Postgres leads after reset.");
  const csv = "name,phone,email,state,product,source,lastTouch,notes,consent\nPostgres Pilot,555-1010,pg@example.com,TX,Mortgage protection,Postgres smoke,2026-06-13,Postgres adapter smoke lead,Web form opt-in recorded";
  const committed = await request("/api/leads/import-commit", { method: "POST", body: { csv } });
  if (committed.metrics.total <= initial.metrics.total) throw new Error("Expected Postgres import to increase lead count.");
  const workflows = await request("/api/workflows");
  if (!Array.isArray(workflows.tasks)) throw new Error("Expected workflow task array from Postgres-backed app.");
  const owner = await request("/api/owner/control-tower");
  if (!owner.ownerSummary) throw new Error("Expected owner control tower from Postgres-backed app.");
  console.log("Postgres smoke test passed");
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
}).finally(() => {
  child.kill();
});
