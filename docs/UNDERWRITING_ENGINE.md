# Carrier Navigator — underwriting engine

The placement engine is ordinary, deterministic application code in
`server/underwriting/`. No language model participates in any eligibility
decision. The same inputs always produce the same output, which is what makes a
stored case result defensible months later.

**Every result carries this line and the UI never omits it:**

> Likely placement based on current field-underwriting guidelines. The carrier
> makes the final decision.

---

## Module map

| File | Responsibility |
| --- | --- |
| `engine.js` | Evaluates a snapshot, produces ranked product results |
| `facts.js` | Flattens a case into an addressable fact map; detects contradictions |
| `operators.js` | The 19 rule operators; tri-state (true / false / UNKNOWN) |
| `dates.js` | Age and lookback arithmetic with documented boundary handling |
| `build-charts.js` | Build-chart lookup plus import validation |
| `conditions.js` | The structured condition catalogue (no underwriting judgement) |
| `store.js` | Tenant-scoped persistence, snapshots, rule versioning, audit |
| `seed.js` | Fictional demonstration data |
| `csv.js` | CSV import/export and templates |
| `ai-assistant.js` | The advisory-only AI boundary |
| `routes.js` | HTTP API with role, tenancy, rate-limit, and audit enforcement |

---

## The central distinction: UNKNOWN is not FALSE

This is the design decision everything else follows from.

A condition the agent explicitly screened and the client denied is **known-false**.
A condition nobody has asked about yet is **unknown** — it is absent from the fact
map entirely, so any operator touching it returns UNKNOWN, and the product lands
in `INCOMPLETE` with a follow-up question rather than quietly passing.

An underwriting tool that treats "not asked" as "no" produces confident
placements built on facts nobody collected. That is the failure mode this design
exists to prevent.

A case records screening state in `conditionScreening`:

```json
{ "screenedAll": false, "screenedKeys": ["hospice", "dialysis"] }
```

`screenedAll: true` means the agent went through the whole list and the client
denied the rest. Until then, unrecorded conditions stay unknown.

---

## Evaluation order

For each active product belonging to an enabled carrier:

1. **State availability** — no stored list means `no-verified-rule`, not a pass.
2. **Issue age** — computed from date of birth; a missing DOB is `incomplete`.
3. **Requested face amount** — outside the stored range fails, and the product's
   maximum stays visible so the agent can offer a lower amount.
4. **Build chart** — height and weight against the product's verified chart rows.
   BMI is displayed to the agent but never decides anything.
5. **Tobacco classification** — per-product, using that product's configured
   lookback.
6. **Rules** — every verified, non-retired, in-effect, state-applicable rule
   version, highest priority first.
7. **Missing facts** and **contradictions** are collected throughout.

### Hard checks vs rules

A failure in steps 1–4 is a knockout: the product is `INELIGIBLE` and no medical
rule can rescue it. This is what makes "hard ineligibility overrides level
eligibility" true by construction rather than by rule priority.

---

## Combining rule outcomes

Results are ordered from best-for-the-client to worst:

```
LEVEL  <  GRADED  <  MODIFIED  <  GUARANTEED_ISSUE  <  REFER
       <  INCOMPLETE  <  INELIGIBLE  <  NO_VERIFIED_RULE
```

When several rules fire, the engine takes the **worst** outcome. Two verified
rules that disagree — one says LEVEL, one says INELIGIBLE — resolve to
INELIGIBLE. Both appear in `triggeredRules` so the disagreement is visible rather
than hidden.

### Unresolved rules

A rule whose condition group evaluates to UNKNOWN is *unresolved*. It only forces
`INCOMPLETE` when knowing the answer could make the placement **worse** than what
is already determined. A rule that could only confirm LEVEL when the product is
already GRADED still contributes its question to "Questions to ask next", but as
non-blocking. Without this, every product would sit permanently at INCOMPLETE and
the ranking would carry no information.

### When a product goes gray

`NO_VERIFIED_RULE` (gray) means the engine has nothing to say, and it is used in
three situations:

1. Nothing at all is configured for the product.
2. The product has issue ages, face amounts, states, or a build chart loaded, but
   **no medical rules**, and the client reported health history. The engine
   refuses to report LEVEL here — it does not know how that carrier treats what
   the client disclosed.
3. A client with **no** reported health history is evaluated on the hard checks
   alone. That product does get a status, but `unverifiedAreas` includes
   `medical` and the card says no medical rules were consulted.

---

## Lookback boundaries

Boundaries decide real outcomes, so the convention is explicit and pinned by
tests. A 24-month lookback evaluated on `2026-07-30` covers the window starting
`2024-07-30`.

| Event date | `boundary: "inclusive"` (default) | `boundary: "exclusive"` |
| --- | --- | --- |
| 2024-07-31 (one day inside) | inside | inside |
| 2024-07-30 (exactly on the boundary) | **inside** | **outside** |
| 2024-07-29 (one day outside) | outside | outside |
| missing | UNKNOWN — never "outside" | UNKNOWN |

Carriers word this differently ("within the past 2 years" vs "more than 2 years
ago"), so each rule condition picks its own boundary handling instead of
inheriting one hard-coded reading.

---

## Confidence is completeness, not probability

`result.confidence` describes how complete the intake is:

- `Complete intake — no open questions`
- `Nearly complete — 2 open questions`
- `Incomplete — 6 open questions`
- `Limited — some carrier guidelines are not yet loaded`

There is deliberately no approval percentage anywhere in the system. A unit test
asserts that no field resembling one appears in the output. A number like "87%
likely to approve" would be fabricated — the app has no data that could support
it, and an agent would repeat it to a client as if it meant something.

---

## Ranking

Products sort by status first, then by these tiebreakers in order:

1. Fewer missing facts (complete verified results outrank incomplete ones)
2. Fewer guideline gaps (`unverifiedAreas`)
3. Meets the requested face amount
4. Budget fit — **only** when verified quote data exists for both products
5. Fewer blocking questions
6. Administrator-defined preferred-carrier order
7. Carrier then product name, so ordering is stable

**Commission is never an input.** `rankResults` receives no compensation data and
no model in the system stores any. The `commissionRankingEnabled` setting exists
as a documented off switch, and turning it on has no effect until someone
deliberately adds a commission field — at which point the change is reviewable
rather than incidental. A better placement is never hidden because it pays less.

---

## Reproducibility

Each evaluation stores a **snapshot**: the case facts plus deep copies of every
carrier, product, state row, build chart, chart row, and rule version in force at
evaluation time.

- `runEvaluation()` builds the snapshot, evaluates it, and stores both.
- `reproduceEvaluation()` re-runs the engine against the stored snapshot.

Because the engine is deterministic and the snapshot is frozen, an old result
reproduces exactly even after rules are edited, retired, or deleted. Recalculating
a case with today's rules creates a **new** evaluation; the previous one stays in
history and still reproduces its original answer. The results page exposes both,
and a unit test enforces it.

---

## Fact paths

Rules address facts by path. The main families:

```
client.age                     client.state              client.sex
client.dateOfBirth             case.requestedFaceAmount  case.monthlyBudget

build.heightInches             build.weightPounds        build.bmi
build.recentUnexplainedWeightLoss                        build.amputation

tobacco.anyUse                 tobacco.cigarettes        tobacco.vaping
tobacco.lastUsedDate           tobacco.monthsSinceLastUse

condition.<key>.present        condition.<key>.active    condition.<key>.historical
condition.<key>.diagnosisDate  condition.<key>.monthsSinceDiagnosis
condition.<key>.lastEpisodeDate                condition.<key>.monthsSinceLastEpisode
condition.<key>.lastHospitalizationDate        condition.<key>.currentStatus
condition.<key>.answers.<questionKey>

medication.count               medication.names          medication.unknownReasonCount
functional.<key>               functional.adlCount
```

Condition keys come from `conditions.js` (`diabetes`, `heartAttack`, `oxygenUse`,
`cancer`, …). Date-typed follow-up answers also expose a
`.monthsSince` companion path so lookback rules can use them directly.

---

## Medications never imply a diagnosis

A medication is stored as a name plus an optional reason. The engine never maps a
drug name to a condition. When the reason is unknown the API returns a question
for the agent to ask:

> This medication can be prescribed for multiple reasons. What condition was
> Furosemide prescribed for?

Several common drugs treat unrelated conditions. Inferring a diagnosis from the
name would put a fabricated condition on a client's record.

---

## Contradiction detection

`detectContradictions()` flags internally inconsistent intake — never carrier
judgements. Examples: "never used tobacco" checked alongside a marked product; a
diagnosis date in the future; an episode date before its diagnosis date; insulin
use recorded while diabetes is marked absent; nursing-home functional status while
the nursing-home condition is marked absent.

These surface on the review step and on the results page. They do not block
evaluation — an agent mid-call should still see rankings — but they are shown
prominently.

---

## Testing

```bash
npm run test:unit    # 49 engine tests
npm run test:e2e     # Playwright workflow
```

The unit tests pin exact minimum and maximum issue ages, exact build limits and
one pound past them, all three lookback boundary positions, draft and retired
rules being ignored, conflicting rules, tenant isolation, and historical
reproducibility.
