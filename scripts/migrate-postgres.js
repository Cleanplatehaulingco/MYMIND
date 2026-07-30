const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const databaseUrl = process.env.DATABASE_URL;
const root = path.resolve(__dirname, '..');
const schemaPath = path.join(root, 'db', 'schema.sql');
const migrationsDir = path.join(root, 'db', 'migrations');

if (!fs.existsSync(schemaPath)) {
  console.error(`Missing schema file: ${schemaPath}`);
  process.exit(1);
}

if (!databaseUrl) {
  console.error('DATABASE_URL is required to run the Postgres migration.');
  process.exit(1);
}

// Base schema first, then numbered migrations in filename order. Every file is
// idempotent (CREATE TABLE IF NOT EXISTS), so re-running is safe.
const files = [schemaPath];
if (fs.existsSync(migrationsDir)) {
  fs.readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .forEach((name) => files.push(path.join(migrationsDir, name)));
}

for (const file of files) {
  console.log(`Applying ${path.relative(root, file)}`);
  const result = spawnSync('psql', [databaseUrl, '-v', 'ON_ERROR_STOP=1', '-f', file], { stdio: 'inherit' });

  if (result.error) {
    console.error('Unable to execute psql. Install the Postgres client or run this migration from an environment that has psql available.');
    console.error(result.error.message);
    process.exit(1);
  }

  if (result.status) {
    console.error(`Migration failed: ${path.relative(root, file)}`);
    process.exit(result.status);
  }
}

console.log(`Applied ${files.length} SQL file(s).`);
process.exit(0);
