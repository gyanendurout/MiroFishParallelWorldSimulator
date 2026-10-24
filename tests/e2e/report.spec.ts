import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { captureScreens, waitForHydration } from "./support/screens";

/**
 * Fixture-backed (USE_FIXTURES=1, set by playwright.config.ts): the report routes of Lane B T3.3 are not on main, so
 * these specs drive `fx-` ids. The seeded-run journeys return with T4.7.5 (plan 4.5.8).
 */
const MEMO = "/reports/fx-rep-memo";
// A dev server compiles the report route on first request (tens of seconds); warm it so the 5 s expectations measure the UI.
test.beforeAll(async ({ request }) => {
  test.setTimeout(180_000);
  for (const path of [MEMO, "/reports/fx-rep-compare"]) await request.get(path, { timeout: 170_000 });
});

const LABEL = "synthetic evidence: directional, best for comparing options, not for absolute market sizing";

test("a report opens with its question, verdict ceiling, E4 badges and mandatory label", async ({ page }) => {
  await page.goto(MEMO);
  await waitForHydration(page);

  await expect(page.getByRole("heading", { level: 1 })).toContainText("pickleball community");
  await expect(page.getByText(LABEL).first()).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /Complete|Partial/ }).first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Report contents" }).getByRole("link")).toHaveCount(14);
  await expect(page.locator("article").getByRole("heading", { level: 2 })).toHaveCount(14);
  await expect(page.getByRole("region", { name: "Verdict summary" })).toContainText(/Ceiling: synthetic evidence only \(E4\)/);
  const predictions = page.getByRole("table", { name: /Headline predictions/ });
  expect(await predictions.locator("tbody tr").count()).toBeGreaterThanOrEqual(4);
  await expect(predictions.getByText("E4").first()).toBeVisible();
});

test("the audit rail is open at 1280 px and an accordion at 390 px", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(MEMO);
  await waitForHydration(page);
  const rail = page.getByRole("complementary", { name: "How this report was built" });
  await expect(rail).toContainText("Citations");
  await expect(rail).toContainText("kept");

  await page.setViewportSize({ width: 390, height: 900 });
  const toggle = page.getByRole("button", { name: "How this report was built" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
});

test("print hides the contents and the export button", async ({ page }) => {
  await page.goto(MEMO);
  await waitForHydration(page);
  await page.emulateMedia({ media: "print" });

  await expect(page.getByRole("navigation", { name: "Report contents" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
});

test("exports download a Markdown file and a predictions CSV", async ({ page }) => {
  await page.goto(MEMO);
  await waitForHydration(page);

  const markdown = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "Markdown file" }).click();
  expect((await markdown).suggestedFilename()).toMatch(/\.md$/);

  const csv = page.waitForEvent("download");
  await page.getByRole("table", { name: /Headline predictions/ }).getByRole("button", { name: "CSV" }).click();
  expect((await csv).suggestedFilename()).toMatch(/predictions\.csv$/);
});

test("a citation links to the post in the baseline run", async ({ page }) => {
  await page.goto(MEMO);
  const cite = page.getByRole("link", { name: /^Source 1: post/ }).first();
  await expect(cite).toHaveAttribute("href", /\/runs\/fx-grp-199\?replica=0&post=/);
});

test("unavailable charts say so and every figure has a table twin", async ({ page }) => {
  await page.goto(MEMO);
  await expect(page.getByText(/Chart unavailable/).first()).toBeVisible();
  await expect(page.locator("figure[data-chart]").first().getByRole("button", { name: "Table view" })).toBeVisible();
});

test("a report that is still being written shows skeletons and a writing indicator", async ({ page }) => {
  await page.goto("/reports/fx-rep-writing");
  await expect(page.getByRole("status").filter({ hasText: "Writing" }).first()).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Report contents" })).toContainText("Writing");
  await expect(page.getByRole("button", { name: "Export" })).toBeDisabled();
});

test("a failed section can be retried", async ({ page }) => {
  await page.goto("/reports/fx-rep-failed");
  await expect(page.getByText("This section could not be written.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry section" })).toBeVisible();
});

test("a comparison report shows variant chips, lift cells with bands and a ranking line", async ({ page }) => {
  await page.goto("/reports/fx-rep-compare");
  await waitForHydration(page);

  await expect(page.getByText("Comparing", { exact: true })).toBeVisible();
  await expect(page.getByText("unpaired").first()).toBeVisible();
  const table = page.getByRole("table", { name: /Lift vs A/ });
  await expect(table.getByRole("cell", { name: /\[.*\]|≈ no clear difference/ }).first()).toBeVisible();
  await expect(page.getByText(/ on intent|No variant is distinguishable on intent\./).first()).toBeVisible();

  await page.getByRole("button", { name: "C $239" }).click();
  await expect(page).toHaveURL(/focus=C/);
});

test("the memo is accessible and screens render", async ({ page }) => {
  test.slow();
  await page.goto(MEMO);
  await waitForHydration(page);
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "report-memo");
});

test("the comparison report is accessible and fits 390 px", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/reports/fx-rep-compare");
  await waitForHydration(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "report-compare");
});
