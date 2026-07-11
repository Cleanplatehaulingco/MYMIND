const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const required = [
  "package.json",
  "server/index.js",
  "render.yaml",
  "data/seed.json",
  "data/life-insurance-resources.json",
  "scripts/postgres-smoke-test.js",
  "scripts/migrate-postgres.js",
  "db/schema.sql",
  "server/storage.js"
  "data/life-insurance-resources.json"
];

const missing = required.filter((file) => !fs.existsSync(path.join(root, file)));

if (missing.length) {
  console.error("Render deploy verification failed. Missing required root files:");
  missing.forEach((file) => console.error(`- ${file}`));
  console.error("Fix: deploy the branch/commit that contains the Revenue Atlas AI app files, not the initial .gitkeep-only commit.");
  process.exit(1);
}

console.log("Render deploy files verified:");
required.forEach((file) => console.log(`- ${file}`));
