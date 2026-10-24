/** Product identity. NEXT_PUBLIC_APP_NAME is inlined at build time, so this is safe in client components. */
export const DEFAULT_APP_NAME = "Parallel World Simulator";
export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME?.trim() || DEFAULT_APP_NAME;
export const APP_SHORT = "PWS";
export const APP_TAGLINE =
  "Turn a question and a few seeds into a simulated world, then read what its agents suggest.";

/**
 * The /dev/ui gallery exists outside production builds (phase 4 plan PD-17); a production build serves it only with
 * ENABLE_DEV_UI=1, which the Playwright web server sets so the gallery's a11y and screenshot specs run in CI too.
 * Read on the server only (the gallery page): the flag is not NEXT_PUBLIC, so client bundles never see it.
 */
export const IS_DEV_UI_ENABLED =
  process.env.NODE_ENV !== "production" || process.env.ENABLE_DEV_UI === "1";
