# Carrier Navigator — carrier data import

How to replace the fictional demo data with verified carrier guidelines.

**Until you do this, Carrier Navigator cannot tell you whether a real diabetic
client belongs with Americo or Mutual of Omaha.** It ships with the ten carrier
names and invented rules so the workflow can be tested end to end. Every demo
record is labelled *"Fictional demonstration data — not for client placement."*

---

## What to gather per carrier

1. The current **field-underwriting guide** (with its effective date)
2. Exact **product names** and the **legal issuing company** for each
3. **Height and weight charts**
4. **State availability**
5. **Level / graded / modified** rules and their lookback periods
6. **Medication guidance**
7. **Agent cheat sheets** — as a cross-check only, never as the source
8. **Effective dates** for everything above

### On cheat sheets

A one-page cheat sheet is a good index and a poor source. Cells are abbreviated,
often outdated, and ambiguous out of context — "2 Yrs" may mean level after two
years, graded within two years, or a two-year lookback on a specific event, and
the sheet rarely says which.

Use a cheat sheet to decide **what to look up**. Enter only what the carrier's
own guide states, and cite the guide's page. If the sheet and the guide disagree,
the guide wins and the sheet needs updating.

---

## Import order

Dependencies run in one direction, so import in this order:

```
1. Carriers   →  2. Products   →  3. State availability
                              ↘  4. Build charts
                              ↘  5. Rules
                     6. Documents (link sources, then verify)
```

---

## 1. Carriers

`/admin/carriers`, or `docs/templates/carriers-template.csv`.

| Column | Notes |
| --- | --- |
| `abbreviation` | Unique per organization; CSV imports match on it |
| `display_name` | What agents see |
| `legal_name` | **Leave blank if unconfirmed.** The app flags it rather than guessing |
| `agent_portal_url`, `e_application_url` | |
| `contracting_notes`, `admin_notes` | |
| `preferred_order` | Final ranking tiebreaker only |
| `enabled` | Disabled carriers are excluded from evaluation |

The ten seeded carriers use real company names supplied by the platform owner,
but **no legal entity name is invented for any of them** — every `legal_name`
ships blank. AHL and UHL are additionally flagged
`legalNameNeedsConfirmation`, because only an abbreviation was supplied.

A carrier cannot be marked **verified** until someone enters its legal issuing
company name. That is a business fact the software will not guess.

---

## 2. Products

`/admin/products`, or `docs/templates/products-template.csv`.

| Column | Notes |
| --- | --- |
| `carrier_abbreviation` | Must match an existing carrier |
| `product_name` | Exact name from the guide |
| `issuing_company` | The entity on the policy — often differs from the brand |
| `min_issue_age`, `max_issue_age` | **Inclusive.** "50–85" means 50 and 85 both qualify |
| `min_face_amount`, `max_face_amount` | Inclusive |
| `benefit_types` | Pipe-separated: `LEVEL\|GRADED\|MODIFIED` |
| `tobacco_lookback_months` | **Blank means any recorded use classifies as tobacco** |
| `marijuana_treated_as` | `tobacco`, `non-tobacco`, or `unspecified` |
| `default_benefit_type` | Applied when no rule downgrades the client |
| `effective_date`, `expiration_date` | From the guide, not from today |

**Leave a field blank when you have not verified it.** A blank issue-age range
produces an honest "no verified rule is stored" result. A guessed one produces a
confident wrong answer.

`marijuana_treated_as: unspecified` makes marijuana-only use return REFER, which
is the correct answer when you genuinely do not know the carrier's position.

---

## 3. State availability

`/admin/products` (edit a product), or
`docs/templates/state-availability-template.csv`.

Two-letter codes. A product with **no** stored state list reports "no verified
state availability list" rather than passing. A client in a state absent from a
stored list is `INELIGIBLE` for that product.

---

## 4. Build charts

`/admin/build-charts`, or `docs/templates/build-charts-template.csv`.

One CSV row per height. Rows sharing `chart_name` + `effective_date` group into
one chart.

| Column | Notes |
| --- | --- |
| `height_inches` | Total inches — 5'4" is `64` |
| `min_weight`, `max_weight` | Inclusive. Blank max means no maximum at that height |
| `age_min`, `age_max` | Blank for all ages |
| `sex` | `any`, `male`, `female` |
| `tobacco_class` | `any`, `tobacco`, `non-tobacco` |
| `priority` | Higher wins when rows overlap |
| `source_page` | **Required to verify the chart** |
| `amputation_notes` | Free text; shown to the agent when amputation is recorded |

### Validation

Runs before anything is written. **Errors** block the import or verification:

- minimum weight greater than maximum weight
- non-positive or non-numeric heights and weights
- minimum age greater than maximum age
- overlapping rows at the **same priority** covering the same height, age band,
  sex, and tobacco class — give one a higher priority or narrow the bands
- a verified row without a source document and page
- a verified chart whose effective window overlaps another verified chart for the
  same product — retire or expire the old one first

**Warnings** do not block but should be read:

- height gaps (e.g. rows for 63 and 65 but not 64) — clients at the missing
  heights return "no verified rule"

Use **Validate only** first. Imports land as **draft**; verify after comparing
against the source page.

---

## 5. Rules

`/admin/rules`, or `docs/templates/underwriting-rules-template.csv`. See
[RULE_AUTHORING.md](./RULE_AUTHORING.md) for the full operator reference and
worked examples.

Imported rules become **draft versions**. Nothing imported affects a placement
until an administrator verifies each version. Verification requires an effective
start date and a source document.

---

## 6. Documents

`/admin/documents`. Register each guide with its type, publication and effective
dates, visibility (`public`, `agent-only`, `proprietary`, `internal`), page
references, and who reviewed it. Link rules and charts to the document so a
result can be traced back to the page it came from.

This MVP tracks document **references**, not file uploads — store the PDFs in your
own document system. Respect each carrier's distribution terms: proprietary
guides usually may not be redistributed.

If you add text extraction later, proposals must enter the draft review queue.
Extracted text never becomes an active rule automatically.

---

## Verification checklist per carrier

- [ ] Carrier record created; legal issuing company name entered
- [ ] Carrier marked verified
- [ ] Every current product entered with exact names and issuing companies
- [ ] Issue ages and face amounts entered, or deliberately left blank
- [ ] Tobacco lookback and marijuana handling configured, or left unspecified
- [ ] State availability entered
- [ ] Build chart imported, validated, and verified against its source page
- [ ] Medical rules entered with source pages and verified
- [ ] Effective dates match the guide
- [ ] Source document registered and linked
- [ ] A test case run against the new data produces results you can defend

---

## Keeping data current

Carriers change guidelines without telling you.

- Assign one person as the owner of guideline freshness.
- Re-check each carrier's guide on a schedule — quarterly is a reasonable floor.
- When a guide changes: create a **new** rule version with the new effective date
  rather than editing the old one. Editing a verified rule already creates a
  draft; verifying it retires the previous version automatically. Historical case
  results continue to reproduce their original answers.
- Set `expiration_date` on superseded products and charts instead of deleting
  them, so old evaluations remain explainable.
- Watch the guideline alerts on `/underwriting` — the ones about demo data and
  unconfirmed legal names stay until you resolve them.

---

## Troubleshooting

| Symptom | Cause |
| --- | --- |
| Product shows gray "no verified rules" | Nothing loaded for it, or health history was reported and no medical rules exist |
| Everything is INCOMPLETE | Facts a rule requires are missing; check "Questions to ask next" |
| A rule never fires | It is draft or retired, outside its effective window, or limited to other states |
| Build always says "no verified rule" | No chart row for that exact height, or the chart is still draft |
| Import rejected | Read the issues list; carrier abbreviation and product name must match existing records exactly |
| Cannot verify a rule | Missing effective start date or source document |
| Cannot verify a carrier | Legal issuing company name is blank |
