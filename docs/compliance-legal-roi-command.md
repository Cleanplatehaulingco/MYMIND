# Compliance, Legal, and ROI Command Layer

Revenue Atlas AI now includes a dedicated command layer for the two things that matter most before live texting or enterprise rollout: staying compliant and proving ROI.

## Compliance/legal team model

The platform treats compliance as a team workflow, not a hidden checkbox. The operating model includes:

- Licensed producer approval for final client-facing language.
- Agency manager/upline approval for campaigns, permissions, and lead rescue plays.
- Compliance reviewer approval for risky claims, templates, disclosures, suppression controls, and exports.
- Outside insurance counsel review before live SMS, privacy terms, TCPA/DNC policy, state rules, and enterprise contracts.

## Live messaging launch gates

Live outbound texting should remain blocked until these gates are complete:

1. SMS provider credentials and provider-level compliance configuration.
2. Verified opt-out handling with immediate suppression.
3. DNC/suppression list checks before every send.
4. Quiet-hours policy based on the lead's timezone.
5. Consent/source ledger with proof for every outbound lead.
6. Campaign sequence approval by agent, manager, and compliance reviewer.
7. Audit exports that show draft, approval, final message, timestamps, actor, and lead source.
8. Agency owner/legal signoff.

## Compliance Command endpoint

`GET /api/compliance/command-center` returns:

- Compliance/legal team roles.
- Live messaging readiness status.
- Readiness score.
- Control statuses.
- Review queue counts.
- Next legal actions.

## ROI Action Plan endpoint

`GET /api/roi/action-plan` returns:

- Highest-ROI next actions for the next production block.
- Estimated commission opportunity.
- Owner priorities.
- Lead-level agent instructions.
- Owner controls.
- Compliance notes.

## Why this matters for agencies

This is what makes Revenue Atlas a need, not a nice-to-have:

> The system does not just tell agents who is hot. It tells agents what to do next, tells owners where money is leaking, and tells compliance/legal what must be approved before the agency scales outbound activity.
