import type { NextConfig } from "next";

/**
 * cacheComponents: false. The app is request-driven (database reads, live run polling), see DESIGN.md
 * sections 2.4 and 14 (decision 19). Set explicitly because Next.js 17 plans to turn it on by default.
 *
 * serverExternalPackages: Node-only server libraries loaded with native `require` instead of being
 * bundled by Turbopack. Finding (2026-10-18, Next.js 16.4.2, Windows): a probe route exercising all five
 * (in-memory and file-backed PGlite with migrations, postgres.js, unpdf text extraction, mammoth,
 * linkedom + Readability) built and served correctly both bundled and external. They stay external
 * because those libraries load WASM, data files and worker code exactly as published, and the cold
 * compile was faster in a single comparison (about 4.7 s external versus 16.8 s bundled).
 *
 * outputFileTracingIncludes: not needed. With the externals above, output tracing already includes
 * pglite.wasm, pglite.data and initdb.wasm from node_modules (bundled, Turbopack emits them as server
 * assets instead), and lib/db/migrations/** is traced from the static path in lib/db/paths.ts.
 * PGlite is the local/demo/test driver; production on Vercel uses DATABASE_DRIVER=postgres.
 */
const nextConfig: NextConfig = {
  cacheComponents: false,
  serverExternalPackages: ["@electric-sql/pglite", "postgres", "unpdf", "mammoth", "linkedom"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
