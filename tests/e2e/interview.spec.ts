import { expect, test, type Page } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { captureScreens, waitForHydration } from "./support/screens";
import { runPanel, seedRunGroup, type SeededRun } from "./support/seed";

/**
 * Real data in mock mode: the beforeAll builds a scenario, a quick world, a finished quick run group and a finished
 * panel through the public routes (API.md R10, R14, R27), so chats stream from `POST /api/interviews` (R26) and
 * panels poll R28.
 */
let seeded: SeededRun;
let panel: string;
let firstName = "";
let agentCount = 0;

test.beforeAll(async ({ request }) => {
  test.setTimeout(600_000);
  seeded = await seedRunGroup(request);
  panel = await runPanel(request, seeded.groupId);
  const world = (await (await request.get(`/api/worlds/${seeded.worldId}?limit=1`)).json()) as {
    data: { world: { targetSize: number }; agents: { items: { name: string }[] } };
  };
  firstName = world.data.agents.items[0]?.name.split(" ")[0] ?? "";
  agentCount = world.data.world.targetSize;
  await request.get(`/runs/${seeded.groupId}/interview`, { timeout: 170_000 });
});

const interviewPath = (): string => `/runs/${seeded.groupId}/interview`;

async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`${interviewPath()}${query}`);
  await waitForHydration(page);
}

test("the page opens with the replica selector, the silent note and the agent list", async ({ page }) => {
  await open(page);

  await expect(page.getByText("Silent: interviews never change agents or the run.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Replica 1 of \d/ })).toBeChecked();
  // The picker lists the sampled agents and the named actors, so at least the world's target size.
  await expect.poll(() => page.getByRole("listbox", { name: "Agents" }).getByRole("option").count()).toBeGreaterThanOrEqual(agentCount);
  await expect(page.getByText("Pick an agent to interview.")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test("the picker searches and moves with the arrow keys", async ({ page }) => {
  await open(page);
  const options = page.getByRole("listbox", { name: "Agents" }).getByRole("option");

  await page.getByRole("searchbox", { name: "Search agents" }).fill(firstName);
  await expect(options.first()).toContainText(firstName);
  await page.getByRole("searchbox", { name: "Search agents" }).fill("");

  await options.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/agent=[0-9a-f-]{36}/);
});

test("a chat answer streams in character and is saved to the URL", async ({ page }) => {
  await open(page);
  await page.getByRole("listbox", { name: "Agents" }).getByRole("option").first().click();
  const box = page.getByRole("textbox", { name: /^Ask / });
  await expect(box).toBeFocused();

  await box.fill("What would make you buy this?");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("article").filter({ hasText: "SIMULATED" }).last()).toContainText(/\S{3}/, { timeout: 60_000 });
  await expect(page.getByText("Answer complete.")).toBeAttached();
  await expect(page).toHaveURL(/interview=[0-9a-f-]{36}/);
  await expect(box).toBeFocused();
  await captureScreens(page, "interview-chat");
});

test("a saved interview restores its transcript on reload", async ({ page }) => {
  await open(page);
  await page.getByRole("listbox", { name: "Agents" }).getByRole("option").first().click();
  await page.getByRole("textbox", { name: /^Ask / }).fill("Does the price worry you?");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/interview=[0-9a-f-]{36}/, { timeout: 60_000 });
  await expect(page.getByText("Answer complete.")).toBeAttached({ timeout: 60_000 });

  await page.reload();
  await waitForHydration(page);
  await expect(page.getByText("Does the price worry you?")).toBeVisible();
});

test("Price check adds the price cards, states the size and the estimate, and Run panel starts a panel", async ({ page }) => {
  await open(page, "?tab=panel");

  await page.getByRole("button", { name: "Price check" }).click();
  await expect(page.getByRole("list", { name: "Panel questions" }).getByRole("listitem")).toHaveCount(5);
  await expect(page.getByText(/PANEL · \d+ agents × 5 questions/)).toBeVisible();
  await expect(page.getByText(/Estimate ≈ \$\d+\.\d+ · \d+ model calls/)).toBeVisible();

  await page.getByRole("button", { name: "Run panel" }).click();
  await expect(page).toHaveURL(/panel=[0-9a-f-]{36}/);
  await expect(page.getByRole("progressbar", { name: "Panel answers" }).or(page.getByRole("figure").first())).toBeVisible({ timeout: 120_000 });
});

test("the builder validates inline, keeps price ladders ascending and moves cards without drag", async ({ page }) => {
  await open(page, "?tab=panel");

  await expect(page.getByRole("button", { name: "Run panel" })).toBeDisabled();
  await expect(page.getByText("Add at least one question.")).toBeVisible();
  await page.getByLabel("Custom question type").selectOption("price_gg");
  await page.getByRole("button", { name: "Add custom question" }).click();
  await page.getByLabel("Floor ($)").fill("100");
  await page.getByLabel("Ceiling ($)").fill("120");
  await expect(page.getByText("Use at least 3 prices (lower the step).")).toBeVisible();
  await page.getByLabel("Ceiling ($)").fill("300");
  await page.getByLabel("Step ($)").fill("100");
  await expect(page.getByText("$100 · $200 · $300")).toBeVisible();

  await page.getByLabel("Question 1 prompt").fill("No");
  await page.getByLabel("Question 1 prompt").blur();
  await expect(page.getByText("Write a prompt of 5–400 characters.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Run panel" })).toBeDisabled();

  await page.getByRole("button", { name: "Price check" }).click();
  await page.getByRole("button", { name: "Move question 2 up" }).click();
  await expect(page.getByLabel("Question 1 prompt")).toHaveValue(/Before seeing its price/);
});

test("a finished panel shows its questions, the responses and a summary CSV", async ({ page }) => {
  await open(page, `?tab=panel&panel=${panel}`);

  await expect(page.getByText("Agents answer in words first; each answer is then mapped to the scale.")).toBeVisible();
  await expect(page.getByRole("figure", { name: "How likely are you to buy it?" })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "interview-panel-results");

  await page.getByRole("button", { name: "Show responses" }).click();
  await expect(page.getByRole("table", { name: /Panel responses/ })).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Summary CSV" }).click();
  expect((await download).suggestedFilename()).toBe("panel-summary.csv");
});

test("Edit and rerun keeps the question set in the builder", async ({ page }) => {
  await open(page, `?tab=panel&panel=${panel}`);

  await page.getByRole("button", { name: "Edit and rerun" }).click();
  await expect(page.getByRole("list", { name: "Panel questions" }).getByRole("listitem")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Run panel" })).toBeEnabled();
});

test("an unknown group shows the not-found page", async ({ page }) => {
  await page.goto("/runs/00000000-0000-4000-8000-000000000000/interview");
  await expect(page.getByRole("heading", { name: /No world was ever built/ })).toBeVisible();
});
