import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { captureScreens, waitForHydration } from "./support/screens";

/**
 * Fixture-backed (USE_FIXTURES=1, set by playwright.config.ts): the run routes of Lane B T3.3 are not on main, so
 * these specs drive `fx-` ids. The seeded-run journeys return with T4.7.5 (plan 4.4.8).
 */
const RUNNING = "/runs/fx-grp-running";

// A dev server compiles the run route on first request (tens of seconds, and the page reloads when it finishes); warm it
// so the 5 s expectations measure the UI.
test.beforeAll(async ({ request }) => {
  test.setTimeout(180_000);
  for (const path of [RUNNING, "/runs/fx-grp-done"]) await request.get(path, { timeout: 170_000 });
});

test("the run page opens in the observatory with one lane per replica", async ({ page }) => {
  await page.goto(RUNNING);
  await waitForHydration(page);

  await expect(page.getByRole("region", { name: "Simulated world" })).toBeVisible();
  for (const label of ["Replica 1", "Replica 2", "Replica 3"]) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText(/^R\d{2}/).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Simulated world" }).getByRole("status").first()).toHaveText(/Running/);
});

test("tiles show banded values and the awareness figure has a table view", async ({ page }) => {
  await page.goto(RUNNING);
  await waitForHydration(page);

  await expect(page.getByText("n = 3 · 80 agents").first()).toBeVisible();
  const figure = page.locator("#fig-awareness");
  await figure.getByRole("button", { name: "Table view" }).click();
  await expect(figure.getByRole("table")).toBeVisible();
});

test("the feed lists articles with sim times, switches replica and deep-links a post", async ({ page }) => {
  await page.goto(RUNNING);
  await waitForHydration(page);

  const feed = page.getByRole("feed", { name: "Feed posts" });
  const first = feed.getByRole("article").first();
  await expect(first).toBeVisible();
  await expect(first).toContainText(/Day \d/);

  await page.getByRole("radiogroup", { name: "Replica" }).first().getByText("2", { exact: true }).click();
  await expect(page).toHaveURL(/replica=1/);
  await expect(page.getByText("Live · Replica 2 of 3")).toBeVisible();

  await page.getByRole("feed", { name: "Feed posts" }).getByRole("article").first().focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(/post=/);
});

test("the forum tab lists threads", async ({ page }) => {
  await page.goto(RUNNING);
  await waitForHydration(page);

  await page.getByRole("radiogroup", { name: "Stream" }).getByText(/^Forum/).click();
  const thread = page.getByRole("feed", { name: "Forum threads" }).getByRole("article").first();
  await expect(thread).toContainText("Forum ›");
});

test("cancel is confirmed inline", async ({ page }) => {
  await page.goto(RUNNING);
  await waitForHydration(page);

  await page.getByRole("button", { name: "Cancel run" }).click();
  await expect(page.getByText("Cancel this run?")).toBeVisible();
  await page.getByRole("button", { name: "Keep running" }).click();
  await expect(page.getByRole("button", { name: "Cancel run" })).toBeVisible();
});

test("the log drawer expands with phased lines", async ({ page }) => {
  await page.goto(RUNNING);
  await waitForHydration(page);

  await page.getByRole("button", { name: /^Log ·/ }).click();
  await expect(page.getByRole("log")).toContainText(/R0\d B\d/);
});

test("a completed group offers the report and variant actions", async ({ page }) => {
  await page.goto("/runs/fx-grp-done");
  await expect(page.getByRole("link", { name: "Read report" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create variant" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Simulated world" }).getByRole("status").first()).toHaveText(/Complete/);
});

test("a capped group says where it stopped", async ({ page }) => {
  await page.goto("/runs/fx-grp-partial");
  await expect(page.getByText(/Stopped after .*cost cap reached/)).toBeVisible();
});

test("a failed group offers resume", async ({ page }) => {
  await page.goto("/runs/fx-grp-failed");
  await expect(page.getByText("A replica failed.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Resume run" })).toBeVisible();
});

test("run page is accessible and fits 390 px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(RUNNING);
  await waitForHydration(page);

  await page.getByRole("radiogroup", { name: "Run panels" }).getByText("Feed").click();
  await expect(page.getByRole("feed")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yViolations(page);
});

test("screens", async ({ page }) => {
  test.slow();
  await page.goto("/runs/fx-grp-done");
  await waitForHydration(page);
  await captureScreens(page, "run-group-complete");
});
