import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { E2E_ACCESS_CODE } from "./support/access-code";
import { captureScreens, waitForHydration } from "./support/screens";

/**
 * The access gate (API.md section 4.4, FR-ACC): these specs run against a second server started with `ACCESS_CODE`
 * (playwright.config.ts; `next start`, so CI or `E2E_ACCESS=1` after a build). Each test gets a fresh browser
 * context, so none carries the access cookie from another.
 */
// eslint-disable-next-line no-restricted-properties -- test-runner input, not app configuration
const ACCESS_URL = process.env.E2E_ACCESS_URL ?? "";

test.skip(ACCESS_URL === "", "the gated server runs in CI, or locally with E2E_ACCESS=1 after `pnpm build`");
test.use({ baseURL: ACCESS_URL });

test("a visit without the cookie lands on the access page with the form", async ({ page }) => {
  const response = await page.goto("/");

  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/access\?next=%2F$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("access code");
  await expect(page.getByLabel("Access code", { exact: true })).toBeFocused();
  await waitForHydration(page);
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "access");
});

test("a wrong code shows one generic line and stays on the page", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Access code", { exact: true }).fill("not-the-right-code");
  await page.getByRole("button", { name: "Enter" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "That code" })).toHaveText("That code didn’t work.");
  await expect(page).toHaveURL(/\/access/);
  await expect(page.getByLabel("Access code", { exact: true })).toHaveAttribute("aria-invalid", "true");
  const cookies = await page.context().cookies();
  expect(cookies.filter((cookie) => cookie.name.includes("access"))).toEqual([]);
});

test("the right code opens the page the visitor asked for", async ({ page }) => {
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/access\?next=%2Fsettings$/);

  await page.getByLabel("Access code", { exact: true }).fill(E2E_ACCESS_CODE);
  await page.getByRole("button", { name: "Enter" }).click();

  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("an API call without the cookie is a 401 envelope, not a redirect", async ({ request }) => {
  const response = await request.get("/api/scenarios", { maxRedirects: 0 });

  expect(response.status()).toBe(401);
  expect(((await response.json()) as { ok: boolean }).ok).toBe(false);
});
