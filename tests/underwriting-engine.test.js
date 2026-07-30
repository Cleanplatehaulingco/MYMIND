"use strict";

/**
 * Carrier Navigator — rule engine unit tests.
 *
 * Uses the Node built-in test runner (`node --test`) because this repository
 * ships with zero runtime and dev dependencies. Run with `npm run test:unit`.
 *
 * These tests pin the boundaries that decide real placements: exact issue ages,
 * exact build limits, and exact lookback edges. If a boundary convention ever
 * changes, these fail loudly rather than quietly re-placing clients.
 */

const test = require("node:test");
const assert = require("node:assert/strict");

const engine = require("../server/underwriting/engine");
const store = require("../server/underwriting/store");
const dates = require("../server/underwriting/dates");
const { seedDemoData } = require("../server/underwriting/seed");

const AS_OF = "2026-07-30";

/** Seeded record IDs are organization-scoped; see server/underwriting/seed.js. */
const DEMO_LEVEL_CASE = "org-demo-case-demo-level";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function carrier(overrides = {}) {
  return { id: "carrier-test", displayName: "Test Carrier", abbreviation: "TEST", preferredOrder: 1, ...overrides };
}

function product(overrides = {}) {
  return {
    id: "product-test",
    carrierId: "carrier-test",
    name: "Test Product",
    productType: "Final expense whole life",
    minIssueAge: 50,
    maxIssueAge: 85,
    minFaceAmount: 2000,
    maxFaceAmount: 25000,
    defaultBenefitType: "LEVEL",
    tobaccoConfig: { lookbackMonths: null, marijuanaTreatedAs: "unspecified" },
    effectiveDate: "2026-01-01",
    active: true,
    ...overrides
  };
}

function chart(overrides = {}) {
  return {
    id: "chart-test",
    productId: "product-test",
    name: "Test chart",
    status: "verified",
    effectiveDate: "2026-01-01",
    expirationDate: null,
    sourceDocumentId: "doc-1",
    sourcePage: "p.1",
    ...overrides
  };
}

function chartRow(overrides = {}) {
  return {
    id: "row-64",
    chartId: "chart-test",
    heightInches: 64,
    minWeight: 100,
    maxWeight: 200,
    ageMin: null,
    ageMax: null,
    sex: "any",
    tobaccoClass: "any",
    priority: 0,
    status: "verified",
    sourcePage: "p.1",
    ...overrides
  };
}

function ruleVersion(overrides = {}) {
  return {
    id: "rulever-test",
    ruleId: "rule-test",
    version: 1,
    status: "verified",
    name: "Test rule",
    category: "medical",
    priority: 50,
    effectiveStartDate: "2026-01-01",
    effectiveEndDate: null,
    applicableStates: [],
    conditionGroup: { operator: "AND", conditions: [], groups: [] },
    requiredFields: [],
    outcome: { result: "GRADED" },
    explanationTemplate: "",
    followUpQuestions: [],
    active: true,
    ...overrides
  };
}

/** Date of birth that produces exactly `age` on AS_OF. */
function dobForAge(age) {
  const [year, month, day] = AS_OF.split("-").map(Number);
  return `${year - age}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function snapshot(overrides = {}) {
  const products = overrides.products || [{
    product: product(),
    carrier: carrier(),
    states: [{ productId: "product-test", state: "TX", available: true, verified: true }],
    charts: [chart()],
    chartRows: [chartRow()],
    ruleVersions: []
  }];
  return {
    asOf: AS_OF,
    case: { id: "case-1", requestedFaceAmount: 10000, conditionScreening: { screenedAll: true, screenedKeys: [] } },
    client: { dateOfBirth: dobForAge(65), state: "TX", sex: "female" },
    build: { heightFeet: 5, heightInches: 4, weightPounds: 150 },
    tobacco: { neverUsed: true, products: {} },
    conditions: [],
    answers: [],
    medications: [],
    functional: {},
    ...overrides,
    products
  };
}

const only = (result) => result.results[0];

// ---------------------------------------------------------------------------
// Issue age boundaries
// ---------------------------------------------------------------------------

test("age exactly at the minimum issue age is eligible", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ client: { dateOfBirth: dobForAge(50), state: "TX", sex: "female" } })));
  assert.equal(result.checks.age.status, "pass");
  assert.equal(result.status, "LEVEL");
});

test("age one year below the minimum issue age is ineligible", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ client: { dateOfBirth: dobForAge(49), state: "TX", sex: "female" } })));
  assert.equal(result.checks.age.status, "fail");
  assert.equal(result.status, "INELIGIBLE");
  assert.match(result.checks.age.explanation, /below this product's verified minimum issue age of 50/);
});

test("age exactly at the maximum issue age is eligible", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ client: { dateOfBirth: dobForAge(85), state: "TX", sex: "female" } })));
  assert.equal(result.checks.age.status, "pass");
  assert.equal(result.status, "LEVEL");
});

test("age one year above the maximum issue age is ineligible", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ client: { dateOfBirth: dobForAge(86), state: "TX", sex: "female" } })));
  assert.equal(result.checks.age.status, "fail");
  assert.equal(result.status, "INELIGIBLE");
});

test("a missing date of birth reports incomplete rather than guessing an age", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ client: { state: "TX", sex: "female" } })));
  assert.equal(result.checks.age.status, "incomplete");
  assert.equal(result.status, "INCOMPLETE");
  assert.ok(result.missingInformation.some((item) => item.field === "client.dateOfBirth"));
});

// ---------------------------------------------------------------------------
// Build chart boundaries
// ---------------------------------------------------------------------------

test("weight exactly at the build-chart maximum passes", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ build: { heightFeet: 5, heightInches: 4, weightPounds: 200 } })));
  assert.equal(result.checks.build.status, "pass");
  assert.equal(result.status, "LEVEL");
});

test("weight one pound above the build-chart maximum fails", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ build: { heightFeet: 5, heightInches: 4, weightPounds: 201 } })));
  assert.equal(result.checks.build.status, "fail");
  assert.equal(result.status, "INELIGIBLE");
  assert.match(result.checks.build.explanation, /exceeds this product's verified build limit of 200 lb/);
});

test("weight exactly at the build-chart minimum passes and one pound below fails", () => {
  const atMinimum = only(engine.evaluateSnapshot(snapshot({ build: { heightFeet: 5, heightInches: 4, weightPounds: 100 } })));
  assert.equal(atMinimum.checks.build.status, "pass");
  const belowMinimum = only(engine.evaluateSnapshot(snapshot({ build: { heightFeet: 5, heightInches: 4, weightPounds: 99 } })));
  assert.equal(belowMinimum.checks.build.status, "fail");
});

test("missing weight reports incomplete, not a build failure", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ build: { heightFeet: 5, heightInches: 4 } })));
  assert.equal(result.checks.build.status, "incomplete");
  assert.equal(result.status, "INCOMPLETE");
  assert.ok(result.missingInformation.some((item) => item.field === "build.weightPounds"));
});

test("missing height reports incomplete, not a build failure", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ build: { weightPounds: 150 } })));
  assert.equal(result.checks.build.status, "incomplete");
  assert.ok(result.missingInformation.some((item) => item.field === "build.heightInches"));
});

test("a height with no chart row returns no verified rule rather than a pass or a failure", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ build: { heightFeet: 6, heightInches: 2, weightPounds: 150 } })));
  assert.equal(result.checks.build.status, "no-verified-rule");
  assert.ok(result.unverifiedAreas.includes("build"));
});

// ---------------------------------------------------------------------------
// Lookback boundaries
// ---------------------------------------------------------------------------

function lookbackSnapshot(lastEpisodeDate, boundary = "inclusive") {
  return snapshot({
    conditions: [{ id: "c1", conditionKey: "heartAttack", presence: "present", lastEpisodeDate }],
    products: [{
      product: product(),
      carrier: carrier(),
      states: [{ productId: "product-test", state: "TX", available: true, verified: true }],
      charts: [chart()],
      chartRows: [chartRow()],
      ruleVersions: [ruleVersion({
        conditionGroup: {
          operator: "AND",
          conditions: [
            { field: "condition.heartAttack.present", operator: "isTrue" },
            { field: "condition.heartAttack.lastEpisodeDate", operator: "withinLookback", value: 24, boundary }
          ],
          groups: []
        },
        requiredFields: ["condition.heartAttack.lastEpisodeDate"],
        outcome: { result: "GRADED" }
      })]
    }]
  });
}

test("an event exactly on the two-year lookback boundary is inside an inclusive window", () => {
  // AS_OF 2026-07-30 minus 24 months = 2024-07-30, the boundary date itself.
  const result = only(engine.evaluateSnapshot(lookbackSnapshot("2024-07-30", "inclusive")));
  assert.equal(result.status, "GRADED");
});

test("an event exactly on the two-year lookback boundary is outside an exclusive window", () => {
  const result = only(engine.evaluateSnapshot(lookbackSnapshot("2024-07-30", "exclusive")));
  assert.equal(result.status, "LEVEL");
});

test("an event one day inside the lookback period triggers the rule", () => {
  const result = only(engine.evaluateSnapshot(lookbackSnapshot("2024-07-31")));
  assert.equal(result.status, "GRADED");
  assert.equal(result.triggeredRules.length, 1);
});

test("an event one day outside the lookback period does not trigger the rule", () => {
  const result = only(engine.evaluateSnapshot(lookbackSnapshot("2024-07-29")));
  assert.equal(result.status, "LEVEL");
  assert.equal(result.triggeredRules.length, 0);
});

test("a missing event date is reported as incomplete, never treated as outside the lookback", () => {
  const result = only(engine.evaluateSnapshot(lookbackSnapshot(null)));
  assert.equal(result.status, "INCOMPLETE");
  assert.ok(result.missingInformation.some((item) => item.field === "condition.heartAttack.lastEpisodeDate"));
});

test("a missing diagnosis date required by a rule holds the product at incomplete", () => {
  const snap = snapshot({
    conditions: [{ id: "c1", conditionKey: "diabetes", presence: "present" }],
    products: [{
      product: product(),
      carrier: carrier(),
      states: [{ productId: "product-test", state: "TX", available: true, verified: true }],
      charts: [chart()],
      chartRows: [chartRow()],
      ruleVersions: [ruleVersion({
        conditionGroup: { operator: "AND", conditions: [{ field: "condition.diabetes.present", operator: "isTrue" }], groups: [] },
        requiredFields: ["condition.diabetes.diagnosisDate"],
        outcome: { result: "GRADED" },
        followUpQuestions: [{ key: "dx", field: "condition.diabetes.diagnosisDate", text: "When were you diagnosed with diabetes?" }]
      })]
    }]
  });
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.status, "INCOMPLETE");
  assert.ok(result.missingInformation.some((item) => item.field === "condition.diabetes.diagnosisDate"));
  assert.ok(result.followUpQuestions.some((question) => question.text.includes("diagnosed with diabetes")));
});

test("date helpers agree with the documented boundary convention", () => {
  assert.equal(dates.monthsSince("2024-07-30", AS_OF), 24);
  assert.equal(dates.withinLookback("2024-07-30", 24, AS_OF, "inclusive"), true);
  assert.equal(dates.withinLookback("2024-07-30", 24, AS_OF, "exclusive"), false);
  assert.equal(dates.withinLookback("2024-07-31", 24, AS_OF), true);
  assert.equal(dates.withinLookback("2024-07-29", 24, AS_OF), false);
  // A missing date is UNKNOWN, not "outside".
  assert.equal(dates.withinLookback(null, 24, AS_OF), null);
});

// ---------------------------------------------------------------------------
// Rule status handling
// ---------------------------------------------------------------------------

function withRules(ruleVersions, extra = {}) {
  return snapshot({
    ...extra,
    products: [{
      product: product(),
      carrier: carrier(),
      states: [{ productId: "product-test", state: "TX", available: true, verified: true }],
      charts: [chart()],
      chartRows: [chartRow()],
      ruleVersions
    }]
  });
}

test("conflicting verified rules resolve to the most restrictive outcome", () => {
  const result = only(engine.evaluateSnapshot(withRules([
    ruleVersion({ id: "v-level", outcome: { result: "LEVEL" }, priority: 10, conditionGroup: { operator: "AND", conditions: [{ field: "client.state", operator: "equals", value: "TX" }], groups: [] } }),
    ruleVersion({ id: "v-inelig", outcome: { result: "INELIGIBLE" }, priority: 90, conditionGroup: { operator: "AND", conditions: [{ field: "client.state", operator: "equals", value: "TX" }], groups: [] } })
  ])));
  assert.equal(result.status, "INELIGIBLE");
  assert.equal(result.triggeredRules.length, 2);
});

test("a hard ineligibility overrides an otherwise level eligibility", () => {
  const result = only(engine.evaluateSnapshot(withRules([
    ruleVersion({
      id: "v-knockout",
      priority: 100,
      outcome: { result: "INELIGIBLE" },
      conditionGroup: { operator: "AND", conditions: [{ field: "functional.hospice", operator: "isTrue" }], groups: [] }
    })
  ], { functional: { hospice: true } })));
  assert.equal(result.status, "INELIGIBLE");
});

test("draft rule versions are ignored", () => {
  const result = only(engine.evaluateSnapshot(withRules([
    ruleVersion({
      status: "draft",
      outcome: { result: "INELIGIBLE" },
      conditionGroup: { operator: "AND", conditions: [{ field: "client.state", operator: "equals", value: "TX" }], groups: [] }
    })
  ])));
  // The draft's INELIGIBLE outcome is not applied and the rule is not triggered.
  assert.equal(result.triggeredRules.length, 0);
  assert.notEqual(result.status, "INELIGIBLE");
});

test("retired rule versions are ignored", () => {
  const result = only(engine.evaluateSnapshot(withRules([
    ruleVersion({
      status: "retired",
      outcome: { result: "INELIGIBLE" },
      conditionGroup: { operator: "AND", conditions: [{ field: "client.state", operator: "equals", value: "TX" }], groups: [] }
    })
  ])));
  assert.equal(result.triggeredRules.length, 0);
  assert.notEqual(result.status, "INELIGIBLE");
});

test("a rule outside its effective window is ignored", () => {
  const result = only(engine.evaluateSnapshot(withRules([
    ruleVersion({
      effectiveStartDate: "2027-01-01",
      outcome: { result: "INELIGIBLE" },
      conditionGroup: { operator: "AND", conditions: [{ field: "client.state", operator: "equals", value: "TX" }], groups: [] }
    })
  ])));
  assert.equal(result.triggeredRules.length, 0);
  assert.notEqual(result.status, "INELIGIBLE");
});

test("a rule limited to other states does not apply", () => {
  const result = only(engine.evaluateSnapshot(withRules([
    ruleVersion({
      applicableStates: ["FL"],
      outcome: { result: "INELIGIBLE" },
      conditionGroup: { operator: "AND", conditions: [{ field: "client.state", operator: "equals", value: "TX" }], groups: [] }
    })
  ])));
  assert.equal(result.triggeredRules.length, 0);
  assert.notEqual(result.status, "INELIGIBLE");
});

test("recorded health history with no medical rules loaded reports no verified rule, not a pass", () => {
  const snap = withRules([], { conditions: [{ id: "c1", conditionKey: "diabetes", presence: "present", diagnosisDate: "2015-01-01" }] });
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.status, "NO_VERIFIED_RULE");
  assert.equal(result.statusColor, "gray");
  assert.ok(result.unverifiedAreas.includes("medical"));
});

test("a product with nothing configured at all reports no verified rule", () => {
  const snap = snapshot({
    products: [{
      product: { id: "product-bare", carrierId: "carrier-test", name: "Bare product", active: true },
      carrier: carrier(),
      states: [],
      charts: [],
      chartRows: [],
      ruleVersions: []
    }]
  });
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.status, "NO_VERIFIED_RULE");
});

test("a clean client with no health history is evaluated on the hard checks alone", () => {
  // No conditions reported, so there is nothing for a medical rule to say. The
  // product still flags that no medical rules were consulted.
  const result = only(engine.evaluateSnapshot(withRules([])));
  assert.equal(result.status, "LEVEL");
  assert.ok(result.unverifiedAreas.includes("medical"));
});

// ---------------------------------------------------------------------------
// State availability and face amount
// ---------------------------------------------------------------------------

test("a state outside the product's availability list is ineligible", () => {
  const result = only(engine.evaluateSnapshot(snapshot({ client: { dateOfBirth: dobForAge(65), state: "CA", sex: "female" } })));
  assert.equal(result.checks.state.status, "fail");
  assert.equal(result.status, "INELIGIBLE");
  assert.match(result.checks.state.explanation, /not recorded as available in CA/);
});

test("a product with no stored state list reports no verified rule for state", () => {
  const snap = snapshot();
  snap.products[0].states = [];
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.checks.state.status, "no-verified-rule");
});

test("a requested face amount above the product maximum is ineligible", () => {
  const snap = snapshot();
  snap.case.requestedFaceAmount = 35000;
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.checks.faceAmount.status, "fail");
  assert.equal(result.status, "INELIGIBLE");
  assert.match(result.checks.faceAmount.explanation, /exceeds this product's verified maximum face amount of \$25,000/);
  // The maximum stays visible so the agent can offer a lower amount.
  assert.equal(result.maxFaceAmount, 25000);
});

test("a requested face amount below the product minimum is ineligible", () => {
  const snap = snapshot();
  snap.case.requestedFaceAmount = 1000;
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.checks.faceAmount.status, "fail");
});

// ---------------------------------------------------------------------------
// Tobacco classification
// ---------------------------------------------------------------------------

test("with no configured lookback, any recorded tobacco use classifies as tobacco", () => {
  const snap = snapshot({ tobacco: { neverUsed: false, products: { cigarettes: true }, lastUsedDate: "2000-01-01" } });
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.tobaccoClass, "tobacco");
});

test("with a configured lookback, a quit date outside the window classifies as non-tobacco", () => {
  const snap = snapshot({ tobacco: { neverUsed: false, products: { cigarettes: true }, lastUsedDate: "2020-01-01" } });
  snap.products[0].product.tobaccoConfig = { lookbackMonths: 12, marijuanaTreatedAs: "unspecified" };
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.tobaccoClass, "non-tobacco");
});

test("a configured lookback with no quit date reports incomplete", () => {
  const snap = snapshot({ tobacco: { neverUsed: false, products: { cigarettes: true } } });
  snap.products[0].product.tobaccoConfig = { lookbackMonths: 12, marijuanaTreatedAs: "unspecified" };
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.checks.tobacco.status, "incomplete");
  assert.equal(result.status, "INCOMPLETE");
});

test("marijuana-only use with no configured classification refers to the underwriter", () => {
  const snap = snapshot({ tobacco: { neverUsed: false, products: { marijuana: true } } });
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.status, "REFER");
});

// ---------------------------------------------------------------------------
// Unknown vs known-false
// ---------------------------------------------------------------------------

test("an unscreened condition is unknown, so a rule referencing it reports incomplete", () => {
  const snap = withRules([
    ruleVersion({
      outcome: { result: "INELIGIBLE" },
      conditionGroup: { operator: "AND", conditions: [{ field: "condition.dialysis.present", operator: "isTrue" }], groups: [] }
    })
  ]);
  snap.case.conditionScreening = { screenedAll: false, screenedKeys: [] };
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.status, "INCOMPLETE");
  assert.ok(result.missingInformation.some((item) => item.field === "condition.dialysis.present"));
});

test("a screened-and-denied condition is known-false, so the rule does not fire", () => {
  const snap = withRules([
    ruleVersion({
      outcome: { result: "INELIGIBLE" },
      conditionGroup: { operator: "AND", conditions: [{ field: "condition.dialysis.present", operator: "isTrue" }], groups: [] }
    })
  ]);
  snap.case.conditionScreening = { screenedAll: true, screenedKeys: [] };
  const result = only(engine.evaluateSnapshot(snap));
  assert.equal(result.status, "LEVEL");
});

// ---------------------------------------------------------------------------
// Contradictions
// ---------------------------------------------------------------------------

test("contradictory answers are reported without changing the placement engine's inputs", () => {
  const snap = snapshot({
    tobacco: { neverUsed: true, products: { cigarettes: true } },
    conditions: [
      { id: "c1", conditionKey: "insulinUse", presence: "present" },
      { id: "c2", conditionKey: "diabetes", presence: "none" }
    ]
  });
  const output = engine.evaluateSnapshot(snap);
  assert.ok(output.contradictions.some((item) => /Never used/i.test(item.message)));
  assert.ok(output.contradictions.some((item) => /Insulin use is recorded but diabetes/i.test(item.message)));
});

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

test("results rank Level before Graded before Modified before Refer before Incomplete before Ineligible", () => {
  const statuses = ["INELIGIBLE", "INCOMPLETE", "REFER", "MODIFIED", "GRADED", "LEVEL", "NO_VERIFIED_RULE"];
  const results = statuses.map((status, index) => ({
    status,
    missingInformation: [],
    unverifiedAreas: [],
    meetsRequestedFaceAmount: true,
    followUpQuestions: [],
    preferredOrder: index,
    carrierName: `Carrier ${index}`,
    productName: "P"
  }));
  const ranked = engine.rankResults(results).map((item) => item.status);
  assert.deepEqual(ranked, ["LEVEL", "GRADED", "MODIFIED", "REFER", "INCOMPLETE", "INELIGIBLE", "NO_VERIFIED_RULE"]);
});

test("within the same status, a complete result outranks one with missing information", () => {
  const ranked = engine.rankResults([
    { status: "LEVEL", missingInformation: [{ field: "a" }], unverifiedAreas: [], meetsRequestedFaceAmount: true, followUpQuestions: [], preferredOrder: 1, carrierName: "Incomplete one", productName: "P" },
    { status: "LEVEL", missingInformation: [], unverifiedAreas: [], meetsRequestedFaceAmount: true, followUpQuestions: [], preferredOrder: 2, carrierName: "Complete one", productName: "P" }
  ]);
  assert.equal(ranked[0].carrierName, "Complete one");
});

test("a product meeting the requested face amount outranks one that does not", () => {
  const ranked = engine.rankResults([
    { status: "LEVEL", missingInformation: [], unverifiedAreas: [], meetsRequestedFaceAmount: false, followUpQuestions: [], preferredOrder: 1, carrierName: "Short", productName: "P" },
    { status: "LEVEL", missingInformation: [], unverifiedAreas: [], meetsRequestedFaceAmount: true, followUpQuestions: [], preferredOrder: 2, carrierName: "Meets", productName: "P" }
  ]);
  assert.equal(ranked[0].carrierName, "Meets");
});

// ---------------------------------------------------------------------------
// Versioning, reproducibility, and tenancy
// ---------------------------------------------------------------------------

function seededStore(organizationId = "org-demo") {
  const data = {};
  seedDemoData(data, organizationId);
  return data;
}

test("a stored evaluation reproduces its original result after the rules change", () => {
  const data = seededStore();
  const user = { id: "user-1", role: "agent" };
  const evaluation = store.runEvaluation(data, DEMO_LEVEL_CASE, "org-demo", user, { asOf: AS_OF });
  const originalTop = evaluation.productEvaluations[0].status;

  // Publish a knockout that would make every product ineligible today.
  const productId = store.collection(data, "products", "org-demo")[0].id;
  const carrierId = store.collection(data, "carriers", "org-demo")[0].id;
  store.insert(data, "rules", { id: "rule-new", organizationId: "org-demo", carrierId, productId, name: "Everything is a knockout", category: "knockout", priority: 999, active: true, createdAt: store.nowISO() });
  store.insert(data, "ruleVersions", ruleVersion({
    id: "rulever-new",
    ruleId: "rule-new",
    organizationId: "org-demo",
    outcome: { result: "INELIGIBLE" },
    conditionGroup: { operator: "AND", conditions: [{ field: "client.state", operator: "exists" }], groups: [] }
  }));

  const reproduced = store.reproduceEvaluation(evaluation);
  assert.equal(reproduced.results[0].status, originalTop);
  assert.deepEqual(reproduced.results, evaluation.productEvaluations);

  // A fresh evaluation does pick up the new rule, so the two differ on purpose.
  const fresh = store.runEvaluation(data, DEMO_LEVEL_CASE, "org-demo", user, { asOf: AS_OF });
  const affected = fresh.productEvaluations.find((item) => item.productId === productId);
  assert.equal(affected.status, "INELIGIBLE");
});

test("editing a verified rule creates a new draft instead of mutating the verified version", () => {
  const data = seededStore();
  const user = { id: "admin-1", role: "admin" };
  // Pick a verified version whose outcome is not already the edited value, so
  // the assertion below can actually detect a mutation.
  const verified = store.collection(data, "ruleVersions", "org-demo")
    .find((version) => version.status === "verified" && version.outcome.result !== "INELIGIBLE");
  const originalOutcome = verified.outcome.result;
  const ruleId = verified.ruleId;

  const draft = store.createRuleDraft(data, ruleId, "org-demo", { ...verified, outcome: { result: "INELIGIBLE" }, demo: true }, user);
  assert.equal(draft.status, "draft");
  assert.equal(draft.version, verified.version + 1);
  assert.equal(draft.outcome.result, "INELIGIBLE");

  // The verified version is untouched and still the one that evaluates.
  const stillVerified = store.findById(data, "ruleVersions", verified.id, "org-demo");
  assert.equal(stillVerified.status, "verified");
  assert.equal(stillVerified.outcome.result, originalOutcome);

  // Verifying the draft retires the previous verified version.
  const result = store.verifyRuleVersion(data, draft.id, "org-demo", user);
  assert.equal(result.status, "verified");
  assert.equal(store.findById(data, "ruleVersions", verified.id, "org-demo").status, "retired");
});

test("a rule version cannot be verified without an effective date", () => {
  const data = seededStore();
  const user = { id: "admin-1", role: "admin" };
  const ruleId = store.collection(data, "rules", "org-demo")[0].id;
  const draft = store.createRuleDraft(data, ruleId, "org-demo", { effectiveStartDate: null, demo: true }, user);
  const result = store.verifyRuleVersion(data, draft.id, "org-demo", user);
  assert.ok(result.error);
  assert.match(result.error, /effective start date/);
});

test("a non-demo rule version cannot be verified without a source document", () => {
  const data = seededStore();
  const user = { id: "admin-1", role: "admin" };
  const ruleId = store.collection(data, "rules", "org-demo")[0].id;
  const draft = store.createRuleDraft(data, ruleId, "org-demo", { effectiveStartDate: "2026-01-01", sourceDocumentId: null }, user);
  const result = store.verifyRuleVersion(data, draft.id, "org-demo", user);
  assert.ok(result.error);
  assert.match(result.error, /source document/);
});

test("organizations are isolated: one tenant cannot read or evaluate another's case", () => {
  const data = {};
  seedDemoData(data, "org-a");
  seedDemoData(data, "org-b");

  const aCases = store.collection(data, "cases", "org-a");
  const bCases = store.collection(data, "cases", "org-b");
  assert.ok(aCases.length > 0 && bCases.length > 0);
  aCases.forEach((record) => assert.equal(record.organizationId, "org-a"));

  // Seeded identifiers are organization-scoped, so no two tenants share a record ID.
  const aIds = new Set(aCases.map((record) => record.id));
  bCases.forEach((record) => assert.ok(!aIds.has(record.id), `case id ${record.id} is shared across tenants`));

  const aCaseId = aCases[0].id;
  // Reading org A's case as org B must fail.
  assert.equal(store.caseBundle(data, aCaseId, "org-b"), null);
  assert.equal(store.buildSnapshot(data, aCaseId, "org-b"), null);
  assert.equal(store.runEvaluation(data, aCaseId, "org-b", { id: "u", role: "agent" }), null);

  // Org A's own evaluation only ever sees org A's carriers.
  const evaluation = store.runEvaluation(data, aCaseId, "org-a", { id: "u", role: "agent" }, { asOf: AS_OF });
  evaluation.snapshot.products.forEach((entry) => {
    assert.equal(entry.product.organizationId, "org-a");
    assert.equal(entry.carrier.organizationId, "org-a");
  });

  // Cross-tenant updates are rejected.
  assert.equal(store.update(data, "cases", aCaseId, "org-b", { status: "closed" }), null);
});

test("every seeded demo record is labelled as fictional", () => {
  const data = seededStore();
  ["products", "buildCharts", "buildChartRows", "rules", "ruleVersions"].forEach((collectionName) => {
    const rows = store.collection(data, collectionName, "org-demo");
    assert.ok(rows.length > 0, `${collectionName} should be seeded`);
    rows.forEach((row) => {
      assert.equal(row.demo, true, `${collectionName} row ${row.id} must be flagged demo`);
      assert.equal(row.demoNotice, store.DEMO_NOTICE);
    });
  });
});

test("the ten requested carriers are seeded and AHL and UHL are flagged for name confirmation", () => {
  const data = seededStore();
  const carriers = store.collection(data, "carriers", "org-demo");
  assert.equal(carriers.length, 10);
  const flagged = carriers.filter((row) => row.legalNameNeedsConfirmation).map((row) => row.abbreviation).sort();
  assert.deepEqual(flagged, ["AHL", "UHL"]);
  // No legal entity name is invented for any carrier.
  carriers.forEach((row) => assert.equal(row.legalName, ""));
});

test("the evaluation output always carries the placement disclaimer and never a probability", () => {
  const output = engine.evaluateSnapshot(snapshot());
  assert.equal(output.disclaimer, engine.PLACEMENT_DISCLAIMER);
  assert.match(output.disclaimer, /carrier makes the final decision/i);
  const serialized = JSON.stringify(output);
  assert.ok(!/approvalProbability|approvalChance|percentApproved/i.test(serialized));
});
