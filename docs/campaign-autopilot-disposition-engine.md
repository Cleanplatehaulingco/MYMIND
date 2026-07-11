# Campaign Autopilot + Disposition Engine

This is the next execution layer for Revenue Atlas AI. It turns lead analysis into daily workflow execution.

## Why this matters

A mature life-insurance CRM does not only score leads. It tells the agent what to do after every call outcome and keeps the manager informed when high-intent opportunities are not worked.

The disposition engine answers:

- What happened on the call?
- What status should the lead move to?
- What approved campaign should start next?
- What should the agent do next?
- What should the owner see in the rescue queue and reports?

## What was added

### Campaign library

The API now exposes reusable campaign playbooks for:

- New Lead Speed-to-Lead.
- No-Show Recovery.
- Think-About-It Follow-up.
- Policy Delivery + Referral.
- Missed Payment Persistency Save.

Each playbook includes trigger, goal, compliance level, and day-by-day sequence steps.

### Disposition buttons

The workbench now lets an agent log practical call outcomes:

- No answer.
- Wrong number.
- Callback.
- Booked.
- No-show.
- Think about it.
- Not now.
- Application submitted.
- Policy issued.
- Policy placed.
- Payment issue.

### Automatic next action

Each disposition updates:

- Lead status.
- Lead score.
- Last touch date.
- Next action.
- Disposition history.
- Audit log.
- Recommended campaign sequence.

### Campaign preview

The agent can preview an approved sequence for the selected lead before activating or using it.

### Compliance controls

Every campaign preview repeats the controls that must exist before live sending:

- Consent/source verification.
- Licensed human approval.
- DNC/opt-out suppression.
- Quiet hours and state rules.

## API endpoints

```txt
GET /api/campaign-library
POST /api/leads/:id/campaign-preview
POST /api/leads/:id/disposition
```

## What this helps sell

This turns the product from:

> “Revenue Atlas tells me which leads matter.”

Into:

> “Revenue Atlas tells my agents what to do after every call, triggers the right follow-up workflow, and gives the owner proof that leads are being worked.”
