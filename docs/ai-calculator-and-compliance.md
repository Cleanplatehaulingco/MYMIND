# AI Calculator and Compliance Intelligence

Revenue Atlas AI must feel like a life-insurance production analyst sitting beside the agent, not a generic chatbot. The AI Calculator Coach and Compliance Intelligence layer are designed to help agents think through numbers, revenue, activity, and safe language without turning the software into a licensed advisor.

## AI Calculator Coach

The calculator accepts natural-language questions plus the current page assumptions. It currently supports three deterministic calculation modes:

1. **Lead-revival ROI** — old leads × reply rate × booking rate × close rate × average commission.
2. **Coverage-gap planning** — mortgage balance + income replacement + final expense - existing coverage.
3. **Activity target math** — appointment target ÷ booking rate to estimate qualified conversations needed.

Every response must include:

- The answer in plain English.
- The exact math steps.
- The assumptions used.
- Next revenue actions.
- Compliance notes explaining that the result is planning math only.

## Voice-style input

The browser text area can accept device-level dictation, and the prototype includes a browser SpeechRecognition button where supported. Production voice should be expanded only after tenant consent, recording, retention, and privacy rules are defined.

## Compliance Intelligence

The draft review endpoint scans outbound text for risky patterns, including:

- Guaranteed approval, coverage, savings, or best-rate language.
- Unsupported underwriting claims such as instant coverage or no health questions.
- Financial, tax, investment, or performance claims.
- False urgency or pressure language.
- Potentially misleading source/program language.

High-risk drafts are blocked by the approval endpoint until rewritten. The system returns safer alternatives, required actions, and a reminder that final approval belongs to licensed/compliance review.

## Elite product standard

This module should never be generic. Each answer should reference life-insurance production realities: old leads, no-shows, mortgage protection, final expense, licensed reviews, consent/source documentation, approved phrases, appointment setting, placement, premium, commission, chargebacks, and manager coaching.
