/** lib/templates public API (CONVENTIONS.md section 3): pure, validated data plus tiny lookups. */
export {
  ACTOR_OVERLAY,
  DEFAULT_LIBRARY_SHARES,
  SEGMENT_LIBRARY,
  actorOverlayCount,
} from "./example-library";
export { EXAMPLES, exampleByKey } from "./examples";
export {
  DEFAULT_GG_LADDER,
  FLAGSHIP_PRICE_RANGE,
  PRICE_BANDS,
  ladderFromPrices,
  priceBandOf,
  type PriceBand,
} from "./prices";
export { QUESTION_BANK, SUGGESTED_PANEL_MODULES } from "./question-bank";
export {
  EVIDENCE_GRADE_LABEL,
  MOCK_MODE_LABEL,
  REPORT_TEMPLATES,
  REPORT_TEMPLATE_DEFS,
  SYNTHETIC_EVIDENCE_LABEL,
} from "./report-templates";
export { FIRST_ROUND_START_MINUTE, ROUND_SCHEDULES, RUN_PRESETS } from "./round-schedules";
export {
  EVENT_AUTHORS,
  SCENARIO_TEMPLATES,
  TEMPLATE_COMMUNITIES,
  eventAt,
  scenarioTemplate,
  scenarioTemplateDefaults,
} from "./scenario-templates";
export type {
  ActorOverlayEntry,
  DefaultRunEvent,
  EventAuthorRole,
  ExampleScenario,
  LibrarySegment,
  QuestionModule,
  ReportSectionDef,
  ReportTemplateDef,
  RunPresetDef,
  ScenarioTemplateDef,
  SchedulePresetDef,
} from "@/lib/engine/schemas/templates";
