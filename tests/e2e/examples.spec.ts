import { expect, test } from "@playwright/test";

import { waitForHydration } from "./support/screens";

test("Load examples twice still shows three examples (FR-EX-05)", async ({ page }) => {
  await page.goto("/");
  await waitForHydration(page);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await page.getByRole("button", { name: "Load examples" }).click();
    await expect(page.getByText(/Examples (are already )?loaded\./).first()).toBeVisible();
  }

  await page.reload();
  await expect(page.getByRole("article").filter({ hasText: "Example" })).toHaveCount(3);
});

test("Try an example builds the world, plays the baseline run and writes its report (FR-EX-03)", async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto("/");
  await waitForHydration(page);

  await page.getByRole("button", { name: /^Try an example/ }).first().click();

  await expect(page).toHaveURL(/\/scenarios\/[^/?]+/, { timeout: 120_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const scenario = new URL(page.url()).pathname;

  // The pipeline continues after the response: seeds, world, then the baseline run, whose report follows.
  await expect(async () => {
    await page.goto(`${scenario}?tab=reports`);
    await expect(page.locator('main a[href^="/reports/"]').first()).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 480_000, intervals: [10_000] });
});
