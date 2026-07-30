# Carrier Navigator — rule authoring

How to turn a page of a carrier's field-underwriting guide into a rule the engine
can apply, and how versioning keeps historical case results stable.

Rules are authored at **`/admin/rules`** or imported from CSV. Both paths create
**drafts**. A draft never affects a placement.

---

## Lifecycle

```
draft  ──verify──▶  verified  ──retire──▶  retired
  ▲                     │
  └──── edit ───────────┘   (editing creates a NEW draft; the verified
                             version keeps serving evaluations)
```

- **draft** — ignored by the engine entirely.
- **verified** — applied when the evaluation date falls inside its effective
  window and the client's state matches.
- **retired** — ignored. Verifying a new version automatically retires the
  previous verified version of the same rule.

Editing a verified rule **never mutates it**. A new draft version is created.
This is what stops a guideline correction from silently changing what a case
concluded three months ago.

Verification requires:

- an **effective start date**, and
- a **source document** (demo rules are exempt and stay labelled fictional).

---

## Anatomy of a rule

| Field | Notes |
| --- | --- |
| Carrier, Product | The rule applies to exactly one product |
| Rule name | Shown to the agent in "Triggered rules" |
| Category | `medical`, `functional`, `knockout`, `build`, `tobacco`, `age`, `state`, `face-amount` |
| Priority | Higher evaluates first. Does **not** override outcome severity |
| Effective start / end | Outside this window the rule is ignored |
| Applicable states | Empty means every state the product sells in |
| Condition group | Nested AND/OR (below) |
| Required fields | Facts that must be known for the rule to be conclusive |
| Result | One of the eight outcomes |
| Explanation template | Plain English with `{{fact.path}}` placeholders |
| Follow-up questions | What the agent should ask to resolve this rule |
| Source document + page | Required to verify |

### Condition groups

```json
{
  "operator": "AND",
  "conditions": [
    { "field": "condition.insulinUse.present", "operator": "isTrue" }
  ],
  "groups": [
    {
      "operator": "OR",
      "conditions": [
        { "field": "condition.neuropathy.present", "operator": "isTrue" },
        { "field": "condition.retinopathy.present", "operator": "isTrue" }
      ],
      "groups": []
    }
  ]
}
```

Groups nest arbitrarily. Tri-state evaluation:

- **AND** — false if any child is false; UNKNOWN if any child is UNKNOWN and none
  are false; otherwise true.
- **OR** — true if any child is true; UNKNOWN if any child is UNKNOWN and none
  are true; otherwise false.

Short-circuiting happens only in the definite direction, so the agent is never
asked a question that cannot change the answer.

---

## Operators

| Operator | Value | Notes |
| --- | --- | --- |
| `equals` / `notEquals` | any | Numeric when both sides parse as numbers, else case-insensitive text |
| `greaterThan` / `greaterThanOrEqual` | number | |
| `lessThan` / `lessThanOrEqual` | number | |
| `between` | `value`, `value2` | **Inclusive** on both ends — carrier tables read "50 through 85" |
| `in` / `notIn` | list | Pipe-separated in CSV: `Continuous\|Nighttime only` |
| `exists` / `doesNotExist` | — | The only operators that never return UNKNOWN |
| `isTrue` / `isFalse` | — | |
| `beforeDate` / `afterDate` | date | |
| `monthsSinceEvent` / `yearsSinceEvent` | number + `comparator` | Comparator defaults to `greaterThanOrEqual` |
| `withinLookback` / `outsideLookback` | months + `boundary` | `boundary` is `inclusive` (default) or `exclusive` |

**Every operator except `exists`/`doesNotExist` returns UNKNOWN when the fact is
missing.** UNKNOWN becomes an INCOMPLETE result plus a follow-up question — never
a pass.

---

## Required fields

`requiredFields` lists facts the rule needs to be conclusive. If the condition
group matches but a required field is missing, the product reports `INCOMPLETE`
and the rule's follow-up questions become **blocking**.

Use it whenever the rule's outcome depends on a value the condition group does not
itself test. A rule that fires on "cancer present" but grades by treatment end
date should require `condition.cancer.answers.treatmentEndDate`.

---

## Explanation templates

```
A heart attack is recorded on {{condition.heartAttack.lastEpisodeDate}}, inside
this product's 24-month lookback.
```

Placeholders are substituted from the case facts; a missing value renders as
`(not recorded)`. Write for the agent to read aloud — the "Why?" panel is what
they use to explain a placement to a client.

Good explanations state the fact and the threshold:

- ✅ "Weight of 214 lb exceeds this product's verified build limit of 205 lb for a
  height of 64 inches."
- ❌ "Build declined."

---

## Follow-up questions

```json
[{ "key": "a1c", "field": "condition.diabetes.answers.a1c",
   "text": "What was your most recent A1C?" }]
```

The `field` matters: it is what lets the results page render an input and write
the answer back with one click, recalculating immediately. Questions without a
field are displayed but not answerable inline.

---

## Worked example

**Guide text (p.7):** *"Heart attack within the past 24 months: graded benefit."*

```
Name:              Heart attack within 24 months
Category:          medical
Priority:          60
Condition logic:   AND
  condition.heartAttack.present         isTrue
  condition.heartAttack.lastEpisodeDate withinLookback 24   (boundary: inclusive)
Required fields:   condition.heartAttack.lastEpisodeDate
Result:            GRADED
Explanation:       A heart attack on {{condition.heartAttack.lastEpisodeDate}}
                   falls inside this product's 24-month lookback.
Follow-up:         condition.heartAttack.lastEpisodeDate = When was the most
                   recent heart attack?
Source:            2026 Field Underwriting Guide, p.7
```

Behaviour:

| Client situation | Result |
| --- | --- |
| Heart attack 18 months ago | GRADED, rule triggered |
| Heart attack 30 months ago | Rule does not fire |
| Heart attack, date unknown | INCOMPLETE + "When was the most recent heart attack?" |
| Heart attack never screened | INCOMPLETE — unknown, not "no" |
| Screened and denied | Rule does not fire |

---

## Knockouts

A knockout is an ordinary rule with `result: INELIGIBLE`. Give it a high priority
so it appears first in the explanation, though priority does not change the
outcome — INELIGIBLE is the most severe result and wins regardless.

```
Condition logic: OR
  condition.hospice.present  isTrue
  functional.hospice         isTrue
```

Checking both the condition record and the functional-status flag catches the
answer wherever the agent recorded it.

---

## CSV import

Download the template from `/admin/rules` or `docs/templates/underwriting-rules-template.csv`.

Compact condition syntax, semicolon-separated:

```
condition.heartAttack.present isTrue ; condition.heartAttack.lastEpisodeDate withinLookback 24
```

Follow-up questions:

```
condition.heartAttack.lastEpisodeDate = When was the most recent heart attack?
```

Values containing spaces are quoted; pipe-separated values become lists. Every
imported row becomes a **draft** — import cannot activate anything.

---

## Rules to follow when authoring

1. **Never guess.** If the guide is ambiguous, leave the rule out. A missing rule
   produces an honest gray "no verified rule" result. A guessed rule produces a
   confident wrong one.
2. **One guideline, one rule.** Easier to verify against the page, easier to
   retire when the carrier changes it.
3. **Record the source page.** Verification requires it, and it is what makes a
   result auditable later.
4. **Prefer `requiredFields` over assuming.** If the outcome depends on a date,
   require the date.
5. **Re-read the lookback wording.** "Within the past 2 years" and "more than 2
   years ago" need different `boundary` values.
6. **Set effective dates from the guide**, not from the day you typed it in.
