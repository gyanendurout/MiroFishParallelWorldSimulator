import { expect, test } from "@playwright/test";

import { DEFAULT_APP_NAME } from "../../lib/config/app";

test("home page shows the product name", async ({ page }) => {
  // Act
  await page.goto("/");

  // Assert
  await expect(page).toHaveTitle(DEFAULT_APP_NAME);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(DEFAULT_APP_NAME);
});

test("health endpoint reports the zero-setup drivers", async ({ request }) => {
  // Act
  const response = await request.get("/api/health");
  const body = await response.json();

  // Assert
  expect(response.ok()).toBe(true);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect(body).toEqual({
    ok: true,
    data: { db: "pglite", jobs: "inline", provider: "mock", version: expect.any(String) },
    error: null,
  });
});
