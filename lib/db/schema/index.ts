/**
 * Drizzle schema barrel: one module per aggregate (docs/DATA_MODEL.md section 10), re-exported here.
 * drizzle.config.ts reads this file to generate migrations into lib/db/migrations.
 */
export * from "./agents";
export * from "./app-meta";
export * from "./enums";
export * from "./interviews";
export * from "./knowledge";
export * from "./posts";
export * from "./reports";
export * from "./runs";
export * from "./scenarios";
export * from "./seeds";
export * from "./staging";
export * from "./telemetry";
export * from "./worlds";
