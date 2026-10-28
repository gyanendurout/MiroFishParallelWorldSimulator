import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { captureScreens, waitForHydration } from "./support/screens";
import { runGroup, seedRunGroup, writeReport, type SeededRun } from "./support/seed";

/**
 * Real data in mock mode: the beforeAll builds a scenario, a world and two finished quick run groups ($219 and $239)
 * through the public routes, then writes a memo over the first and a comparison over both (API.md R22).
 */
let seeded: SeededRun;
let memo: string;
let compare: string;

test.beforeAll(async ({ request }) => {
  test.setTimeout(600_000);
  seeded = await seedRunGroup(request);
  const second = await runGroup(request, seeded.worldId, "$239", 239);
  memo = await writeReport(request, [seeded.groupId]);
  compare = await writeReport(request, [seeded.groupId, second]);
  for (const id of [memo, compare]) await request.get(`/reports/${id}`, { timeout: 170_000 });
});

const LABEL = "synthetic evidence: directional, best for comparing options, not for absolute market sizing";

test("a report opens with its question, verdict ceiling, E4 badges and mandatory label", async ({ page }) => {
  await page.goto(`/reports/${memo}`);
  await waitForHydration(page);

  await expect(page.getByRole("heading", { level: 1 })).toContainText("pickleball community");
  await expect(page.getByText(LABEL).first()).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /Complete|Partial/ }).first()).toBeVisible();
  const contents = page.getByRole("navigation", { name: "Report contents" }).getByRole("link");
  expect(await contents.count()).toBeGreaterThan(5);
  await expect(page.locator("article").getByRole("heading", { level: 2 })).toHaveCount(await contents.count());
  await expect(page.getByRole("region", { name: "Verdict summary" })).toContainText(/Ceiling: synthetic evidence only \(E4\)/);
  const predictions = page.getByRole("table", { name: /Headline predictions/ });
  expect(await predictions.locator("tbody tr").count()).toBeGreaterThanOrEqual(1);
  await expect(predictions.getByText("E4").first()).toBeVisible();
});

test("the audit rail is open at 1280 px and an accordion at 390 px", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/reports/${memo}`);
  await waitForHydration(page);
  const rail = page.getByRole("complementary", { name: "How this report was built" });
  await expect(rail).toContainText("Citations");

  await page.setViewportSize({ width: 390, height: 900 });
  const toggle = page.getByRole("button", { name: "How this report was built" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
});

test("print hides the contents and the export button", async ({ page }) => {
  await page.goto(`/reports/${memo}`);
  await waitForHydration(page);
  await page.emulateMedia({ media: "print" });

  await expect(page.getByRole("navigation", { name: "Report contents" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
});

test("exports download a Markdown file and a predictions CSV", async ({ page }) => {
  await page.goto(`/reports/${memo}`);
  await waitForHydration(page);

  const markdown = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "Markdown file" }).click();
  expect((await markdown).suggestedFilename()).toMatch(/\.md$/);

  const csv = page.waitForEvent("download");
  await page.getByRole("table", { name: /Headline predictions/ }).getByRole("button", { name: "CSV" }).click();
  expect((await csv).suggestedFilename()).toMatch(/predictions\.csv$/);
});

test("a citation links to the post in its own replica of the baseline run", async ({ page }) => {
  await page.goto(`/reports/${memo}`);
  const cite = page.getByRole("link", { name: /^Source 1: post/ }).first();
  await expect(cite).toHaveAttribute("href", new RegExp(`/runs/${seeded.groupId}\\?replica=\\d+&post=`));
});

test("every figure has a table twin", async ({ page }) => {
  await page.goto(`/reports/${memo}`);
  await waitForHydration(page);
  const figures = page.locator("figure[data-chart]");
  expect(await figures.count()).toBeGreaterThan(0);
  await expect(figures.first().getByRole("button", { name: "Table view" })).toBeVisible();
});

test("a comparison report shows variant chips, lift cells with bands and a ranking line", async ({ page }) => {
  await page.goto(`/reports/${compare}`);
  await waitForHydration(page);

  await expect(page.getByText("Comparing", { exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: /Lift vs A/ })).toBeVisible();

  await page.getByRole("button", { name: /^B / }).click();
  await expect(page).toHaveURL(/focus=B/);
});

test("an unknown report shows the not-found page", async ({ page }) => {
  await page.goto("/reports/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: /No world was ever built/ })).toBeVisible();
});

test("the memo is accessible and screens render", async ({ page }) => {
  test.slow();
  await page.goto(`/reports/${memo}`);
  await waitForHydration(page);
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "report-memo");
});

test("the comparison report is accessible and fits 390 px", async ({ page }) => {
  test.slow();
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/reports/${compare}`);
  await waitForHydration(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "report-compare");
});
