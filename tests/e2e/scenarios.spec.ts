import { expect, test } from "@playwright/test";

import { QUESTION, SEED_TEXT } from "./support/flows";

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
