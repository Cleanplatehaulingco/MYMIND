# Compliance Guardrails

These guardrails are the first-pass operating rules for Revenue Atlas AI. They are not legal, insurance, mortgage, or financial compliance advice.

## Core rule

**AI drafts. Licensed humans approve. The system logs.**

Revenue Atlas AI should assist with organization, drafts, summaries, and next-action recommendations. Licensed professionals remain responsible for final communications, advice, recommendations, disclosures, consent, and regulatory obligations.

## Required safeguards

1. Human approval is required before outbound messages are sent.
2. Lead source and consent status should be recorded before campaign activation.
3. Do-not-contact, opt-out, and suppressed contacts must be excluded.
4. Message history should be logged.
5. Risky claims should be flagged before approval.
6. Clients should provide any carrier, IMO/FMO, agency, or state-specific requirements.
7. The system should not represent itself as a licensed advisor.

## Avoid risky claims

Avoid language that implies:

- Guaranteed approval.
- Guaranteed savings.
- Guaranteed coverage.
- Government endorsement.
- Carrier endorsement unless specifically authorized.
- Financial, legal, tax, or mortgage advice from the AI system.
- Urgency based on false deadlines.
- Misleading statements about eligibility, benefits, or cost.

## Safer positioning

Prefer language that:

- Invites a conversation.
- References the original inquiry or request.
- Asks whether the topic is still relevant.
- Encourages review with a licensed professional.
- Makes no coverage or savings guarantees.
- Keeps the message short and clear.

## Messaging workflow

1. Import lead list.
2. Confirm lead source and consent status.
3. Remove suppressed contacts.
4. Generate draft campaign.
5. Review against approved and banned phrases.
6. Client approves the campaign.
7. Send or manually use approved messages.
8. Log outcomes and opt-outs.
9. Review weekly results.

## Disclaimer for client materials

Revenue Atlas AI provides software, workflow support, and AI-assisted drafting. It does not provide legal, tax, mortgage, insurance, or financial advice. Clients are responsible for their own licensing, compliance review, disclosures, approvals, consent practices, and regulatory obligations.

## Automated compliance review layer

The local MVP now includes a deterministic compliance review endpoint that flags high-risk terms before approval. It is a guardrail, not a substitute for licensed, agency, carrier, or legal review.

Approval must be blocked or routed for review when text includes:

- Approval, coverage, price, savings, or best-rate promises.
- Unsupported underwriting phrases such as instant coverage, no medical exam, or no health questions unless the exact product/carrier rules approve the statement.
- Investment, tax, retirement, or performance language.
- Pressure language such as act now, last chance, or must decide today.

The safer default is permission-based language tied to the original inquiry: ask whether the prospect still wants to review options with a licensed agent, offer a short appointment, and log the approved version.

## Non-generic standard

Revenue Atlas AI should reject generic sales-copy behavior. Life-insurance workflows must stay specific to lead source, consent, state, product intent, final expense, mortgage protection, no-show recovery, appointment setting, policy placement, premium, commission, chargebacks, and manager coaching.
