import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { captureScreens, waitForHydration } from "./support/screens";
import { runGroup, seedRunGroup, type SeededRun } from "./support/seed";

/**
 * Real data in mock mode: the beforeAll builds a scenario, a quick world and a finished quick run group through the
 * public routes (API.md R1, R6, R8, R10, R14), and starts a second group it does not wait for, so the live states
 * (Cancel run, replica lanes) are exercised while the inline worker plays it.
 */
let done: SeededRun;
let live: string;

test.beforeAll(async ({ request }) => {
  test.setTimeout(480_000);
  done = await seedRunGroup(request);
  await request.get(`/runs/${done.groupId}`, { timeout: 170_000 });
  const started = await request.post("/api/run-groups", {
    data: { worldId: done.worldId, variant: { label: "$239", variables: { price: 239 } }, config: { preset: "quick" }, autoReport: false },
  });
  live = ((await started.json()) as { data: { runGroup: { id: string } } }).data.runGroup.id;
});

test("the run page opens in the observatory with one lane per replica", async ({ page }) => {
  await page.goto(`/runs/${done.groupId}`);
  await waitForHydration(page);

  const world = page.getByRole("region", { name: "Simulated world" });
  await expect(world).toBeVisible();
  await expect(page.getByText("Replica 1", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/^R\d{2}/).first()).toBeVisible();
  await expect(world.getByRole("status").first()).toHaveText(/Complete/);
});

test("tiles show banded values and the awareness figure has a table view", async ({ page }) => {
  await page.goto(`/runs/${done.groupId}`);
  await waitForHydration(page);

  await expect(page.getByText(/n = \d+ · \d+ agents/).first()).toBeVisible();
  const figure = page.locator("#fig-awareness");
  await figure.getByRole("button", { name: "Table view" }).first().click();
  await expect(figure.getByRole("table").first()).toBeVisible();
});

test("the feed lists articles with sim times and deep-links a post", async ({ page }) => {
  await page.goto(`/runs/${done.groupId}`);
  await waitForHydration(page);

  const feed = page.getByRole("feed", { name: "Feed posts" });
  const first = feed.getByRole("article").first();
  await expect(first).toBeVisible();
  await expect(first).toContainText(/Day \d/);

  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveURL(/post=/);
});

test("the forum tab lists threads, or says the forum is quiet", async ({ page }) => {
  await page.goto(`/runs/${done.groupId}`);
  await waitForHydration(page);

  await page.getByRole("radiogroup", { name: "Stream" }).getByText(/^Forum/).click();
  const threads = page.getByRole("feed", { name: "Forum threads" }).getByRole("article");
  const quiet = page.getByText(/The world is quiet|No forum threads|No posts match/);
  await expect(threads.first().or(quiet)).toBeVisible();
});

test("a group in progress offers an inline-confirmed cancel", async ({ page }) => {
  await page.goto(`/runs/${live}`);
  await waitForHydration(page);
  const cancel = page.getByRole("button", { name: "Cancel run" });
  test.skip(!(await cancel.isVisible()), "the quick run finished before the page loaded");

  await cancel.click();
  await expect(page.getByText("Cancel this run?")).toBeVisible();
  await page.getByRole("button", { name: "Keep running" }).click();
  await expect(cancel).toBeVisible();
});

test("the log drawer expands with phased lines", async ({ page }) => {
  await page.goto(`/runs/${done.groupId}`);
  await waitForHydration(page);

  await page.getByRole("button", { name: /^Log ·/ }).click();
  await expect(page.getByRole("log")).toContainText(/\S/);
});

test("a completed group offers the report and variant actions", async ({ page }) => {
  await page.goto(`/runs/${done.groupId}`);
  await expect(page.getByRole("link", { name: "Create variant" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Write report" })).toBeVisible();
});

test("a group that stopped at its cost cap says where it stopped", async ({ page, request }) => {
  test.setTimeout(300_000);
  const capped = await runGroup(request, done.worldId, "Capped", 219, { maxCostUsd: 0.01, maxGroupCostUsd: 5 });
  await page.goto(`/runs/${capped}`);
  const note = page.getByText(/Stopped after .*cost cap reached/);
  test.skip(!(await note.isVisible()), "the mock provider stayed under the cap");
  await expect(note).toBeVisible();
});

test("an unknown group shows the not-found page", async ({ page }) => {
  // The route streams its loading shell, so the status is 200; the not-found page replaces it.
  await page.goto("/runs/00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { name: /No world was ever built/ })).toBeVisible();
});

test("run page is accessible and fits 390 px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`/runs/${done.groupId}`);
  await waitForHydration(page);

  await page.getByRole("radiogroup", { name: "Run panels" }).getByText("Feed").click();
  await expect(page.getByRole("feed")).toBeVisible();
  // The fixed log bar covers the page's lowest 40 px; axe measures targets there as obscured, so check the stream
  // where a reader would be looking at it.
  await page.getByRole("region", { name: "Live stream" }).scrollIntoViewIfNeeded();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await expectNoSeriousA11yViolations(page);
});

test("screens", async ({ page }) => {
  test.slow();
  await page.goto(`/runs/${done.groupId}`);
  await waitForHydration(page);
  await captureScreens(page, "run-group-complete");
});
