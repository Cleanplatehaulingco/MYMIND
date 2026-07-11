# Call Scripts and Objection Assist

Revenue Atlas now includes product-switchable call scripts and an objection assist workflow for live calls.

## Product scripts

Agents can switch product context between:

- Mortgage Protection.
- Final Expense.
- Term Life.
- Whole Life.

Each product script includes:

- Plain-English product description.
- Safe positioning.
- Call opener.
- Discovery questions.
- Close/appointment bridge.
- Compliance reminders.

## Objection button

The dialer includes an objections button. The agent can click the objection they hear, or future voice intelligence can detect the objection and call the same API.

Current objections:

- Not interested.
- Too expensive.
- I already have coverage.
- I need to talk to spouse.
- Call me later.
- I do not trust insurance.
- Is this a scam?
- I am healthy.

## API endpoints

```txt
GET /api/scripts/product-library
POST /api/scripts/objection-response
```

The objection response returns the selected product, objection, compliant response, pivot question, next action, and compliance reminders.
