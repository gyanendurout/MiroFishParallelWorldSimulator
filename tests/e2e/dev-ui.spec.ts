import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { applyTheme, captureScreens, waitForHydration } from "./support/screens";

// The `title` values of SECTIONS in app/dev/ui/page.tsx; each h2 also carries its "§N" readout.
const SECTION_TITLES = [
  "Primitives",
  "Status and cost",
  "Page headers",
  "Empty, error and callouts",
  "Confirmations",
  "World pieces",
  "Charts",
];
// Base UI triggers rendered from a Server Component with render={<Button/>} must keep their labels (T4.1.6).
const OVERLAY_TRIGGERS = [
  "Hover for detail",
  "Open popover",
  "More actions",
  "Open dialog",
  "Open sheet",
];
const PHONE_WIDTH = 390;
const PHONE_HEIGHT = 844;

test.describe("dev UI gallery (T4.1)", () => {
  // The Playwright web server sets ENABLE_DEV_UI=1, so the gallery exists under `next dev` and `next start` alike;
  // a 404 means the server was started without it and must fail the run, not skip it.
  test.beforeAll(async ({ playwright }) => {
    const api = await playwright.request.newContext({ baseURL: test.info().project.use.baseURL });
    const response = await api.head("/dev/ui");
    await api.dispose();
    expect(response.status(), "GET /dev/ui (start the server with ENABLE_DEV_UI=1)").toBe(200);
  });

  test("renders every section", async ({ page }) => {
    await page.goto("/dev/ui");

    await expect(page.getByRole("heading", { level: 1, name: "UI gallery" })).toBeVisible();
    for (const name of SECTION_TITLES) {
      await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
    }
    await captureScreens(page, "dev-ui");
  });

  test("keeps the labels of server-rendered overlay triggers", async ({ page }) => {
    await page.goto("/dev/ui");

    for (const name of OVERLAY_TRIGGERS) {
      await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
    }
  });

  for (const theme of ["light", "dark"] as const) {
    test(`has no serious accessibility violations in ${theme}`, async ({ page }) => {
      await page.goto("/dev/ui");
      await waitForHydration(page);
      await applyTheme(page, theme);

      await expectNoSeriousA11yViolations(page);
    });
  }

  test("has no serious accessibility violations on a phone", async ({ page }) => {
    // Narrow layouts add their own risks: compact charts, scrolling tables, the masthead menu.
    await page.setViewportSize({ width: PHONE_WIDTH, height: PHONE_HEIGHT });
    await page.goto("/dev/ui");
    await waitForHydration(page);

    await expectNoSeriousA11yViolations(page);
  });

  test("remembers the theme chosen in the masthead", async ({ page }) => {
    await page.goto("/dev/ui");
    await waitForHydration(page);

    await page.getByRole("button", { name: "Theme" }).click();
    await page.getByText("Dark", { exact: true }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload();

    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("starts with a skip link to the main content", async ({ page }) => {
    await page.goto("/dev/ui");

    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await skip.press("Enter");

    await expect(page.locator("#main")).toBeFocused();
  });
});
