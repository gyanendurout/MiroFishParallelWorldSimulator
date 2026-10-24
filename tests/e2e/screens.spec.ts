import { test } from "@playwright/test";

import { captureScreens, slugForRoute } from "./support/screens";

// Visual-check script used by every UI task: SCREENS="/dev/ui,/" pnpm exec playwright test tests/e2e/screens.spec.ts
// eslint-disable-next-line no-restricted-properties -- test-runner input, not app configuration
const routes = (process.env.SCREENS ?? "")
  .split(",")
  .map((route) => route.trim())
  .filter(Boolean);

test.describe("screens", () => {
  test.skip(routes.length === 0, "Set SCREENS to a comma-separated list of routes");

  for (const route of routes) {
    test(`captures ${route}`, async ({ page }) => {
      await page.goto(route);
      await page.locator("main").first().waitFor();
      await captureScreens(page, slugForRoute(route));
    });
  }
});
