"use strict";

/**
 * ESLint configuration.
 *
 * Scoped to the Carrier Navigator module, its browser assets, and its tests.
 * The pre-existing CRM files (server/index.js, assets/app.js) predate any lint
 * tooling in this repository and are left out on purpose — retrofitting them is
 * a separate change and would bury real findings in new code under thousands of
 * pre-existing warnings.
 */

module.exports = [
  {
    files: ["server/underwriting/**/*.js", "scripts/lint.js", "scripts/syntax-check.js", "scripts/format-check.js", "scripts/typecheck.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "commonjs",
      globals: {
        require: "readonly",
        module: "writable",
        exports: "writable",
        process: "readonly",
        console: "readonly",
        __dirname: "readonly",
        Buffer: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        URL: "readonly"
      }
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-undef": "error",
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "smart"],
      "no-implicit-coercion": ["error", { allow: ["!!"] }],
      "no-console": ["error", { allow: ["error", "warn", "log"] }],
      "no-throw-literal": "error",
      "no-return-await": "error",
      curly: ["error", "multi-line"]
    }
  },
  {
    files: ["assets/underwriting*.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: {
        window: "readonly",
        document: "readonly",
        fetch: "readonly",
        Node: "readonly",
        Event: "readonly",
        URLSearchParams: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        console: "readonly"
      }
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "no-undef": "error",
      "no-var": "error",
      "prefer-const": "error",
      eqeqeq: ["error", "smart"]
    }
  },
  {
    files: ["tests/**/*.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "commonjs",
      globals: {
        require: "readonly",
        module: "writable",
        process: "readonly",
        console: "readonly",
        __dirname: "readonly"
      }
    },
    rules: {
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-undef": "error",
      "no-var": "error",
      "prefer-const": "error"
    }
  }
];
