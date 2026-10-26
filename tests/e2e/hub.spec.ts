import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { createScenarioWithSeed, extract } from "./support/api";
import { QUESTION, createScenarioViaWizard } from "./support/flows";
import { captureScreens, waitForHydration } from "./support/screens";

// A dev server answers its first database call slowly (PGlite start-up); warm it so the 5 s expectations below measure the UI.
test.beforeAll(async ({ request }) => {
  await createScenarioWithSeed(request);
});

test("hub shows the question, keeps the tab in the URL and the pipeline in Overview", async ({
  page,
}) => {
  test.slow(); // the wizard journey plus a dev-mode compile of the hub
  const id = await createScenarioViaWizard(page);

  await expect(page).toHaveURL(new RegExp(`/scenarios/${id}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(QUESTION);
  const pipeline = page
    .getByRole("region", { name: "Pipeline" })
    .or(page.getByRole("heading", { name: "Pipeline" }));
  await expect(pipeline.first()).toBeVisible();
  await expect(page.getByText("Seeds").first()).toBeVisible();

  await page.getByRole("link", { name: "World", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/scenarios/${id}\\?tab=world`));
  await page.getByRole("link", { name: "Runs" }).click();
  await expect(page).toHaveURL(new RegExp(`/scenarios/${id}\\?tab=runs`));
});

test("tab links move with the arrow keys", async ({ page, request }) => {
  const id = await createScenarioWithSeed(request);
  await page.goto(`/scenarios/${id}`);
  await waitForHydration(page);

  await page.getByRole("link", { name: "Overview" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("link", { name: "Knowledge" })).toBeFocused();
  await page.keyboard.press("End");
  await expect(page.getByRole("link", { name: "Interviews" })).toBeFocused();
});

test("a draft with a seed offers Extract knowledge, and the Knowledge tab explains an empty map", async ({
  page,
  request,
}) => {
  const id = await createScenarioWithSeed(request);
  await page.goto(`/scenarios/${id}?tab=knowledge`);

  await expect(page.getByRole("button", { name: "Extract knowledge" }).first()).toBeVisible();
  await expect(page.getByText("Nothing mapped yet.")).toBeVisible();
});

test("extracting moves the scenario out of draft", async ({ page, request }) => {
  const id = await createScenarioWithSeed(request);
  await extract(request, id);
  await page.goto(`/scenarios/${id}?tab=knowledge`);

  // Since T2.11 the inline extract-knowledge job runs: in mock mode it can finish before the page renders.
  await expect(page.getByText(/Mapping knowledge|Reading seeds|^Ready$/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Extract knowledge" })).toHaveCount(0);
});

test("runs, reports and interviews tabs explain their empty states", async ({ page, request }) => {
  const id = await createScenarioWithSeed(request);

  await page.goto(`/scenarios/${id}?tab=runs`);
  await expect(page.getByText("No runs yet.")).toBeVisible();
  await page.goto(`/scenarios/${id}?tab=reports`);
  await expect(page.getByText("Reports appear after a run completes.")).toBeVisible();
  await page.goto(`/scenarios/${id}?tab=interviews`);
  await expect(page.getByText("Ask one agent why, or survey a panel.")).toBeVisible();
});

test("an unknown scenario is a 404 page", async ({ page }) => {
  await page.goto("/scenarios/00000000-0000-4000-8000-000000000000");

  // loading.tsx streams the shell first, so the status stays 200; the page itself is the 404.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "No world was ever built at this address.",
  );
});

test("hub tabs pass axe and are captured (T4.3.11)", async ({ page, request }) => {
  const id = await createScenarioWithSeed(request);
  for (const tab of ["overview", "knowledge", "world", "runs"]) {
    await page.goto(`/scenarios/${id}?tab=${tab}`);
    await waitForHydration(page);
    await expectNoSeriousA11yViolations(page);
    await captureScreens(page, `hub-${tab}`);
  }
});
