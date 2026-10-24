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
  const response = await request.get(INTERVIEW);
  test.skip(response.status() === 404, "needs USE_FIXTURES=1 on the e2e server");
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
