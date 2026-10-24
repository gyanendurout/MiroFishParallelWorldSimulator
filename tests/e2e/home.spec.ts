import { expect, test } from "@playwright/test";

import { DEFAULT_APP_NAME } from "../../lib/config/app";

test("home page is the scenario dashboard under the product title", async ({ page }) => {
  // Act
  await page.goto("/");

  // Assert
  await expect(page).toHaveTitle(DEFAULT_APP_NAME);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ask the world a question.");
});

test("health endpoint reports the zero-setup drivers in the API envelope", async ({ request }) => {
  // Act
  const response = await request.get("/api/health");
  const body: unknown = await response.json();

  // Assert
  expect(response.ok()).toBe(true);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(body).toStrictEqual({
    ok: true,
    data: { db: "pglite", jobs: "inline", provider: "mock", version: expect.any(String) },
  });
});
