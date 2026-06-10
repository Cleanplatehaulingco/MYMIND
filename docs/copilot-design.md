# Page-Aware Copilot Design

The copilot should feel like a Claude-style side resource inside the app. It should read the active page context, selected lead, current draft, approval checks, and audit history, then help the user decide what to do next.

## What the copilot should help with

- Explain what is happening on the current page.
- Summarize the selected lead.
- Recommend the next best action.
- Prepare for a sales call.
- Improve a follow-up draft without making risky claims.
- Explain why a compliance check is blocking approval.
- Suggest old-lead reactivation campaigns.
- Help a new agent understand the pipeline.

## What it should not do

- Give legal, mortgage, insurance, tax, or financial advice.
- Promise coverage, savings, approval, or outcomes.
- Send messages without a licensed human approval step.
- Ignore opt-outs, consent concerns, or state/product restrictions.
- Replace the agent's licensed judgment.

## Context the copilot should read

- Selected lead profile.
- Product interest.
- Lead source and consent/source status.
- Last touch date.
- Score and status.
- Current AI draft.
- Checked/unchecked approval controls.
- Recent audit log events.
- Active filters/search.
- Current page/module.

## MVP behavior in the static prototype

The current prototype uses local, deterministic helper responses. It reads page state and gives useful guidance without calling an AI provider.

Buttons should cover common jobs:

- "Explain this lead."
- "Prep me for the call."
- "Improve this draft."
- "What should I do next?"

## Production behavior

In production, the copilot should call the AI gateway with:

- A system prompt that enforces the operating rule.
- Tenant-specific approved language.
- Banned claims.
- Client disclosures.
- Selected lead context.
- Page state.
- User question.

Every copilot answer that affects communication should be logged as `copilot_guidance_generated` and remain advisory until a human approves the underlying action.
