"use strict";

/**
 * Syntax check across every JavaScript file in the project.
 *
 * Replaces the previous hard-coded `node --check` chain, which had to be edited
 * by hand whenever a file was added and silently stopped covering anything that
 * was forgotten.
 *
 * One trap worth documenting: `node --check some-file.js` EXITS 0 for a file
 * containing `import`, even when the file has a real syntax error — Node detects
 * module syntax and skips the CommonJS parse. Browser ES modules are therefore
 * copied to a temporary `.mjs` file, where `--check` does validate them.
 *
 * Run: npm run check
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const SKIP_DIRECTORIES = new Set(["node_modules", ".git", "test-results", "playwright-report", "data"]);
const MODULE_SYNTAX = /^\s*(import\s|export\s|import\s*\()/m;

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP_DIRECTORIES.has(entry.name)) return [];
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(absolute);
    return entry.isFile() && entry.name.endsWith(".js") ? [absolute] : [];
  });
}

function checkFile(file, isModule) {
  if (!isModule) {
    return spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  }
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "syntax-"));
  const temporary = path.join(directory, `${path.basename(file, ".js")}.mjs`);
  try {
    fs.copyFileSync(file, temporary);
    return spawnSync(process.execPath, ["--check", temporary], { encoding: "utf8" });
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

const files = walk(root);
const failures = [];
let moduleCount = 0;

files.forEach((file) => {
  const relative = path.relative(root, file);
  const isModule = MODULE_SYNTAX.test(fs.readFileSync(file, "utf8"));
  if (isModule) moduleCount += 1;
  const result = checkFile(file, isModule);
  if (result.status !== 0) {
    failures.push(`${relative}\n${(result.stderr || "").split("\n").slice(0, 5).join("\n")}`);
  }
});

if (failures.length) {
  console.error(`Syntax check failed for ${failures.length} file(s):`);
  failures.forEach((failure) => console.error(failure));
  process.exit(1);
}

console.log(`Syntax check passed across ${files.length} JavaScript files (${moduleCount} ES modules).`);
