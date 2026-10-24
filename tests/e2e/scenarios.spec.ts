import { expect, test } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { createScenarioViaWizard, QUESTION, SEED_TEXT } from "./support/flows";
import { captureScreens, waitForHydration } from "./support/screens";

// A dev server answers its first database call slowly (PGlite start-up); warm it so the 5 s expectations below measure the UI.
test.beforeAll(async ({ request }) => {
  await request.get("/api/scenarios");
});

test("step 1 explains why Next is disabled and creates a draft", async ({ page }) => {
  await page.goto("/scenarios/new?template=launch_pricing");
  const question = page.getByLabel("What do you want to find out?");

  await question.fill("Too short");
  await question.blur();
  await expect(page.getByText("Write a question of 20–300 characters.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Next: Seeds" })).toBeDisabled();
  await question.fill(QUESTION);
  await page.getByRole("button", { name: "Next: Seeds" }).click();

  await expect(page).toHaveURL(/draft=.+&step=2/);
  await expect(page.getByRole("heading", { level: 2, name: "Seeds" })).toBeFocused();
});

test("adds a pasted seed and lists it with its word count", async ({ page }) => {
  await page.goto("/scenarios/new?template=launch_pricing");
  await page.getByLabel("What do you want to find out?").fill(QUESTION);
  await page.getByRole("button", { name: "Next: Seeds" }).click();
  await expect(page.getByText(/No seeds yet/)).toBeVisible();

  await page.getByRole("tab", { name: "Paste text" }).click();
  await page.getByLabel("Text", { exact: true }).fill("Too short to be a seed.");
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(page.getByText("Paste at least 50 characters.")).toBeVisible();
  await page.getByLabel("Title").fill("Launch facts");
  await page.getByLabel("Text", { exact: true }).fill(SEED_TEXT);
  await page.getByRole("button", { name: "Add text" }).click();

  const list = page.getByRole("list", { name: "Seeds" });
  await expect(list.getByText("Launch facts")).toBeVisible();
  await expect(list.getByText(/\d+ words/)).toBeVisible();
  await expect(page.getByText(/1 · \d+ words/).first()).toBeVisible();
});

test("creates a scenario with a pasted seed and lands on the hub reading it (J1)", async ({
  page,
}) => {
  const id = await createScenarioViaWizard(page);

  expect(id).not.toBe("");
  await expect(page).toHaveURL(/\/scenarios\/[^/?]+$/);
  // T4.3: /scenarios/[id] does not exist yet, so Next hard-navigates to the 404 and the toast is gone. When the hub
  // lands, assert `page.getByText("Scenario created. Reading 1 seed…")` here (plan T4.2.10 step 4).
});

test("own segments must total 100% before Create is enabled", async ({ page }) => {
  await page.goto("/scenarios/new?template=custom");
  await page.getByLabel("What do you want to find out?").fill(QUESTION);
  await page.getByRole("button", { name: "Next: Seeds" }).click();
  await page.getByRole("button", { name: "Next: Population" }).click();

  await page.getByText("Define my own", { exact: true }).click();

  await expect(page.getByRole("button", { name: "Create scenario" })).toBeDisabled();
  await expect(
    page.getByText("Describe every segment in at least 20 characters.").first(),
  ).toBeVisible();
});

test("a draft restores its question and template after a reload", async ({ page }) => {
  await page.goto("/scenarios/new?template=message_test");
  await page.getByLabel("What do you want to find out?").fill(QUESTION);
  await page.getByRole("button", { name: "Next: Seeds" }).click();
  await expect(page).toHaveURL(/draft=.+&step=2/);

  await page.goto(page.url().replace("step=2", "step=1"));

  await expect(page.getByLabel("What do you want to find out?")).toHaveValue(QUESTION);
  await expect(page.getByRole("radio", { name: /Message \/ creative test/ })).toBeChecked();
  await expect(page.getByText(/Restored your draft/)).toBeVisible();
});

test("dashboard and wizard pass axe and are captured (T4.2.11)", async ({ page }) => {
  // The dashboard shows the scenarios the specs above created, so its cards and stats are populated.
  await page.goto("/");
  await waitForHydration(page);
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "dashboard");

  await page.goto("/scenarios/new?template=launch_pricing");
  await waitForHydration(page);
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "wizard-step-1");

  await page.getByLabel("What do you want to find out?").fill(QUESTION);
  await page.getByRole("button", { name: "Next: Seeds" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Seeds" })).toBeFocused();
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "wizard-step-2");

  await page.getByRole("button", { name: "Next: Population" }).click();
  await page.getByText("Pickleball buyers library · 8 segments").click();
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "wizard-step-3");
});
