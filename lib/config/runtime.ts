/**
 * Platform and build-mode values that are not part of the validated env schema. They are read here so
 * no module outside lib/config touches process.env (CONVENTIONS.md section 13), and unlike getEnv()
 * these readers never throw, so logging and error handling can rely on them.
 */

/** NODE_ENV (inlined by Next.js at build time); unset means development, as in Node tooling. */
export function nodeEnv(): string {
  return process.env.NODE_ENV?.trim() || "development";
}

/** `next dev` (NODE_ENV=development, or unset like nodeEnv()): the CSP then allows 'unsafe-eval'. */
export function isDevelopment(): boolean {
  return nodeEnv() === "development";
}

/** VERCEL_ENV on Vercel ("production", "preview" or "development"); undefined elsewhere. */
export function vercelEnv(): string | undefined {
  return process.env.VERCEL_ENV?.trim() || undefined;
}
