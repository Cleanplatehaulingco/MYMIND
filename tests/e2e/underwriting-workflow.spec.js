"use strict";

/**
 * Carrier Navigator — end-to-end workflow.
 *
 * Covers the full agent path the product exists for:
 *   create client -> enter health information -> evaluate ->
 *   view ranked products -> open an explanation -> save the case.
 */

const { test, expect } = require("@playwright/test");

test.describe("Carrier Navigator placement workflow", () => {
  test("an agent can create a case, evaluate it, read the explanation, and save it", async ({ page }) => {
    // --- create the client and enter health information ---------------------
    await page.goto("/underwriting/new");
    await expect(page.getByRole("heading", { name: "New underwriting case" })).toBeVisible();

    // The placement disclaimer must be present before any result is shown.
    await expect(page.getByText(/Likely placement based on current field-underwriting guidelines/)).toBeVisible();

    await page.locator("#firstName").fill("Playwright");
    await page.locator("#lastName").fill("Testclient");
    await page.locator("#phone").fill("555-0199");
    await page.locator("#dateOfBirth").fill("1958-03-14");
    await page.locator("#state").fill("TX");
    await page.locator("#sex").selectOption("female");
    await page.locator("#requestedFaceAmount").fill("15000");
    await page.locator("#monthlyBudget").fill("90");

    // Age is calculated from the date of birth, not typed by the agent.
    await expect(page.locator("#ageHint")).toContainText("Calculated age:");

    await page.locator("#heightFeet").fill("5");
    await page.locator("#heightInches").fill("4");
    await page.locator("#weightPounds").fill("150");
    // BMI is displayed but explicitly marked as reference-only.
    await expect(page.locator("#bmiHint")).toContainText("reference only");

    await page.locator("#neverUsed").check();

    // Record a diagnosis through the searchable condition picker.
    await page.locator("#conditionSearch").fill("diabetes");
    await page.getByRole("button", { name: "+ Diabetes" }).click();
    await expect(page.locator("#conditionList")).toContainText("Diabetes");
    await page.locator("#diagnosisDate-diabetes").fill("2014-05-01");
    await page.locator("#currentStatus-diabetes").selectOption("Controlled");
    await page.locator("#answer-diabetes-a1c").fill("6.8");

    // Confirm the rest of the condition list was screened so unrecorded
    // conditions count as known-false rather than unknown.
    await page.locator("#screenedAll").check();

    // Wait for autosave to settle before evaluating.
    await expect(page.locator("#autosaveStatus")).toContainText("Saved", { timeout: 15_000 });

    // --- evaluate -----------------------------------------------------------
    await page.getByRole("button", { name: "Evaluate placement" }).click();
    await page.waitForURL(/\/underwriting\/cases\/.+/, { timeout: 30_000 });

    // --- view ranked products ----------------------------------------------
    await expect(page.getByRole("heading", { name: "Ranked products" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Playwright Testclient" })).toBeVisible();

    const resultCards = page.locator("#results article.cn-card");
    await expect(resultCards.first()).toBeVisible();
    expect(await resultCards.count()).toBeGreaterThan(1);

    // The comparison table lists every evaluated product.
    const comparisonRows = page.locator("#comparisonBody tr");
    expect(await comparisonRows.count()).toBeGreaterThan(1);

    // Demo data must be labelled as fictional wherever results appear.
    await expect(page.getByText(/Fictional demonstration data/).first()).toBeVisible();

    // No fabricated approval percentage anywhere on the results page.
    await expect(page.locator("body")).not.toContainText(/\d+% (chance|likely|approval)/i);

    // --- open an explanation ------------------------------------------------
    const firstWhy = resultCards.first().getByRole("group").filter({ hasText: "Why?" }).first();
    await firstWhy.locator("summary").click();
    await expect(firstWhy).toContainText("Age eligibility");
    await expect(firstWhy).toContainText("within the verified issue-age range");

    // --- save the case ------------------------------------------------------
    // Attach to a seeded CRM lead, which is how a case reaches the client record.
    page.once("dialog", (dialog) => dialog.accept("lead-001"));
    await page.getByRole("button", { name: "Save to CRM" }).click();
    await expect(page.getByText("Saved to CRM")).toBeVisible();

    // --- the case is now findable from the dashboard ------------------------
    await page.goto("/underwriting");
    await page.locator("#searchInput").fill("Playwright");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.locator("#searchResults")).toContainText("Playwright Testclient");
  });

  test("answering a question from the results panel recalculates the ranking", async ({ page }) => {
    // The seeded demo case is deliberately missing information.
    await page.goto("/underwriting/cases/org-demo-case-demo-missing");
    await expect(page.getByRole("heading", { name: "Harold Demo-Sample" })).toBeVisible();

    const questions = page.locator("#questions .cn-question");
    await expect(questions.first()).toBeVisible();
    const before = await questions.count();
    expect(before).toBeGreaterThan(0);

    // Answer the first open question and confirm the results recalculate.
    const firstQuestion = questions.first();
    const control = firstQuestion.locator("input, select").first();
    if (await control.evaluate((node) => node.tagName === "SELECT")) {
      const optionValue = await control.locator("option").nth(1).getAttribute("value");
      await control.selectOption(optionValue);
    } else {
      await control.fill("2024-01-15");
    }
    await firstQuestion.getByRole("button", { name: "Save" }).click();

    // The panel re-renders with one fewer open question.
    await expect(async () => {
      expect(await page.locator("#questions .cn-question").count()).toBeLessThan(before);
    }).toPass({ timeout: 15_000 });
  });
});
