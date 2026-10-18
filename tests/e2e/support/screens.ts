import type { Page } from "@playwright/test";

export const SCREEN_WIDTHS = [390, 768, 1280] as const;
export const SCREEN_THEMES = ["light", "dark"] as const;
export type ScreenTheme = (typeof SCREEN_THEMES)[number];

const SCREEN_HEIGHT = 900;

/**
 * Switches the system colour scheme and waits until next-themes has applied it to <html>. Named `apply…`
 * rather than `use…` so the React hooks lint rule does not mistake it for a hook.
 */
export async function applyTheme(page: Page, theme: ScreenTheme): Promise<void> {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.waitForFunction(
    (wanted) => document.documentElement.classList.contains("dark") === (wanted === "dark"),
    theme,
  );
}

/** Saves test-results/screens/<name>-<width>-<theme>.png for every width and theme (UI §9.4). */
export async function captureScreens(page: Page, name: string): Promise<void> {
  for (const width of SCREEN_WIDTHS) {
    for (const theme of SCREEN_THEMES) {
      await page.setViewportSize({ width, height: SCREEN_HEIGHT });
      await applyTheme(page, theme);
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      await page.screenshot({
        path: `test-results/screens/${name}-${width}-${theme}.png`,
        fullPage: true,
        animations: "disabled",
      });
    }
  }
}

/** "/dev/ui" → "dev-ui"; "/" → "home". */
export function slugForRoute(route: string): string {
  return (
    route
      .replace(/^\/+/, "")
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/-+$/, "") || "home"
  );
}
