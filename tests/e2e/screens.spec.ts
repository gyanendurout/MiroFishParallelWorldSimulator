import { test } from "@playwright/test";

import { captureScreens, slugForRoute } from "./support/screens";
import { runPanel, seedRunGroup, writeReport } from "./support/seed";

// Visual-check script used by every UI task: SCREENS="/dev/ui,/" pnpm exec playwright test tests/e2e/screens.spec.ts
// SCREENS=journey builds real data through the API (scenario, world, run group, report, panel) and captures every
// route of the app at 390/768/1280 in light and dark into test-results/screens/.
// eslint-disable-next-line no-restricted-properties -- test-runner input, not app configuration
const requested = (process.env.SCREENS ?? "").trim();
const isJourney = requested === "journey";
const routes = isJourney
  ? []
  : requested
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

test.describe("journey screens", () => {
  test.skip(!isJourney, "Set SCREENS=journey");

  test("every route of the app with real data", async ({ page, request }) => {
    test.setTimeout(1_800_000);
    const seeded = await seedRunGroup(request);
    const report = await writeReport(request, [seeded.groupId]);
    const panel = await runPanel(request, seeded.groupId);
    const scenario = `/scenarios/${seeded.scenarioId}`;
    const group = `/runs/${seeded.groupId}`;
    const stops: readonly (readonly [string, string])[] = [
      ["journey-dashboard", "/"],
      ["journey-new-scenario", "/scenarios/new"],
      ["journey-hub-overview", scenario],
      ["journey-hub-knowledge", `${scenario}?tab=knowledge`],
      ["journey-hub-world", `${scenario}?tab=world`],
      ["journey-hub-runs", `${scenario}?tab=runs`],
      ["journey-hub-reports", `${scenario}?tab=reports`],
      ["journey-hub-interviews", `${scenario}?tab=interviews`],
      ["journey-run-setup", `${scenario}?tab=runs&new=1`],
      ["journey-run", group],
      ["journey-report", `/reports/${report}`],
      ["journey-interview-chat", `${group}/interview?tab=chat`],
      ["journey-interview-panel", `${group}/interview?tab=panel&panel=${panel}`],
      ["journey-settings", "/settings"],
      ["journey-not-found", "/scenarios/00000000-0000-7000-8000-000000000000"],
    ];
    for (const [name, route] of stops) {
      await page.goto(route);
      await page.locator("main").first().waitFor();
      await captureScreens(page, name);
    }
  });
});
