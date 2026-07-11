# Agency Owner Control Tower

The Agency Owner Control Tower is the feature that turns Revenue Atlas AI from an agent productivity app into an agency production-control system.

## Why this matters

An agency owner does not only want a nicer CRM. The owner wants to know where money is being lost and have controls to fix it before leads, appointments, and submitted business disappear.

The control tower answers six owner questions:

1. Which hot leads are sitting untouched?
2. Which leads should be rescued or reassigned today?
3. Which sources are making money?
4. Which sources should be paused or cleaned up?
5. Which agents need manager intervention?
6. What should the owner review daily and weekly?

## What was added

### Owner dashboard

The workbench now has an **Agency Owner Control Tower** section with:

- Rescue premium at risk.
- Rescue lead count.
- Sources under review.
- Active agents in rollout.
- Refresh action.
- Daily owner report.
- Weekly owner report.

### Lead source ROI truth table

The source table estimates:

- Lead source spend.
- Lead count.
- Appointments or placed outcomes.
- Projected placed premium.
- Projected ROI.
- Recommended action: scale, pause, clean up consent, or keep testing.

This is designed to help the owner decide which sources to buy more of and which sources to stop funding.

### Agent rescue queue

The rescue queue flags high-intent leads that are likely being wasted because they are old, untouched, no-show, or high-score opportunities outside the speed-to-lead window.

Each rescue item includes:

- Lead name.
- Product.
- Source.
- Score.
- Assigned agent.
- Days untouched.
- Estimated premium.
- Rescue reason.
- Recommended manager action.

### Reassignment workflow

Managers can reassign a rescue lead. The MVP endpoint updates the lead to `Rescue reassigned`, assigns it to the selected agent, updates the next action, and logs the event in the audit trail.

### Untouched hot-lead alerts

The owner report surfaces high-severity alerts for high-score leads that need same-day action.

### Daily and weekly owner reports

The report endpoints generate owner-facing summaries with:

- Headline.
- Wins.
- Risks.
- Next actions.
- Alerts.

The daily report focuses on action today. The weekly report focuses on source spend, rescue performance, and scale/pause decisions.

## API endpoints

```txt
GET /api/owner/control-tower
GET /api/owner/report?cadence=daily
GET /api/owner/report?cadence=weekly
POST /api/owner/rescue/:leadId/reassign
```

## What this helps sell

This lets the demo move from:

> “Agents get AI help with old leads.”

To:

> “Owners can see where leads and premium are leaking, rescue untouched hot leads, reassign opportunities, and decide what lead sources to scale or pause.”

That is the owner-level buying reason.
