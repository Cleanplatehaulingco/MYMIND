# Internal AI Texting and Appointment Booking Desk

Revenue Atlas AI now has an internal texting and booking workflow for demos and pilots. It is intentionally not a live SMS sender yet. The system drafts, checks, stages, simulates internal sends, reads inbound replies, and books appointments only after controls are satisfied.

## What was added

### Safe AI text drafting

The system can create a client-facing text draft for a selected lead. Drafts are permission-based and tied to the original request, no-show recovery, policy delivery, or payment support.

Drafts store:

- Message ID.
- Lead ID and lead name.
- Sequence ID.
- Direction.
- Channel.
- Intent.
- Text.
- Status.
- Compliance review.
- Blocked reasons.
- Approval/sent metadata.

### Internal send simulation

Messages can be marked as internally sent only when:

- A licensed human approval flag is supplied.
- The lead has a phone or email.
- Consent/source appears verified.
- The sequence is active or no sequence is required.
- The deterministic compliance review does not block the text.

This keeps the product safe while proving the workflow.

### Inbound reply understanding

The MVP can record an inbound client reply and detect:

- Booking intent.
- Stop/unsubscribe intent.
- General response.

Booking intent moves the lead toward scheduling. Stop intent suppresses outreach and marks the lead as do-not-contact.

### Appointment slots and booking

The system exposes internal appointment slots and can book a lead into an open slot. Booking creates:

- Appointment record.
- Lead status update to `Appointment set`.
- Appointment confirmation task.
- Audit event.

### Messaging desk metrics

The internal desk tracks:

- Ready drafts.
- Sent internal messages.
- Inbound replies.
- Booked appointments.

## API endpoints

```txt
GET /api/messaging/desk
POST /api/leads/:id/message-draft
POST /api/messages/:id/send
POST /api/leads/:id/inbound-message
GET /api/appointments/slots
POST /api/leads/:id/book-appointment
```

## Safety position

This is an internal operating layer, not live SMS automation. Live client texting should wait until production has:

- SMS provider setup.
- Opt-out handling.
- DNC suppression.
- Quiet hours.
- State/agency rules.
- Consent/source records.
- Sequence approvals.
- Message audit exports.

## Sales position

Revenue Atlas can now be explained as:

> The AI drafts the client text, checks the rules, requires approval, tracks the reply, books the appointment, creates the confirmation task, and gives the owner proof the lead was worked.

## Twilio live-send adapter

Revenue Atlas now includes a gated Twilio adapter for future live SMS. It is deliberately off by default.

Required environment variables:

```txt
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_FROM_NUMBER=
TWILIO_LIVE_SMS_ENABLED=false
```

Live SMS can only attempt delivery when:

- Twilio credentials are configured.
- `TWILIO_LIVE_SMS_ENABLED=true`.
- The message has licensed-human approval.
- The lead has a phone number.
- Consent/source is verified.
- The sequence is active if the message belongs to a campaign.
- The lead is not suppressed/DNC/opted out.
- The quiet-hours policy clears the send window.
- The compliance review is not high risk.

New endpoints:

```txt
GET /api/integrations/twilio/status
POST /api/messages/:id/send-live
```

For pilots, keep live sends disabled and use internal send simulation until the agency owner, compliance reviewer, and legal counsel approve the launch gates.
