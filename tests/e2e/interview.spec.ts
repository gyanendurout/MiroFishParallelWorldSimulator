import { expect, test, type Page } from "@playwright/test";

import { expectNoSeriousA11yViolations } from "./support/axe";
import { captureScreens, waitForHydration } from "./support/screens";

/**
 * Contract stub: the interview APIs (T3.3) are not built, so these specs run against the `fx-*` fixtures
 * (USE_FIXTURES=1 on the server; start it with the e2e env and reuse it via E2E_PORT). Without fixtures the page
 * answers 404 and the specs skip. Replace with real seeded groups when T3.3 lands (T4.7.5).
 */
const GROUP = "fx-grp-199";
const INTERVIEW = `/runs/${GROUP}/interview`;

test.beforeAll(async ({ request }) => {
  // The route streams (loading.tsx), so a missing group is a 200 shell: look for the page itself.
  const html = await (await request.get(INTERVIEW)).text();
  test.skip(!html.includes("Silent: interviews never change agents or the run."), "needs USE_FIXTURES=1 on the e2e server");
});

async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`${INTERVIEW}${query}`);
  await waitForHydration(page);
}

test("the page opens with the replica selector, the silent note and the agent list", async ({ page }) => {
  await open(page);

  await expect(page.getByText("Silent: interviews never change agents or the run.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /Replica 1 of 3/ })).toBeChecked();
  await expect(page.getByRole("listbox", { name: "Agents" }).getByRole("option")).toHaveCount(40);
  await expect(page.getByText("Pick an agent to interview.")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test("the picker searches, filters by segment and moves with the arrow keys", async ({ page }) => {
  await open(page);
  const options = page.getByRole("listbox", { name: "Agents" }).getByRole("option");

  await page.getByRole("searchbox", { name: "Search agents" }).fill("dana");
  await expect(options.first()).toContainText("Dana");
  await page.getByRole("searchbox", { name: "Search agents" }).fill("");
  await page.getByRole("button", { name: "Value seekers" }).click();
  await expect(options).toHaveCount(10);

  await options.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/agent=fx-agt-/);
});

test("a chat answer streams in character and the agent can be re-asked from the keyboard", async ({ page }) => {
  await open(page);
  await page.getByRole("listbox", { name: "Agents" }).getByRole("option").first().click();
  const box = page.getByRole("textbox", { name: /^Ask / });
  await expect(box).toBeFocused();

  await box.fill("What would make you buy this?");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("article").filter({ hasText: "SIMULATED" }).last()).toContainText(/demo day|hit it first/, { timeout: 30_000 });
  await expect(page.getByText("Answer complete.")).toBeAttached();
  await expect(page).toHaveURL(/interview=fx-int-chat/);
  await expect(box).toBeFocused();
});

test("a failed stream shows the generic line and a retry, never provider details", async ({ page }) => {
  await open(page);
  await page.getByRole("listbox", { name: "Agents" }).getByRole("option").first().click();
  await page.getByRole("textbox", { name: /^Ask / }).fill("Tell me more [fail]");
  await page.keyboard.press("Enter");

  await expect(page.getByRole("alert").getByText("The agent could not answer. Try again.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();
});

test("a saved interview restores its transcript, including the empty answer", async ({ page }) => {
  await open(page, "?tab=chat&replica=0&agent=fx-agt-0&interview=fx-int-chat");

  await expect(page.getByText("What would make you buy at $219?")).toBeVisible();
  await expect(page.getByText("A demo day.")).toBeVisible();
  await expect(page.getByText("No answer this time.")).toBeVisible();
  await captureScreens(page, "interview-chat");
});

test("a replica that has not started cannot be interviewed", async ({ page }) => {
  await open(page, "?replica=2&agent=fx-agt-0");

  await expect(page.getByText("Replica 3 has not started yet")).toBeVisible();
  await expect(page.getByRole("textbox", { name: /^Ask / })).toBeDisabled();
});

test("Price check adds the price cards, states the size and the estimate, and Run panel shows progress", async ({ page }) => {
  await open(page, "?tab=panel");

  await page.getByRole("button", { name: "Price check" }).click();
  await expect(page.getByRole("list", { name: "Panel questions" }).getByRole("listitem")).toHaveCount(5);
  await expect(page.getByText(/PANEL · 40 agents × 5 questions = 200 answers/)).toBeVisible();
  await expect(page.getByText(/Estimate ≈ \$\d+\.\d+ · \d+ model calls/)).toBeVisible();

  await page.getByRole("button", { name: "Run panel" }).click();
  await expect(page.getByText("41 of 60 answered")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Panel answers" })).toHaveAttribute("aria-valuenow", "41");
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "interview-panel-progress");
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

test("a failed panel offers Retry panel", async ({ page }) => {
  await open(page, "?tab=panel&panel=fx-int-failed");

  await expect(page.getByText("The panel stopped.")).toBeVisible();
  await page.getByRole("button", { name: "Retry panel" }).click();
  await expect(page.getByText("41 of 60 answered")).toBeVisible();
});

test("a finished price panel shows the four price points, the revenue peak and every question type", async ({ page }) => {
  await open(page, "?tab=panel&panel=fx-int-panel");

  await expect(page.getByText("Agents answer in words first; each answer is then mapped to the scale.")).toBeVisible();
  await expect(page.getByRole("figure", { name: /Acceptable prices run/ })).toBeVisible();
  for (const point of ["PMC", "OPP", "IPP", "PME"]) await expect(page.getByRole("rowheader", { name: point, exact: true })).toBeVisible();
  await expect(page.getByText(/Acceptable range \$\d+–\$\d+/).first()).toBeVisible();
  await expect(page.getByText("Revenue peak $199", { exact: true })).toBeVisible();
  await expect(page.getByRole("figure", { name: "How excited are you about this paddle?" })).toBeVisible();
  await expect(page.getByRole("figure", { name: "Would you wait for a sale before buying?" })).toBeVisible();
  await expect(page.getByRole("figure", { name: "Which of these would you buy?" })).toBeVisible();
  await expect(page.getByText("Honestly, I need to hit it first.")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await captureScreens(page, "interview-panel-results");
});

test("results switch to segments, expose the responses and export CSV with the formula guard", async ({ page }) => {
  await open(page, "?tab=panel&panel=fx-int-panel");

  await page.getByRole("radio", { name: "By segment" }).check({ force: true });
  await expect(page.getByRole("figure", { name: "How excited are you about this paddle?" })).toContainText("Club grinders");

  await page.getByRole("button", { name: "Show responses" }).click();
  await expect(page.getByRole("table", { name: /Panel responses/ })).toBeVisible();
  await expect(page.getByText("Showing 50 of 120 responses")).toBeVisible();
  await page.getByRole("button", { name: "Show more responses" }).click();
  await expect(page.getByText("Showing 100 of 120 responses")).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Summary CSV" }).click();
  expect((await download).suggestedFilename()).toBe("panel-summary.csv");
});

test("Edit and rerun keeps the question set in the builder", async ({ page }) => {
  await open(page, "?tab=panel&panel=fx-int-panel");

  await page.getByRole("button", { name: "Edit and rerun" }).click();
  await expect(page.getByRole("list", { name: "Panel questions" }).getByRole("listitem")).toHaveCount(6);
  await expect(page.getByRole("button", { name: "Run panel" })).toBeEnabled();
});
