"use strict";

/**
 * Lint runner.
 *
 * Wraps ESLint so `npm run lint` works without callers memorising the file list,
 * and so the command degrades to a clear message rather than a stack trace when
 * dev dependencies are not installed (Render installs them, but a bare clone may
 * not have run `npm install` yet).
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const eslintBin = path.join(root, "node_modules", ".bin", "eslint");

if (!fs.existsSync(eslintBin)) {
  console.error("ESLint is not installed. Run `npm install` first.");
  process.exit(1);
}

const targets = [
  "server/underwriting",
  "assets/underwriting-common.js",
  "assets/underwriting-dashboard.js",
  "assets/underwriting-intake.js",
  "assets/underwriting-case.js",
  "assets/underwriting-admin.js",
  "tests",
  "scripts/lint.js",
  "scripts/syntax-check.js",
  "scripts/format-check.js",
  "scripts/typecheck.js"
];

const result = spawnSync(eslintBin, targets, { stdio: "inherit", cwd: root });
process.exit(result.status === null ? 1 : result.status);
