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

test("Try an example in mock mode creates the scenario and opens its hub", async ({ page }) => {
  await page.goto("/");
  await waitForHydration(page);

  await page.getByRole("button", { name: /^Try an example/ }).first().click();

  await expect(page).toHaveURL(/\/scenarios\/[^/?]+$/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
