import { test, type Page } from "@playwright/test";

export const SCREEN_WIDTHS = [390, 768, 1280] as const;
export const SCREEN_THEMES = ["light", "dark"] as const;
export type ScreenTheme = (typeof SCREEN_THEMES)[number];

const SCREEN_HEIGHT = 900;
// A full-page capture of a long page takes seconds in dev mode; budget each one so six never race the test timeout.
const CAPTURE_BUDGET_MS = 20_000;
// The Next.js dev-tools badge (dev server only) floats over the page; keep it out of the captures.
const CAPTURE_STYLE = "nextjs-portal { display: none !important; }";

/**
 * Switches the system colour scheme and waits until next-themes has applied it to <html>. Named `apply…`
 * rather than `use…` so the React hooks lint rule does not mistake it for a hook. Needs the System theme, the
 * default in a fresh browser context.
 */
export async function applyTheme(page: Page, theme: ScreenTheme): Promise<void> {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.waitForFunction(
    (wanted) => document.documentElement.classList.contains("dark") === (wanted === "dark"),
    theme,
  );
}

/**
 * Resolves once React has hydrated the page. The pre-hydration theme script runs once; only the hydrated
 * ThemeProvider follows a later change of the system colour scheme, so flipping the scheme and seeing <html>
 * follow proves hydration. The scheme is restored afterwards. Run axe or capture only after this: before it,
 * measured charts are not drawn yet and Base UI has not wired label associations.
 */
export async function waitForHydration(page: Page): Promise<void> {
  const isDark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  await applyTheme(page, isDark ? "light" : "dark");
  await applyTheme(page, isDark ? "dark" : "light");
}

/** Saves test-results/screens/<name>-<width>-<theme>.png for every width and theme (UI §9.4). */
export async function captureScreens(page: Page, name: string): Promise<void> {
  const captures = SCREEN_WIDTHS.length * SCREEN_THEMES.length;
  test.info().setTimeout(test.info().timeout + captures * CAPTURE_BUDGET_MS);
  await waitForHydration(page);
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
        style: CAPTURE_STYLE,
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
