import { expect, test } from "@playwright/test";

import { waitForHydration } from "./support/screens";
import { seedRunGroup, type SeededRun } from "./support/seed";

/**
 * Empty, loading and error states against the real app (phase 4 plan T4.7.4): network failures are injected with
 * `page.route`, and the not-found page is reached through real unknown ids.
 */
let seeded: SeededRun;

test.beforeAll(async ({ request }) => {
  test.setTimeout(480_000);
  seeded = await seedRunGroup(request);
});

test("an unknown scenario shows the not-found page with a way back", async ({ page }) => {
  await page.goto("/scenarios/00000000-0000-7000-8000-000000000000");

  await expect(page.getByRole("heading", { name: "No world was ever built at this address." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to your scenarios" })).toBeVisible();
});

test("a malformed id is a not-found page, never a server error", async ({ page }) => {
  for (const path of ["/runs/not-an-id", "/reports/not-an-id", "/scenarios/not-an-id"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "No world was ever built at this address." })).toBeVisible();
  }
});

test("a finished run page still reads when the status route fails", async ({ page }) => {
  await page.route("**/api/run-groups/*", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: "INTERNAL", message: "boom" } }) }));
  await page.goto(`/runs/${seeded.groupId}`);
  await waitForHydration(page);

  // The page is server-rendered from the real data; a finished group does not poll, so nothing is lost.
  await expect(page.getByRole("feed", { name: "Feed posts" })).toBeVisible();
});

test("the hub keeps its content when the scenario poll fails", async ({ page }) => {
  await page.route("**/api/scenarios/*", (route) => (route.request().method() === "GET" ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ ok: false, error: { code: "INTERNAL", message: "boom" } }) }) : route.continue()));
  await page.goto(`/scenarios/${seeded.scenarioId}`);
  await waitForHydration(page);

  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
