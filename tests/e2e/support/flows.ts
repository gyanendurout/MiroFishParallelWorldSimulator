import { expect, type Page } from "@playwright/test";

export const QUESTION = "How will the pickleball community react to our new foam paddle at $219?";
export const SEED_TEXT =
  "As of 2026-10-18: Kestrel Apex Foam launches at $219 with a carbon face, a 16 mm foam core and a one-year warranty. Club players value spin; value seekers compare it with $129 paddles.";

/** J1: question + template → pasted seed → Quick preset → Create; resolves with the new scenario id. */
export async function createScenarioViaWizard(page: Page): Promise<string> {
  await page.goto("/scenarios/new");
  await page.getByLabel("What do you want to find out?").fill(QUESTION);
  await page.getByText("Launch & pricing", { exact: true }).click();
  await page.getByRole("button", { name: "Next: Seeds" }).click();
  await page.getByRole("tab", { name: "Paste text" }).click();
  await page.getByLabel("Title").fill("Launch facts");
  await page.getByLabel("Text", { exact: true }).fill(SEED_TEXT);
  await page.getByRole("button", { name: "Add text" }).click();
  await expect(page.getByText("Launch facts")).toBeVisible();
  await page.getByRole("button", { name: "Next: Population" }).click();
  await page.getByText("Quick", { exact: true }).click();
  await page.getByRole("button", { name: "Create scenario" }).click();
  await page.waitForURL(/\/scenarios\/[^/?]+$/);
  return new URL(page.url()).pathname.split("/").at(-1) ?? "";
}
