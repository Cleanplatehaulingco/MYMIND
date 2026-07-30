"use strict";

/**
 * Carrier Navigator — AI intake assistant boundary.
 *
 * This file defines the ONLY shape an AI assistant may take in this product.
 * Nothing here is called by the rule engine, and nothing here can change an
 * eligibility result. That separation is the point: placement decisions stay
 * deterministic and auditable, so a stored case result can be defended months
 * later without asking what a model happened to say that day.
 *
 * An assistant MAY:
 *   - propose structured facts extracted from a call transcript
 *   - recognise possible medication names
 *   - list questions the agent has not answered yet
 *   - draft a CRM note or a health-history summary
 *
 * An assistant MAY NOT:
 *   - invent a fact that was not stated
 *   - decide carrier eligibility
 *   - mark a proposed fact confirmed (only a licensed agent can)
 *   - create, verify, or activate an underwriting rule
 *   - state or imply that coverage is approved
 *
 * Every proposal returned here is `status: "proposed"` and must be reviewed by
 * the agent before it is written to a case.
 */

const { CONDITIONS, TOBACCO_PRODUCTS } = require("./conditions");
const dates = require("./dates");

const PROPOSAL_STATUS = "proposed";

const ASSISTANT_DISCLAIMER =
  "AI-proposed facts only. Nothing here is applied to the case or used in placement until the agent reviews and confirms it.";

/**
 * Capability contract a future provider adapter must satisfy.
 * `parseTranscript` is the only entry point the application calls.
 */
const ASSISTANT_CAPABILITIES = {
  extractFacts: true,
  recognizeMedications: true,
  identifyUnansweredQuestions: true,
  draftCrmNote: true,
  summarizeHealthHistory: true,
  // Hard-off. These are enforced by the absence of any code path, not by a flag.
  decideEligibility: false,
  activateRules: false,
  confirmFactsWithoutReview: false,
  guaranteeApproval: false
};

function isEnabled(store) {
  const settings = (store && store.underwriting && store.underwriting.settings) || {};
  // Env var wins so the capability can be disabled at the platform level.
  if (process.env.AI_INTAKE_ASSISTANT_ENABLED === "false") return false;
  if (process.env.AI_INTAKE_ASSISTANT_ENABLED === "true") return true;
  return settings.aiIntakeAssistantEnabled === true;
}

/**
 * Mock transcript parser.
 *
 * Deliberately keyword-based and offline: the MVP must not require a paid
 * external API, and a deterministic mock makes the review workflow testable.
 * A real provider adapter would replace this function body and must return the
 * same proposal shape.
 */
function mockParseTranscript(transcript, options = {}) {
  const asOf = options.asOf || dates.todayISO();
  const text = String(transcript || "");
  const lower = text.toLowerCase();
  const proposedConditions = [];
  const proposedMedications = [];
  const notes = [];

  CONDITIONS.forEach((definition) => {
    const needles = [definition.label.toLowerCase(), ...definition.aliases];
    const hit = needles.find((needle) => needle.length > 2 && lower.includes(needle));
    if (!hit) return;
    // Negation guard: "no history of cancer" must not propose cancer.
    const index = lower.indexOf(hit);
    const preceding = lower.slice(Math.max(0, index - 24), index);
    if (/\b(no|never|denies|without|negative for)\b[^.]*$/.test(preceding)) {
      notes.push(`Transcript appears to DENY ${definition.label.toLowerCase()}. Not proposed — confirm with the client.`);
      return;
    }
    proposedConditions.push({
      status: PROPOSAL_STATUS,
      conditionKey: definition.key,
      label: definition.label,
      matchedPhrase: hit,
      // No date is ever guessed. If the transcript did not state one, the agent
      // is asked for it rather than handed an invented value.
      diagnosisDate: null,
      confidenceNote: "Keyword match from the transcript. The agent must confirm presence and dates."
    });
  });

  // Medication names are proposed as names only. A medication never implies a
  // diagnosis — the agent is asked what it was prescribed for.
  const medicationPattern = /\b(?:taking|takes|on|prescribed)\s+([a-z][a-z0-9-]{3,})/gi;
  let match = medicationPattern.exec(text);
  while (match) {
    const name = match[1];
    if (!proposedMedications.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
      proposedMedications.push({
        status: PROPOSAL_STATUS,
        name,
        reasonPrescribed: null,
        reasonUnknown: true,
        question: `This medication can be prescribed for multiple reasons. What condition was ${name} prescribed for?`
      });
    }
    match = medicationPattern.exec(text);
  }

  const tobaccoMentions = TOBACCO_PRODUCTS.filter((product) => lower.includes(product.label.toLowerCase().split(" ")[0]));
  const proposedTobacco = tobaccoMentions.length
    ? {
      status: PROPOSAL_STATUS,
      products: tobaccoMentions.map((product) => product.key),
      lastUsedDate: null,
      question: "When did the client last use tobacco or nicotine, and how often?"
    }
    : null;

  const unansweredQuestions = [];
  if (proposedConditions.length && proposedConditions.every((item) => !item.diagnosisDate)) {
    unansweredQuestions.push("No diagnosis dates were stated in the call. Ask for approximate dates for each condition.");
  }
  if (proposedMedications.length) {
    unansweredQuestions.push("Ask what each medication was prescribed for.");
  }
  if (!/\b(height|tall|feet|weigh)/i.test(text)) {
    unansweredQuestions.push("Height and weight were not discussed.");
  }

  return {
    status: PROPOSAL_STATUS,
    disclaimer: ASSISTANT_DISCLAIMER,
    provider: "mock-offline-parser",
    asOf,
    proposedConditions,
    proposedMedications,
    proposedTobacco,
    unansweredQuestions,
    notes,
    draftCrmNote: buildDraftNote(proposedConditions, proposedMedications),
    healthHistorySummary: buildSummary(proposedConditions),
    // Restated on every response so a consumer of this API cannot mistake it
    // for an eligibility opinion.
    boundaries: ASSISTANT_CAPABILITIES
  };
}

function buildDraftNote(conditions, medications) {
  const parts = ["Draft call note (AI-proposed, unconfirmed):"];
  if (conditions.length) {
    parts.push(`Conditions mentioned: ${conditions.map((item) => item.label).join(", ")}.`);
  } else {
    parts.push("No conditions were recognised in the transcript.");
  }
  if (medications.length) {
    parts.push(`Medications mentioned: ${medications.map((item) => item.name).join(", ")}. Reason for each still needs confirmation.`);
  }
  parts.push("Agent must confirm every item before it is saved to the case.");
  return parts.join(" ");
}

function buildSummary(conditions) {
  if (!conditions.length) return "No health history was recognised in this transcript.";
  return `The transcript mentions ${conditions.length} possible condition${conditions.length === 1 ? "" : "s"}: ${conditions.map((item) => item.label).join(", ")}. Dates, treatment, and current status were not confirmed.`;
}

/**
 * Public entry point. Returns a disabled response rather than throwing so the
 * UI can show why nothing happened.
 */
function parseTranscript(store, transcript, options = {}) {
  if (!isEnabled(store)) {
    return {
      enabled: false,
      status: "disabled",
      message: "The AI intake assistant is turned off. Enable it in underwriting settings or set AI_INTAKE_ASSISTANT_ENABLED=true.",
      boundaries: ASSISTANT_CAPABILITIES
    };
  }
  return { enabled: true, ...mockParseTranscript(transcript, options) };
}

module.exports = {
  ASSISTANT_CAPABILITIES,
  ASSISTANT_DISCLAIMER,
  PROPOSAL_STATUS,
  isEnabled,
  mockParseTranscript,
  parseTranscript
};
