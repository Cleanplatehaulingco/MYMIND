const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const databaseUrl = process.env.DATABASE_URL;
const schemaPath = path.resolve(__dirname, '..', 'db', 'schema.sql');

if (!fs.existsSync(schemaPath)) {
  console.error(`Missing schema file: ${schemaPath}`);
  process.exit(1);
}

if (!databaseUrl) {
  console.error('DATABASE_URL is required to run the Postgres migration.');
  process.exit(1);
}

const result = spawnSync('psql', [databaseUrl, '-v', 'ON_ERROR_STOP=1', '-f', schemaPath], { stdio: 'inherit' });

if (result.error) {
  console.error('Unable to execute psql. Install the Postgres client or run this migration from an environment that has psql available.');
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status || 0);
