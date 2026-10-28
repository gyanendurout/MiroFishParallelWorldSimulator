import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { captureScreens, waitForHydration } from "./support/screens";

const MOCK_BANNER = "Mock mode: answers come from a deterministic mock provider, not a language model.";

test("settings shows the cost caps, the mock provider and three health rows", async ({ page }) => {
  await page.goto("/settings");
  await waitForHydration(page);

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  for (const name of ["MAX_REPLICA_COST_USD", "MAX_RUN_GROUP_COST_USD", "MAX_CONCURRENT_RUNS"]) {
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(/Mock \(deterministic/)).toBeVisible();
  const health = page.getByRole("region", { name: "Health" });
  await expect(health.getByRole("term")).toHaveText(["Database", "Jobs", "Provider"]);
  await expect(health).toContainText(/Checked \d\d:\d\d:\d\d/);
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "settings");
});

test("the mock banner and the Mock marker show on the dashboard and on settings", async ({ page }) => {
  for (const path of ["/", "/settings"]) {
    await page.goto(path);
    await waitForHydration(page);

    const banner = page.getByText(MOCK_BANNER);
    await expect(banner).toBeVisible();
    await expect(banner.locator("xpath=..").getByRole("link", { name: "Settings" })).toBeVisible();
    // A route's loading shell and its page both carry a masthead for a moment: any one visible marker will do.
    await expect(page.getByTestId("mock-marker").first()).toBeVisible();
  }
});

test("the masthead shows today's spend", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByText(/^Today \$\d+\.\d\d$/)).toBeVisible();
});
