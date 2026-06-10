# Lead Conversion System

Revenue Atlas AI should not just store leads. It should tell the agent which leads deserve attention today, why they matter, what to say next, and what proof was created.

## How the product actually works

The first useful version needs four loops:

1. **Ingest** old leads from wherever the agent already has them.
2. **Normalize** the data into one clean pipeline.
3. **Prioritize** leads by conversion likelihood and urgency.
4. **Activate** human-approved follow-up, appointment recovery, and reporting.

## Data sources agents can pull from

Revenue Atlas AI does not need to own the original lead database on day one. It should pull from the agent's existing systems and build a better operating layer on top.

### Day-one sources

- CSV exports from CRMs.
- Google Sheets lead lists.
- Facebook/Meta lead form exports.
- Purchased lead vendor spreadsheets.
- Call notes exported from dialers.
- Calendar no-show lists.
- Manually entered referrals.

### Near-term integrations

- HubSpot.
- GoHighLevel.
- AgencyBloc.
- Zoho CRM.
- Salesforce.
- Calendly.
- Google Calendar.
- Gmail / Google Workspace.
- Twilio or compliant SMS provider.

### Later enterprise sources

- Carrier/IMO/FMO lead systems.
- Data warehouse syncs.
- Webhook-based form ingestion.
- Call recording/transcription systems, where legally permitted and consented.
- Partner lead marketplace APIs.

## Required fields for a usable lead

Minimum viable fields:

- Name.
- Phone or email.
- State.
- Product interest.
- Lead source.
- Source date.
- Consent/source status.
- Current status.
- Last touch date.
- Notes.

High-value optional fields:

- Age range.
- Homeowner status.
- Mortgage balance range.
- Family/dependent context.
- Previous appointment date.
- No-show count.
- Email opens/clicks.
- SMS replies.
- Call attempts.
- Lead cost.
- Lead vendor.

## Lead scoring model

The first score can be rules-based before machine learning.

| Signal | Why it matters | Example weight |
| --- | --- | ---: |
| Recent inquiry | Fresh intent converts faster | +20 |
| Clear product interest | Easier message personalization | +15 |
| Prior appointment/no-show | Already showed some intent | +15 |
| Email/SMS engagement | Shows active attention | +10 |
| Verified consent/source | Safer activation | +10 |
| Referral source | Often higher trust | +10 |
| Multiple failed touches | May reduce priority | -10 |
| Missing phone/email | Harder to activate | -20 |
| Unclear consent | Block outbound until reviewed | -30 |

## Top-converting lead buckets

Prioritize these first:

1. **No-show recovery** — they already agreed to talk once.
2. **Recent form submissions** — highest intent and fastest decay.
3. **Opened/clicked but never booked** — engaged but not converted.
4. **Mortgage protection/homeowner inquiries** — clear life event and need.
5. **Referrals** — warmer trust path.
6. **Old leads with detailed notes** — easier personalization.
7. **Leads with spouse/family/mortgage context** — clearer protection conversation.

## Old-lead maximization campaigns

### Campaign 1: soft reactivation

Goal: restart a conversation without pressure.

Message angle: "Are you still interested in reviewing the information you requested?"

### Campaign 2: no-show recovery

Goal: recover missed appointments.

Message angle: "Sorry we missed each other. Want me to send two new times?"

### Campaign 3: life-event check-in

Goal: revive old mortgage, family, or final expense context.

Message angle: "Has anything changed since your original request?"

### Campaign 4: referral ask

Goal: get trust-based warm introductions from old clients or conversations.

Message angle: "Do you know anyone else who asked about protecting their family or mortgage?"

### Campaign 5: final cleanup

Goal: close the loop and identify people who should not be contacted again.

Message angle: "Should I close this out, or is this still worth reviewing?"

## Weekly proof metrics

Track proof, not vanity metrics:

- Leads imported.
- Leads blocked for consent/source review.
- Leads prioritized as hot.
- Drafts generated.
- Drafts approved.
- Follow-ups sent or manually completed.
- Replies.
- Appointments requested.
- Appointments booked.
- No-shows recovered.
- Opt-outs.
- Sales reported by client.

## Product principle

The value is not "AI messages." The value is a repeatable revenue workflow that helps agents stop wasting leads they already paid for.
