"use strict";

/**
 * Carrier Navigator — demonstration seed data.
 *
 * EVERY underwriting value in this file is invented. No real carrier's issue
 * ages, face amounts, build limits, state availability, lookback periods, or
 * benefit structures are reproduced here, because publishing a guess as a
 * carrier guideline would get clients placed wrong.
 *
 * The ten carrier RECORDS are real names supplied by the platform owner, but
 * every record is marked `verificationStatus: "unverified"` and every product,
 * build chart, and rule carries the DEMO_NOTICE so it renders with a fictional-
 * data banner. Real guidelines are entered through /admin or imported from
 * verified carrier documents.
 */

const { DEMO_NOTICE, root, newId, nowISO } = require("./store");

const DEMO_ORG = "org-demo";

/**
 * Carrier names supplied by the platform owner.
 *
 * `legalNameNeedsConfirmation` marks carriers where only an abbreviation was
 * supplied — the engine will not guess what "AHL" or "UHL" expands to, and the
 * admin UI blocks marking such a carrier verified until a human enters the
 * legal issuing company name.
 */
const CARRIER_SEEDS = [
  { abbreviation: "AMERICO", displayName: "Americo", preferredOrder: 1 },
  { abbreviation: "TRANS", displayName: "Transamerica", preferredOrder: 2 },
  { abbreviation: "RNA", displayName: "Royal Neighbors of America", preferredOrder: 3 },
  { abbreviation: "OCC", displayName: "Occidental Life", preferredOrder: 4 },
  { abbreviation: "AETNA", displayName: "Aetna", preferredOrder: 5 },
  { abbreviation: "AHL", displayName: "AHL", preferredOrder: 6, legalNameNeedsConfirmation: true },
  { abbreviation: "UHL", displayName: "UHL", preferredOrder: 7, legalNameNeedsConfirmation: true },
  { abbreviation: "BALT", displayName: "Baltimore Life", preferredOrder: 8 },
  { abbreviation: "MOO", displayName: "Mutual of Omaha", preferredOrder: 9 },
  { abbreviation: "LBL", displayName: "Liberty Bankers Life", preferredOrder: 10 }
];

/** Fictional issue-age / face-amount / lookback settings, varied so demos differ. */
const DEMO_PRODUCT_PROFILES = [
  { minIssueAge: 50, maxIssueAge: 85, minFace: 2000, maxFace: 25000, tobaccoLookback: null, defaultBenefitType: "LEVEL" },
  { minIssueAge: 45, maxIssueAge: 85, minFace: 1000, maxFace: 50000, tobaccoLookback: 12, defaultBenefitType: "LEVEL" },
  { minIssueAge: 50, maxIssueAge: 80, minFace: 5000, maxFace: 30000, tobaccoLookback: 24, defaultBenefitType: "LEVEL" },
  { minIssueAge: 40, maxIssueAge: 85, minFace: 2500, maxFace: 35000, tobaccoLookback: null, defaultBenefitType: "LEVEL" },
  { minIssueAge: 50, maxIssueAge: 89, minFace: 2000, maxFace: 20000, tobaccoLookback: 12, defaultBenefitType: "GRADED" },
  { minIssueAge: 55, maxIssueAge: 85, minFace: 3000, maxFace: 25000, tobaccoLookback: null, defaultBenefitType: "LEVEL" },
  { minIssueAge: 50, maxIssueAge: 85, minFace: 2000, maxFace: 40000, tobaccoLookback: 24, defaultBenefitType: "LEVEL" },
  { minIssueAge: 45, maxIssueAge: 80, minFace: 5000, maxFace: 25000, tobaccoLookback: null, defaultBenefitType: "LEVEL" },
  { minIssueAge: 45, maxIssueAge: 85, minFace: 2000, maxFace: 40000, tobaccoLookback: 12, defaultBenefitType: "LEVEL" },
  { minIssueAge: 50, maxIssueAge: 85, minFace: 1000, maxFace: 30000, tobaccoLookback: null, defaultBenefitType: "LEVEL" }
];

const DEMO_STATES = ["TX", "FL", "GA", "NC", "OH", "TN", "AZ", "PA", "MI", "AL", "SC", "IN", "MO", "KY", "OK"];

/**
 * Seed identifiers are scoped to the organization that owns them. Without this
 * two tenants seeded in the same store would share record IDs, and an ID-based
 * lookup could resolve to the wrong tenant's row even though every query is
 * organization-filtered.
 */
function scopedId(organizationId, base) {
  return `${organizationId}-${base}`;
}

function demoFields(extra = {}) {
  return { demo: true, demoNotice: DEMO_NOTICE, verificationStatus: "unverified", ...extra };
}

/**
 * Fictional build table. Uses a BMI-derived curve purely so the demo has
 * plausible-looking numbers to test boundaries against — it is not any carrier's
 * chart and is labelled as fictional everywhere it appears.
 */
function demoBuildRows(chartId, organizationId, offset) {
  const rows = [];
  for (let height = 58; height <= 78; height += 1) {
    const maxWeight = Math.round(((height * height) * 40) / 703) + offset;
    const minWeight = Math.round(((height * height) * 17) / 703);
    rows.push({
      id: `${chartId}-h${height}`,
      organizationId,
      chartId,
      heightInches: height,
      minWeight,
      maxWeight,
      ageMin: null,
      ageMax: null,
      sex: "any",
      tobaccoClass: "any",
      priority: 0,
      status: "verified",
      sourcePage: "DEMO p.1",
      ...demoFields(),
      createdAt: nowISO()
    });
  }
  return rows;
}

/** Fictional rule templates. Each returns a full rule + verified version pair. */
function demoRuleTemplates(productIndex) {
  const templates = [
    {
      key: "hospice",
      name: "DEMO — Hospice care is a knockout",
      category: "knockout",
      priority: 100,
      conditionGroup: { operator: "OR", conditions: [
        { field: "condition.hospice.present", operator: "isTrue" },
        { field: "functional.hospice", operator: "isTrue" }
      ], groups: [] },
      requiredFields: [],
      outcome: { result: "INELIGIBLE" },
      explanationTemplate: "Hospice care is recorded, which this demo product treats as a knockout.",
      followUpQuestions: []
    },
    {
      key: "nursing-home",
      name: "DEMO — Nursing-home residence is a knockout",
      category: "knockout",
      priority: 100,
      conditionGroup: { operator: "OR", conditions: [
        { field: "condition.nursingHomeResidence.present", operator: "isTrue" },
        { field: "functional.nursingHome", operator: "isTrue" }
      ], groups: [] },
      requiredFields: [],
      outcome: { result: "INELIGIBLE" },
      explanationTemplate: "Nursing-home residence is recorded, which this demo product treats as a knockout.",
      followUpQuestions: [{ key: "nursingHome", field: "functional.nursingHome", text: "Does the client live in a nursing home or assisted-living facility?" }]
    },
    {
      key: "dialysis",
      name: "DEMO — Dialysis is a knockout",
      category: "medical",
      priority: 95,
      conditionGroup: { operator: "AND", conditions: [{ field: "condition.dialysis.present", operator: "isTrue" }], groups: [] },
      requiredFields: [],
      outcome: { result: "INELIGIBLE" },
      explanationTemplate: "Dialysis is recorded, which this demo product treats as a knockout.",
      followUpQuestions: []
    },
    {
      key: "heart-attack-24",
      name: "DEMO — Heart attack within 24 months",
      category: "medical",
      priority: 60,
      conditionGroup: { operator: "AND", conditions: [
        { field: "condition.heartAttack.present", operator: "isTrue" },
        { field: "condition.heartAttack.lastEpisodeDate", operator: "withinLookback", value: 24, boundary: "inclusive" }
      ], groups: [] },
      requiredFields: ["condition.heartAttack.lastEpisodeDate"],
      outcome: { result: "GRADED" },
      explanationTemplate: "A heart attack is recorded on {{condition.heartAttack.lastEpisodeDate}}, inside this demo product's 24-month lookback.",
      followUpQuestions: [{ key: "heartAttackDate", field: "condition.heartAttack.lastEpisodeDate", text: "When was the most recent heart attack?" }]
    },
    {
      key: "oxygen",
      name: "DEMO — Continuous oxygen use",
      category: "medical",
      priority: 70,
      conditionGroup: { operator: "AND", conditions: [
        { field: "condition.oxygenUse.present", operator: "isTrue" },
        { field: "condition.oxygenUse.answers.oxygenPattern", operator: "in", value: ["Continuous", "Nighttime only"] }
      ], groups: [] },
      requiredFields: ["condition.oxygenUse.answers.oxygenPattern"],
      outcome: { result: "MODIFIED" },
      explanationTemplate: "Oxygen use is recorded as {{condition.oxygenUse.answers.oxygenPattern}}, which this demo product places as modified.",
      followUpQuestions: [{ key: "oxygenPattern", field: "condition.oxygenUse.answers.oxygenPattern", text: "Was the oxygen prescribed continuously or only temporarily?" }]
    },
    {
      key: "cancer-24",
      name: "DEMO — Cancer treatment completed within 24 months",
      category: "medical",
      priority: 65,
      conditionGroup: { operator: "AND", conditions: [
        { field: "condition.cancer.present", operator: "isTrue" },
        { field: "condition.cancer.answers.treatmentEndDate", operator: "withinLookback", value: 24, boundary: "inclusive" }
      ], groups: [] },
      requiredFields: ["condition.cancer.answers.treatmentEndDate"],
      outcome: { result: "GRADED" },
      explanationTemplate: "Cancer treatment ended {{condition.cancer.answers.treatmentEndDate}}, inside this demo product's 24-month lookback.",
      followUpQuestions: [
        { key: "cancerTreatmentEnd", field: "condition.cancer.answers.treatmentEndDate", text: "When was cancer treatment completed?" },
        { key: "cancerRecurrence", field: "condition.cancer.answers.recurrence", text: "Have you had a recurrence?" }
      ]
    },
    {
      key: "diabetes-a1c",
      name: "DEMO — Diabetes with elevated A1C",
      category: "medical",
      priority: 50,
      conditionGroup: { operator: "AND", conditions: [
        { field: "condition.diabetes.present", operator: "isTrue" },
        { field: "condition.diabetes.answers.a1c", operator: "greaterThan", value: 9 }
      ], groups: [] },
      requiredFields: ["condition.diabetes.answers.a1c"],
      outcome: { result: "GRADED" },
      explanationTemplate: "The most recent A1C of {{condition.diabetes.answers.a1c}} is above this demo product's fictional threshold of 9.",
      followUpQuestions: [{ key: "a1c", field: "condition.diabetes.answers.a1c", text: "What was your most recent A1C?" }]
    },
    {
      key: "insulin-neuropathy",
      name: "DEMO — Insulin use with diabetic complications",
      category: "medical",
      priority: 55,
      conditionGroup: { operator: "AND", conditions: [{ field: "condition.insulinUse.present", operator: "isTrue" }], groups: [
        { operator: "OR", conditions: [
          { field: "condition.neuropathy.present", operator: "isTrue" },
          { field: "condition.retinopathy.present", operator: "isTrue" },
          { field: "condition.kidneyComplications.present", operator: "isTrue" }
        ], groups: [] }
      ] },
      requiredFields: [],
      outcome: { result: "MODIFIED" },
      explanationTemplate: "Insulin use plus a recorded diabetic complication places this demo product as modified.",
      followUpQuestions: [{ key: "complications", field: "condition.neuropathy.present", text: "Have you experienced neuropathy, kidney problems, or vision complications?" }]
    },
    {
      key: "pending",
      name: "DEMO — Pending testing or surgery refers to underwriting",
      category: "medical",
      priority: 80,
      conditionGroup: { operator: "OR", conditions: [
        { field: "condition.pendingDiagnosticTesting.present", operator: "isTrue" },
        { field: "condition.pendingSurgery.present", operator: "isTrue" }
      ], groups: [] },
      requiredFields: [],
      outcome: { result: "REFER" },
      explanationTemplate: "Pending testing or surgery is recorded, so this demo product refers the case to an underwriter.",
      followUpQuestions: [{ key: "pending", field: "condition.pendingDiagnosticTesting.present", text: "Is any testing or surgery currently pending?" }]
    },
    {
      key: "adl",
      name: "DEMO — Two or more ADL limitations",
      category: "functional",
      priority: 75,
      conditionGroup: { operator: "AND", conditions: [{ field: "functional.adlCount", operator: "greaterThanOrEqual", value: 2 }], groups: [] },
      requiredFields: [],
      outcome: { result: "MODIFIED" },
      explanationTemplate: "Two or more activities of daily living need assistance, which this demo product places as modified.",
      followUpQuestions: []
    }
  ];

  // Products 8 and 9 (0-indexed) intentionally receive NO rules and NO build
  // chart, so the dashboard demonstrates the gray "no verified rules" state.
  if (productIndex >= 8) return [];
  // The first three templates are knockouts every demo product keeps; the rest
  // vary by carrier so ranked demo results differ from one another.
  return templates.filter((_, index) => index < 3 || (index + productIndex) % 3 !== 0);
}

function seedDemoData(store, organizationId = DEMO_ORG) {
  const data = root(store);
  const existing = data.carriers.filter((row) => row.organizationId === organizationId && !row.deletedAt);
  if (existing.length) return { seeded: false, reason: "Carrier records already exist for this organization." };

  const createdAt = nowISO();

  CARRIER_SEEDS.forEach((seed, index) => {
    const carrierId = scopedId(organizationId, `carrier-${seed.abbreviation.toLowerCase()}`);
    const profile = DEMO_PRODUCT_PROFILES[index];

    data.carriers.push({
      id: carrierId,
      organizationId,
      abbreviation: seed.abbreviation,
      displayName: seed.displayName,
      // Left blank on purpose: the legal issuing entity is a business fact an
      // administrator must supply. The app will not guess it.
      legalName: "",
      legalNameNeedsConfirmation: seed.legalNameNeedsConfirmation === true,
      logoUrl: "",
      agentPortalUrl: "",
      eApplicationUrl: "",
      contractingNotes: "",
      adminNotes: seed.legalNameNeedsConfirmation
        ? "Only the abbreviation was supplied. An administrator must confirm the legal company name before this carrier is marked verified."
        : "Administrator must confirm the legal issuing company name, agent portal URL, and e-application URL.",
      enabled: true,
      verificationStatus: "unverified",
      preferredOrder: seed.preferredOrder,
      createdAt
    });

    const productId = scopedId(organizationId, `product-${seed.abbreviation.toLowerCase()}-demo`);
    data.products.push({
      id: productId,
      organizationId,
      carrierId,
      name: `DEMO Final Expense Whole Life (${seed.displayName})`,
      issuingCompany: "",
      productType: "Final expense whole life",
      minIssueAge: profile.minIssueAge,
      maxIssueAge: profile.maxIssueAge,
      minFaceAmount: profile.minFace,
      maxFaceAmount: profile.maxFace,
      benefitTypes: ["LEVEL", "GRADED", "MODIFIED"],
      tobaccoClasses: ["tobacco", "non-tobacco"],
      tobaccoConfig: {
        lookbackMonths: profile.tobaccoLookback,
        marijuanaTreatedAs: "unspecified"
      },
      defaultBenefitType: profile.defaultBenefitType,
      eApplicationUrl: "",
      effectiveDate: "2026-01-01",
      expirationDate: null,
      active: true,
      ...demoFields(),
      createdAt
    });

    DEMO_STATES.forEach((state) => {
      data.stateAvailability.push({
        id: `${productId}-${state}`,
        organizationId,
        productId,
        state,
        available: true,
        // Verified-as-demo: the flag is what makes the engine actually run the
        // state check, while `demo` keeps the fictional-data banner on it.
        verified: true,
        ...demoFields(),
        createdAt
      });
    });

    // Products 8+ get no chart, demonstrating the "no verified build rule" path.
    if (index < 8) {
      const chartId = scopedId(organizationId, `chart-${seed.abbreviation.toLowerCase()}-demo`);
      data.buildCharts.push({
        id: chartId,
        organizationId,
        productId,
        name: `DEMO build chart — ${seed.displayName}`,
        status: "verified",
        effectiveDate: "2026-01-01",
        expirationDate: null,
        sourceDocumentId: null,
        sourcePage: "DEMO p.1",
        amputationAdjustmentNotes: "Demo chart: no amputation adjustment is configured. An administrator must enter the carrier's actual handling.",
        ...demoFields(),
        createdAt
      });
      demoBuildRows(chartId, organizationId, (index % 4) * 5).forEach((row) => data.buildChartRows.push(row));
    }

    demoRuleTemplates(index).forEach((template) => {
      const ruleId = scopedId(organizationId, `rule-${seed.abbreviation.toLowerCase()}-${template.key}`);
      data.rules.push({
        id: ruleId,
        organizationId,
        carrierId,
        productId,
        name: template.name,
        category: template.category,
        priority: template.priority,
        active: true,
        ...demoFields(),
        createdAt
      });
      data.ruleVersions.push({
        id: `${ruleId}-v1`,
        organizationId,
        ruleId,
        version: 1,
        status: "verified",
        name: template.name,
        category: template.category,
        priority: template.priority,
        effectiveStartDate: "2026-01-01",
        effectiveEndDate: null,
        applicableStates: [],
        conditionGroup: template.conditionGroup,
        requiredFields: template.requiredFields,
        outcome: template.outcome,
        explanationTemplate: template.explanationTemplate,
        followUpQuestions: template.followUpQuestions,
        sourceDocumentId: null,
        sourcePage: "DEMO",
        adminNotes: "Fictional rule created for demonstration. Replace with a verified carrier guideline before using with clients.",
        demo: true,
        demoNotice: DEMO_NOTICE,
        createdAt,
        createdBy: "seed",
        verifiedAt: createdAt,
        verifiedBy: "seed"
      });
    });
  });

  seedDemoCases(data, organizationId, createdAt);
  seedGuidelineAlerts(data, organizationId, createdAt);

  return { seeded: true, carriers: CARRIER_SEEDS.length };
}

function seedDemoCases(data, organizationId, createdAt) {
  // --- Demo client 1: complete intake that should land on a level result ------
  data.clients.push({
    id: scopedId(organizationId, "client-demo-level"),
    organizationId,
    firstName: "Margaret",
    lastName: "Demo-Fictional",
    phone: "555-0148",
    dateOfBirth: "1958-04-12",
    state: "TX",
    sex: "female",
    leadId: null,
    demo: true,
    demoNotice: DEMO_NOTICE,
    createdAt
  });
  data.cases.push({
    id: scopedId(organizationId, "case-demo-level"),
    organizationId,
    clientId: scopedId(organizationId, "client-demo-level"),
    leadId: null,
    status: "ready",
    requestedFaceAmount: 15000,
    monthlyBudget: 95,
    conditionScreening: { screenedAll: true, screenedKeys: [] },
    createdBy: "seed",
    demo: true,
    demoNotice: DEMO_NOTICE,
    createdAt,
    updatedAt: createdAt
  });
  data.builds.push({
    id: scopedId(organizationId, "build-demo-level"),
    organizationId,
    caseId: scopedId(organizationId, "case-demo-level"),
    heightFeet: 5,
    heightInches: 4,
    weightPounds: 155,
    recentUnexplainedWeightLoss: false,
    weightLossPounds: null,
    amputation: false,
    createdAt
  });
  data.tobaccoHistories.push({
    id: scopedId(organizationId, "tobacco-demo-level"),
    organizationId,
    caseId: scopedId(organizationId, "case-demo-level"),
    neverUsed: true,
    products: { cigarettes: false, cigars: false, pipe: false, chewingTobacco: false, nicotineReplacement: false, vaping: false, marijuana: false },
    lastUsedDate: null,
    frequency: "",
    createdAt
  });
  data.medicalConditions.push({
    id: scopedId(organizationId, "cond-demo-level-diabetes"),
    organizationId,
    caseId: scopedId(organizationId, "case-demo-level"),
    conditionKey: "diabetes",
    presence: "present",
    diagnosisDate: "2012-06-01",
    lastEpisodeDate: null,
    lastHospitalizationDate: null,
    treatment: "Oral medication and diet",
    medication: "Metformin",
    currentStatus: "Controlled",
    complications: [],
    notes: "Fictional demo record.",
    approximateDates: {},
    createdAt
  });
  data.conditionAnswers.push(
    { id: scopedId(organizationId, "ans-demo-level-a1c"), organizationId, conditionId: scopedId(organizationId, "cond-demo-level-diabetes"), questionKey: "a1c", value: 6.4, createdAt },
    { id: scopedId(organizationId, "ans-demo-level-a1cdate"), organizationId, conditionId: scopedId(organizationId, "cond-demo-level-diabetes"), questionKey: "a1cDate", value: "2026-05-02", createdAt },
    { id: scopedId(organizationId, "ans-demo-level-type"), organizationId, conditionId: scopedId(organizationId, "cond-demo-level-diabetes"), questionKey: "diabetesType", value: "Type 2", createdAt }
  );
  data.medications.push({
    id: scopedId(organizationId, "med-demo-level-1"),
    organizationId,
    caseId: scopedId(organizationId, "case-demo-level"),
    name: "Metformin",
    dosage: "500 mg",
    frequency: "Twice daily",
    reasonPrescribed: "Type 2 diabetes",
    startDate: "2012-06-15",
    endDate: null,
    active: true,
    reasonUnknown: false,
    createdAt
  });
  data.functionalStatuses.push({
    id: scopedId(organizationId, "func-demo-level"),
    organizationId,
    caseId: scopedId(organizationId, "case-demo-level"),
    needsHelpBathing: false,
    needsHelpDressing: false,
    needsHelpEating: false,
    needsHelpToileting: false,
    needsHelpTransferring: false,
    needsHelpWalking: false,
    usesWheelchair: false,
    usesWalker: false,
    bedbound: false,
    homeHealthcare: false,
    assistedLiving: false,
    nursingHome: false,
    hospice: false,
    createdAt
  });

  // --- Demo client 2: deliberately incomplete intake --------------------------
  data.clients.push({
    id: scopedId(organizationId, "client-demo-missing"),
    organizationId,
    firstName: "Harold",
    lastName: "Demo-Sample",
    phone: "555-0172",
    dateOfBirth: "1954-09-30",
    state: "FL",
    sex: "male",
    leadId: null,
    demo: true,
    demoNotice: DEMO_NOTICE,
    createdAt
  });
  data.cases.push({
    id: scopedId(organizationId, "case-demo-missing"),
    organizationId,
    clientId: scopedId(organizationId, "client-demo-missing"),
    leadId: null,
    status: "in-progress",
    requestedFaceAmount: 20000,
    monthlyBudget: 120,
    // Nothing has been screened wholesale, so unrecorded conditions stay UNKNOWN.
    conditionScreening: { screenedAll: false, screenedKeys: ["hospice", "nursingHomeResidence", "dialysis"] },
    createdBy: "seed",
    demo: true,
    demoNotice: DEMO_NOTICE,
    createdAt,
    updatedAt: createdAt
  });
  data.builds.push({
    id: scopedId(organizationId, "build-demo-missing"),
    organizationId,
    caseId: scopedId(organizationId, "case-demo-missing"),
    heightFeet: 5,
    heightInches: 10,
    weightPounds: 232,
    recentUnexplainedWeightLoss: false,
    weightLossPounds: null,
    amputation: false,
    createdAt
  });
  data.tobaccoHistories.push({
    id: scopedId(organizationId, "tobacco-demo-missing"),
    organizationId,
    caseId: scopedId(organizationId, "case-demo-missing"),
    neverUsed: false,
    products: { cigarettes: true, cigars: false, pipe: false, chewingTobacco: false, nicotineReplacement: false, vaping: false, marijuana: false },
    // Quit date deliberately absent: products with a configured lookback report INCOMPLETE.
    lastUsedDate: null,
    frequency: "About half a pack per day",
    createdAt
  });
  data.medicalConditions.push(
    {
      id: scopedId(organizationId, "cond-demo-missing-heart"),
      organizationId,
      caseId: scopedId(organizationId, "case-demo-missing"),
      conditionKey: "heartAttack",
      presence: "present",
      // Episode date deliberately absent: drives the "hospitalization/event date is missing" demo.
      diagnosisDate: "2021-03-01",
      lastEpisodeDate: null,
      lastHospitalizationDate: null,
      treatment: "Stent placement",
      medication: "",
      currentStatus: "Unknown",
      complications: [],
      notes: "Fictional demo record with intentionally missing dates.",
      approximateDates: {},
      createdAt
    },
    {
      id: scopedId(organizationId, "cond-demo-missing-oxygen"),
      organizationId,
      caseId: scopedId(organizationId, "case-demo-missing"),
      conditionKey: "oxygenUse",
      presence: "present",
      diagnosisDate: null,
      lastEpisodeDate: null,
      lastHospitalizationDate: null,
      treatment: "",
      medication: "",
      currentStatus: "Unknown",
      complications: [],
      notes: "Fictional demo record. Oxygen pattern not yet asked.",
      approximateDates: {},
      createdAt
    }
  );
  data.medications.push({
    id: scopedId(organizationId, "med-demo-missing-1"),
    organizationId,
    caseId: scopedId(organizationId, "case-demo-missing"),
    name: "Furosemide",
    dosage: "Unknown",
    frequency: "Daily",
    reasonPrescribed: "",
    startDate: null,
    endDate: null,
    active: true,
    // Demonstrates that a medication never implies a diagnosis on its own.
    reasonUnknown: true,
    createdAt
  });
  data.functionalStatuses.push({
    id: scopedId(organizationId, "func-demo-missing"),
    organizationId,
    caseId: scopedId(organizationId, "case-demo-missing"),
    needsHelpBathing: false,
    needsHelpDressing: false,
    needsHelpEating: false,
    needsHelpToileting: false,
    needsHelpTransferring: false,
    needsHelpWalking: true,
    usesWheelchair: false,
    usesWalker: true,
    bedbound: false,
    homeHealthcare: false,
    assistedLiving: false,
    nursingHome: false,
    hospice: false,
    createdAt
  });
}

function seedGuidelineAlerts(data, organizationId, createdAt) {
  data.guidelineAlerts.push(
    {
      id: newId("alert"),
      organizationId,
      severity: "action-required",
      title: "All carrier guidelines are demonstration data",
      message: "Every carrier, product, build chart, and rule in this workspace is fictional demonstration data. Load verified carrier field-underwriting guides through /admin before using results with clients.",
      createdAt,
      acknowledgedAt: null
    },
    {
      id: newId("alert"),
      organizationId,
      severity: "action-required",
      title: "Two carriers need a legal company name",
      message: "AHL and UHL were supplied as abbreviations only. An administrator must enter each legal issuing company name before those carriers can be marked verified.",
      createdAt,
      acknowledgedAt: null
    },
    {
      id: newId("alert"),
      organizationId,
      severity: "info",
      title: "Two demo products have no rules or build chart",
      message: "Mutual of Omaha and Liberty Bankers Life demo products were seeded without rules or build charts so the gray \"no verified rules available\" state is visible on the results page.",
      createdAt,
      acknowledgedAt: null
    }
  );
}

module.exports = { CARRIER_SEEDS, DEMO_ORG, DEMO_STATES, seedDemoData };
