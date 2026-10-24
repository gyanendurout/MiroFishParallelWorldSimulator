import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { waitForHydration } from "./support/screens";

test("an unknown address shows the editorial 404 with a way back", async ({ page }) => {
  const response = await page.goto("/no-such-page");

  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "No world was ever built at this address.",
  );
  await expect(page.getByRole("link", { name: "Back to your scenarios" })).toHaveAttribute(
    "href",
    "/",
  );
});

test("the 404 keeps the skip-link target and passes axe", async ({ page }) => {
  await page.goto("/no-such-page");
  await waitForHydration(page);

  await page.keyboard.press("Tab");
  await page.getByRole("link", { name: "Skip to content" }).press("Enter");

  await expect(page.locator("#main")).toBeFocused();
  await expectNoSeriousA11yViolations(page);
});
