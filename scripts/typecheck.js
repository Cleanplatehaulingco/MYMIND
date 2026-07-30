"use strict";

/**
 * Type-check runner.
 *
 * Runs TypeScript in checkJS mode over the Carrier Navigator module (see
 * tsconfig.json). Nothing is emitted — this is a correctness gate only.
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const tscBin = path.join(root, "node_modules", ".bin", "tsc");

if (!fs.existsSync(tscBin)) {
  console.error("TypeScript is not installed. Run `npm install` first.");
  process.exit(1);
}

const result = spawnSync(tscBin, ["--noEmit", "-p", "tsconfig.json"], { stdio: "inherit", cwd: root });
if (result.status === 0) console.log("Type check passed.");
process.exit(result.status === null ? 1 : result.status);
