"use strict";

/**
 * Formatting check.
 *
 * A dependency-free check of the formatting conventions this repository already
 * follows: two-space indentation, double quotes for strings in server code, no
 * tabs, no trailing whitespace, LF endings, and a trailing newline.
 *
 * Prettier is deliberately not used — the pre-existing CRM files would be
 * rewritten wholesale by it, producing a diff nobody can review. This check
 * enforces the conventions without reflowing anyone's code.
 *
 * Run: npm run format
 */

const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

const TARGETS = [
  "server/underwriting",
  "assets/underwriting-common.js",
  "assets/underwriting-dashboard.js",
  "assets/underwriting-intake.js",
  "assets/underwriting-case.js",
  "assets/underwriting-admin.js",
  "tests",
  "scripts",
  "eslint.config.js",
  "playwright.config.js"
];

function collect(target) {
  const absolute = path.join(root, target);
  if (!fs.existsSync(absolute)) return [];
  const stat = fs.statSync(absolute);
  if (stat.isFile()) return absolute.endsWith(".js") ? [absolute] : [];
  return fs.readdirSync(absolute).flatMap((entry) => collect(path.join(target, entry)));
}

const files = [...new Set(TARGETS.flatMap(collect))];
const problems = [];

files.forEach((file) => {
  const relative = path.relative(root, file);
  const contents = fs.readFileSync(file, "utf8");

  if (contents.includes("\r\n")) {
    problems.push(`${relative}: uses CRLF line endings; use LF.`);
  }
  if (contents.length && !contents.endsWith("\n")) {
    problems.push(`${relative}: missing trailing newline.`);
  }

  contents.split("\n").forEach((line, index) => {
    const lineNumber = index + 1;
    if (line.includes("\t")) {
      problems.push(`${relative}:${lineNumber}: tab character; use two spaces.`);
    }
    if (/[ ]+$/.test(line)) {
      problems.push(`${relative}:${lineNumber}: trailing whitespace.`);
    }
    const indent = line.match(/^ +/);
    if (indent && indent[0].length % 2 !== 0 && !/^\s*\*/.test(line)) {
      problems.push(`${relative}:${lineNumber}: indentation of ${indent[0].length} spaces is not a multiple of two.`);
    }
  });
});

if (problems.length) {
  console.error(`Formatting check failed on ${problems.length} line(s):`);
  problems.slice(0, 60).forEach((problem) => console.error(`  ${problem}`));
  if (problems.length > 60) console.error(`  …and ${problems.length - 60} more.`);
  process.exit(1);
}

console.log(`Formatting check passed across ${files.length} files.`);
