/**
 * Build mode, inlined by Next.js. Read here so no other module touches process.env (CONVENTIONS.md
 * section 13). Unlike getEnv() it never throws, so error handling can rely on it.
 */
export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}
