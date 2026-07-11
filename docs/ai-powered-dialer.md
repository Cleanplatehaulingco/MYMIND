# AI-Powered Dialer

Revenue Atlas AI now includes the first version of an internal AI-powered dialer connected to lead scoring, campaign autopilot, compliance gates, Twilio Voice readiness, and call coaching.

## What the dialer does

- Builds a prioritized call queue from scored leads with phone numbers.
- Produces a call brief for the selected lead.
- Gives the agent an objective, opener, discovery questions, likely objection, compliance reminder, and next-best action.
- Exposes Twilio Voice readiness and keeps live dialing blocked unless the approved environment flag is enabled.
- Supports a gated live dial endpoint for Twilio Voice.
- Supports call outcome logging so every call can create the next task, disposition, or appointment workflow.

## Live voice gates

Live dialing remains blocked until:

1. Twilio credentials are configured.
2. `TWILIO_VOICE_ENABLED=true`.
3. The lead has a phone number.
4. Consent/source is verified.
5. The lead is not suppressed/DNC/opted out.
6. Quiet-hours policy clears the call window.
7. The agent approves the call.
8. Agency/legal approves call recording/disclosure policy if recording is added later.

## API endpoints

```txt
GET /api/dialer/queue
GET /api/integrations/twilio/voice-status
GET /api/leads/:id/call-brief
POST /api/leads/:id/dial-live
POST /api/calls/:id/outcome
```

## Why this is a differentiator

Most CRMs store leads. Revenue Atlas tells the agent who to call first, what to say, what not to say, what to do after the call, and gives the owner proof that production activity happened.

## Power dialer command center

The workbench now includes a premium Dialer Command Center UI with:

- Power dial next-best button.
- Live next-best lead card.
- Call opener and discovery prompts.
- Compliance reminder on the call screen.
- Fast outcome buttons for no answer, booked appointment, callback requested, and not interested.
- Outcome-to-task creation so every call produces a next action.

New endpoints:

```txt
GET /api/dialer/next-best
POST /api/leads/:id/call-outcome
```

## Licensed-agent old-lead revival sprint

Because the founder is actively licensed and has roughly `$600` of ten-month-old leads that were never called, the dialer now includes a dedicated revival sprint model.

The sprint estimates:

- Callable old leads.
- Connects.
- Appointments.
- Shows.
- Placed policies.
- Projected commission recovery.
- Break-even placed policies needed to recover the original lead spend.

New endpoint:

```txt
GET /api/dialer/revival-sprint?leadSpend=600&ageMonths=10
```

The correct first use case is not generic agency selling. It is using the founder's own stale leads as the proof engine: call them through the power dialer, log every outcome, book any interested prospects, and turn the results into the first case study.
