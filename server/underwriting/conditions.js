"use strict";

/**
 * Carrier Navigator — structured medical condition catalog.
 *
 * This catalog defines WHICH facts the intake can capture. It deliberately
 * contains no underwriting judgement: nothing here says whether a condition is
 * acceptable to any carrier. Eligibility is decided only by administrator-entered
 * rules in `underwritingRuleVersions`.
 *
 * `followUps` are the structured questions the intake offers for a condition.
 * A rule may require any of them via `requiredFields`.
 */

const CONDITION_CATEGORIES = [
  "Endocrine",
  "Cardiovascular",
  "Neurological",
  "Respiratory",
  "Oncology",
  "Renal",
  "Autoimmune",
  "Behavioral health",
  "Hepatic",
  "Infectious disease",
  "Functional",
  "Pending"
];

/** Follow-up question templates reused across conditions. */
const COMMON_FOLLOW_UPS = {
  diagnosisDate: { key: "diagnosisDate", type: "date", label: "When were you diagnosed?" },
  lastEpisodeDate: { key: "lastEpisodeDate", type: "date", label: "When was your most recent episode or event?" },
  lastHospitalizationDate: { key: "lastHospitalizationDate", type: "date", label: "When were you last hospitalized for this?" },
  treatment: { key: "treatment", type: "text", label: "What treatment have you received?" },
  medication: { key: "medication", type: "text", label: "What medication do you take for this?" },
  currentStatus: {
    key: "currentStatus",
    type: "select",
    label: "What is the current status?",
    options: ["Controlled", "Uncontrolled", "In remission", "Resolved", "Under investigation", "Unknown"]
  },
  complications: { key: "complications", type: "multi", label: "Any complications?", options: [] }
};

function condition(key, label, category, extraFollowUps = [], options = {}) {
  return {
    key,
    label,
    category,
    /** Aliases improve the searchable picker. Never used for rule matching. */
    aliases: options.aliases || [],
    /**
     * Conditions flagged `knockoutCandidate` are surfaced early in Quick Intake
     * Mode. This is a UI ordering hint only — it has no effect on eligibility.
     */
    knockoutCandidate: Boolean(options.knockoutCandidate),
    followUps: [
      COMMON_FOLLOW_UPS.diagnosisDate,
      COMMON_FOLLOW_UPS.currentStatus,
      COMMON_FOLLOW_UPS.treatment,
      COMMON_FOLLOW_UPS.medication,
      COMMON_FOLLOW_UPS.lastEpisodeDate,
      COMMON_FOLLOW_UPS.lastHospitalizationDate,
      ...extraFollowUps
    ]
  };
}

const CONDITIONS = [
  condition("diabetes", "Diabetes", "Endocrine", [
    { key: "a1c", type: "number", label: "What was your most recent A1C?" },
    { key: "a1cDate", type: "date", label: "When was that A1C drawn?" },
    { key: "ageAtDiagnosis", type: "number", label: "How old were you when you were diagnosed?" },
    { key: "diabetesType", type: "select", label: "Type 1 or Type 2?", options: ["Type 1", "Type 2", "Gestational", "Unknown"] }
  ], { aliases: ["sugar", "diabetic", "dm"], knockoutCandidate: true }),

  condition("insulinUse", "Insulin use", "Endocrine", [
    { key: "insulinStartDate", type: "date", label: "When did you start insulin?" },
    { key: "insulinAgeStarted", type: "number", label: "How old were you when insulin started?" },
    { key: "dailyUnits", type: "number", label: "Roughly how many units per day?" }
  ], { aliases: ["insulin", "lantus", "novolog"], knockoutCandidate: true }),

  condition("neuropathy", "Neuropathy", "Endocrine", [], { aliases: ["nerve damage", "numbness"] }),
  condition("retinopathy", "Retinopathy", "Endocrine", [], { aliases: ["eye damage", "vision complication"] }),
  condition("kidneyComplications", "Kidney complications from diabetes", "Renal", [], { aliases: ["nephropathy"] }),

  condition("heartAttack", "Heart attack", "Cardiovascular", [
    { key: "eventCount", type: "number", label: "How many heart attacks have you had?" }
  ], { aliases: ["mi", "myocardial infarction", "cardiac arrest"], knockoutCandidate: true }),

  condition("congestiveHeartFailure", "Congestive heart failure", "Cardiovascular", [
    { key: "ejectionFraction", type: "number", label: "Do you know your ejection fraction?" }
  ], { aliases: ["chf", "heart failure"], knockoutCandidate: true }),

  condition("coronaryArteryDisease", "Coronary artery disease", "Cardiovascular", [], { aliases: ["cad", "blocked arteries"] }),
  condition("angina", "Angina", "Cardiovascular", [], { aliases: ["chest pain", "nitroglycerin"] }),
  condition("heartSurgery", "Heart surgery", "Cardiovascular", [
    { key: "procedureType", type: "text", label: "What procedure was performed?" },
    { key: "procedureDate", type: "date", label: "When was the procedure?" }
  ], { aliases: ["bypass", "stent", "cabg", "valve"] }),
  condition("pacemaker", "Pacemaker or defibrillator", "Cardiovascular", [
    { key: "implantDate", type: "date", label: "When was it implanted?" }
  ], { aliases: ["icd", "defibrillator"] }),
  condition("atrialFibrillation", "Atrial fibrillation", "Cardiovascular", [], { aliases: ["afib", "a-fib", "irregular heartbeat"] }),

  condition("stroke", "Stroke", "Neurological", [
    { key: "eventCount", type: "number", label: "How many strokes have you had?" },
    { key: "residualDeficits", type: "boolean", label: "Are there any lasting effects?" }
  ], { aliases: ["cva", "brain attack"], knockoutCandidate: true }),
  condition("tia", "TIA (mini-stroke)", "Neurological", [
    { key: "eventCount", type: "number", label: "How many TIAs have you had?" }
  ], { aliases: ["mini stroke", "transient ischemic attack"] }),

  condition("copd", "COPD", "Respiratory", [], { aliases: ["chronic obstructive pulmonary disease", "chronic bronchitis"], knockoutCandidate: true }),
  condition("emphysema", "Emphysema", "Respiratory", [], { aliases: ["lung disease"] }),
  condition("oxygenUse", "Oxygen use", "Respiratory", [
    { key: "oxygenPattern", type: "select", label: "Was the oxygen prescribed continuously or only temporarily?", options: ["Continuous", "Nighttime only", "Temporary/as-needed", "Unknown"] },
    { key: "oxygenStartDate", type: "date", label: "When did you start using oxygen?" },
    { key: "oxygenEndDate", type: "date", label: "If it stopped, when?" }
  ], { aliases: ["o2", "oxygen tank", "concentrator"], knockoutCandidate: true }),

  condition("cancer", "Cancer", "Oncology", [
    { key: "cancerSite", type: "text", label: "What type of cancer?" },
    { key: "treatmentEndDate", type: "date", label: "When was cancer treatment completed?" },
    { key: "recurrence", type: "boolean", label: "Have you had a recurrence?" },
    { key: "stageAtDiagnosis", type: "text", label: "What stage was it at diagnosis?" },
    { key: "metastatic", type: "boolean", label: "Did it spread to other organs?" }
  ], { aliases: ["tumor", "carcinoma", "chemotherapy", "radiation"], knockoutCandidate: true }),

  condition("multipleSclerosis", "Multiple sclerosis", "Neurological", [], { aliases: ["ms"] }),
  condition("kidneyDisease", "Kidney disease", "Renal", [
    { key: "ckdStage", type: "text", label: "What stage of kidney disease?" }
  ], { aliases: ["ckd", "renal failure"] }),
  condition("dialysis", "Dialysis", "Renal", [
    { key: "dialysisStartDate", type: "date", label: "When did dialysis start?" }
  ], { aliases: ["hemodialysis"], knockoutCandidate: true }),

  condition("seizures", "Seizures", "Neurological", [
    { key: "seizureFrequency", type: "text", label: "How often do seizures occur?" }
  ], { aliases: ["epilepsy", "convulsions"] }),
  condition("lupus", "Lupus", "Autoimmune", [], { aliases: ["sle", "systemic lupus"] }),

  condition("depression", "Depression", "Behavioral health", [
    { key: "hospitalizedForCondition", type: "boolean", label: "Have you ever been hospitalized for it?" }
  ], { aliases: ["depressive disorder"] }),
  condition("bipolarDisorder", "Bipolar disorder", "Behavioral health", [
    { key: "hospitalizedForCondition", type: "boolean", label: "Have you ever been hospitalized for it?" }
  ], { aliases: ["manic depression"] }),
  condition("schizophrenia", "Schizophrenia", "Behavioral health", [], { aliases: ["schizoaffective"] }),

  condition("dementia", "Dementia", "Neurological", [], { aliases: ["memory loss", "cognitive impairment"], knockoutCandidate: true }),
  condition("alzheimers", "Alzheimer's disease", "Neurological", [], { aliases: ["alzheimer"], knockoutCandidate: true }),
  condition("parkinsons", "Parkinson's disease", "Neurological", [], { aliases: ["parkinson"] }),

  condition("cirrhosis", "Cirrhosis", "Hepatic", [], { aliases: ["liver scarring", "liver failure"] }),
  condition("hepatitis", "Hepatitis", "Hepatic", [
    { key: "hepatitisType", type: "select", label: "Which type?", options: ["A", "B", "C", "Unknown"] }
  ], { aliases: ["hep c", "hep b"] }),
  condition("hivAids", "HIV/AIDS", "Infectious disease", [], { aliases: ["hiv", "aids"], knockoutCandidate: true }),

  condition("amputation", "Amputation", "Functional", [
    { key: "amputationSite", type: "text", label: "What was amputated?" },
    { key: "amputationCause", type: "select", label: "What caused it?", options: ["Disease", "Accident/injury", "Congenital", "Unknown"] }
  ], { aliases: ["limb loss"] }),
  condition("wheelchairUse", "Wheelchair use", "Functional", [
    { key: "wheelchairReason", type: "text", label: "What is the wheelchair used for?" }
  ], { aliases: ["wheel chair"], knockoutCandidate: true }),
  condition("nursingHomeResidence", "Nursing-home residence", "Functional", [], { aliases: ["nursing facility", "snf"], knockoutCandidate: true }),
  condition("hospice", "Hospice", "Functional", [], { aliases: ["end of life care"], knockoutCandidate: true }),
  condition("organTransplant", "Organ transplant", "Functional", [
    { key: "transplantOrgan", type: "text", label: "Which organ?" },
    { key: "transplantDate", type: "date", label: "When was the transplant?" }
  ], { aliases: ["transplant"], knockoutCandidate: true }),
  condition("substanceAbuseTreatment", "Substance-abuse treatment", "Behavioral health", [
    { key: "sobrietyDate", type: "date", label: "When did treatment or sobriety begin?" }
  ], { aliases: ["rehab", "alcoholism", "drug treatment"] }),

  condition("pendingDiagnosticTesting", "Pending diagnostic testing", "Pending", [
    { key: "pendingTestType", type: "text", label: "What test is pending?" },
    { key: "pendingTestDate", type: "date", label: "When is it scheduled?" }
  ], { aliases: ["pending test", "awaiting results", "biopsy"], knockoutCandidate: true }),
  condition("pendingSurgery", "Pending surgery", "Pending", [
    { key: "pendingSurgeryType", type: "text", label: "What surgery is scheduled?" },
    { key: "pendingSurgeryDate", type: "date", label: "When is it scheduled?" }
  ], { aliases: ["scheduled surgery", "upcoming operation"], knockoutCandidate: true }),
  condition("recentHospitalization", "Recent hospitalization", "Pending", [
    { key: "admissionReason", type: "text", label: "What were you hospitalized for?" }
  ], { aliases: ["hospital stay", "admitted"], knockoutCandidate: true })
];

const CONDITION_BY_KEY = new Map(CONDITIONS.map((item) => [item.key, item]));

/** Functional-status / ADL fields captured once per case (Section F). */
const FUNCTIONAL_FIELDS = [
  { key: "needsHelpBathing", label: "Needs help bathing" },
  { key: "needsHelpDressing", label: "Needs help dressing" },
  { key: "needsHelpEating", label: "Needs help eating" },
  { key: "needsHelpToileting", label: "Needs help toileting" },
  { key: "needsHelpTransferring", label: "Needs help transferring" },
  { key: "needsHelpWalking", label: "Needs help walking" },
  { key: "usesWheelchair", label: "Wheelchair" },
  { key: "usesWalker", label: "Walker" },
  { key: "bedbound", label: "Bedbound" },
  { key: "homeHealthcare", label: "Home healthcare" },
  { key: "assistedLiving", label: "Assisted living" },
  { key: "nursingHome", label: "Nursing home" },
  { key: "hospice", label: "Hospice" }
];

/** Tobacco/nicotine product types captured in Section C. */
const TOBACCO_PRODUCTS = [
  { key: "cigarettes", label: "Cigarettes" },
  { key: "cigars", label: "Cigars" },
  { key: "pipe", label: "Pipe" },
  { key: "chewingTobacco", label: "Chewing tobacco" },
  { key: "nicotineReplacement", label: "Nicotine replacement" },
  { key: "vaping", label: "Vaping" },
  { key: "marijuana", label: "Marijuana" }
];

function searchConditions(query = "") {
  const needle = String(query).trim().toLowerCase();
  if (!needle) return CONDITIONS;
  return CONDITIONS.filter((item) => {
    if (item.label.toLowerCase().includes(needle)) return true;
    if (item.category.toLowerCase().includes(needle)) return true;
    return item.aliases.some((alias) => alias.includes(needle));
  });
}

module.exports = {
  CONDITIONS,
  CONDITION_BY_KEY,
  CONDITION_CATEGORIES,
  COMMON_FOLLOW_UPS,
  FUNCTIONAL_FIELDS,
  TOBACCO_PRODUCTS,
  searchConditions
};
