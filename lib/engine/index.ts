// lib/engine/index.ts — facade, first version (completed in T2.11b)
export { prepareSeed, type PreparedSeed, type SeedSource } from "./scenarios/seeds";
export { buildChartTables, type ChartTable, type ChartTables } from "./report/charts";
export { renderReportMarkdown } from "./report/markdown";
