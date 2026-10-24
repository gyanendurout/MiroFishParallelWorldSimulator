/**
 * TEMPORARY fixtures (USE_FIXTURES=1; removed in T4.7.5). Ids start with `fx-` (PD-16), so Lane B's actions reject
 * them. `fx-rep-memo` (ready), `fx-rep-writing` (generating), `fx-rep-compare` (A $199 · B $219 · C $239) and
 * `fx-rep-failed` (partial, one failed section). Deterministic.
 */
import type { ReportAudit, ReportSection } from "@/lib/engine/schemas/report";

import { baseSources, evidence, spec } from "./fixture-parts";
import type { ReportDto, ReportGroupRef, ReportPageData } from "./contract-stub";

const NOW = "2026-10-18T10:00:00.000Z";
type SectionInput = Partial<Omit<ReportSection, "id" | "title">> & { status?: ReportSection["status"] };

const section = (id: string, title: string, input: SectionInput = {}): ReportSection =>
  ({ id, title, status: "ok", attempts: 1, bodyMd: "", charts: [], evidence: [], ...input }) as ReportSection;

const VERDICT = {
  value: "conditional_go",
  label: "Conditional go",
  ruleValue: "go",
  ceilingApplied: true,
  override: null,
  evaluatedLetter: "A",
  evidenceGrade: "E4",
  conditions: [
    { text: "Confirm intent with a human calibration panel (n ≥ 150) before committing inventory.", kind: "human_validation", owner: "Insights", evidenceRefs: ["P2"] },
    { text: "Approved-list status confirmed with the tournament body.", kind: "compliance", owner: null, evidenceRefs: [] },
  ],
  evidenceTable: [
    { metric: "intentMean", letter: "A", median: 0.27, p10: 0.23, p90: 0.31, threshold: 0.25, passes: true },
    { metric: "sentimentMean", letter: "A", median: 0.12, p10: 0.04, p90: 0.19, threshold: 0.1, passes: true },
    { metric: "negShare", letter: "A", median: 0.22, p10: 0.18, p90: 0.27, threshold: 0.2, passes: false },
  ],
  whatWouldChangeOurMind: [
    "A human panel measuring intent below 20% at $219.",
    "A rival price cut below $199 within the launch window.",
    "Confirmation that the paddle is not on the approved list.",
  ],
} as unknown as NonNullable<ReportSection["verdict"]>;

const PREDICTIONS = [
  ["intentMean", "Purchase intent, all players", "share", 0.27, 0.23, 0.31, 0.62, "Moderate", "§3, Fig. 1"],
  ["awarenessRate", "Awareness after launch week", "share", 0.58, 0.52, 0.64, 0.7, "High", "§4, Fig. 2"],
  ["sentimentMean", "Overall sentiment", "score", 0.12, 0.04, 0.19, 0.58, "Moderate", "§4"],
  ["negShare", "Share of negative posts", "share", 0.22, 0.18, 0.27, 0.55, "Moderate", "§7"],
  ["shareOfVoice.subject", "Share of voice vs rivals", "share", 0.34, 0.28, 0.4, 0.66, "Moderate", "Fig. 5"],
  ["intentTop2Box", "Intent among value seekers", "share", 0.11, 0.06, 0.17, 0.38, "Low", "§5"],
].map(([metric, label, unit, median, p10, p90, confidence, confidenceWord, basis]) => ({ metric, label, letter: "A", median, p10, p90, n: 3, unit, confidence, confidenceWord, basis, evidenceGrade: "E4" }));

const RISKS = [
  ["Price resistance among value seekers", "Value seekers call $219 steep and wait for deals.", "high", 0.7, "severe", "near", 14, "hard", "Share of posts mentioning price", "Introductory bundle for first-month buyers"],
  ["Durability doubts", "Thin edge guard raises season-length doubts.", "medium", 0.4, "high", "later", 45, "moderate", "Posts naming the edge guard", "Publish the durability test results"],
  ["Rival price cut", "A rival drops below $199 during launch week.", "low", 0.2, "high", "immediate", 3, "moderate", "Rival price changes", "Pre-approved price match"],
  ["Compliance delay", "Approved-list status arrives late.", "medium", 0.35, "severe", "near", 21, "hard", "Status of the filing", "Start the filing now"],
].map(([title, description, probability, probabilityValue, impact, proximity, proximityDays, recoverability, leadingIndicator, mitigation]) => ({ title, description, letter: "A", probability, probabilityValue, impact, proximity, proximityDays, recoverability, leadingIndicator, mitigation }));

const RECOMMENDATIONS = [
  [1, "Launch at $219 with an introductory bundle for the first month.", "Keeps intent near 27% while protecting margin.", 0.62, "price-value"],
  [2, "Run a human calibration panel before committing inventory.", "Replaces the E4 ceiling with graded evidence.", 0.7, "verdict"],
  [3, "Publish edge-guard durability results at launch.", "Removes the loudest objection among club players.", 0.55, "risks"],
].map(([rank, text, expectedEffect, confidence, basisSectionId]) => ({ rank, text, expectedEffect, confidence, basisSectionId }));

const AUDIT = {
  evidence: { posts: 214, rounds: 8, replicas: 3, narratives: 5, interviews: 2, eligibleQuotes: 34, hash: "9f2c41ab77d0e3" },
  models: { writer: "mock-writer", analyst: "mock-analyst" },
  promptVersions: { "report-section": "v3", "report-summary": "v2" },
  seeds: [{ letter: "A", baseSeed: 1000 }],
  sections: [
    { id: "verdict", title: "Verdict", status: "ok", attempts: 1, ms: 2100, costUsd: 0.04, quotesKept: 2, quotesDropped: 0, chartsKept: 0, chartsDropped: 0 },
    { id: "risks", title: "Risks", status: "ok", attempts: 2, ms: 4300, costUsd: 0.07, quotesKept: 3, quotesDropped: 1, chartsKept: 1, chartsDropped: 0 },
  ],
  citations: { kept: 31, dropped: 3, droppedRefs: [{ sectionId: "risks", ref: "P44", reason: "quote not found in post" }] },
  charts: { kept: 6, dropped: [{ sectionId: "timeline", chartId: "heat", reason: "incompatible_axis" }] },
  verdict: { rule: "go", final: "conditional_go", ceilingApplied: true, override: null },
  numericOnly: [{ metric: "intentMean", letter: "A", full: 0.27, numericOnly: 0.27 }, { metric: "sentimentMean", letter: "A", full: 0.12, numericOnly: 0.05 }],
  timing: { startedAt: NOW, completedAt: NOW, elapsedMs: 48_000 },
  cost: { reportUsd: 0.45, simulationUsd: 0.71, totalUsd: 1.16 },
  isMock: true,
} as unknown as ReportAudit;

const MEMO_SECTIONS: readonly ReportSection[] = [
  section("verdict", "Verdict", { verdict: VERDICT, bodyMd: "Launch at $219 with conditions: simulated club players accept the price, but value seekers resist [[P1]]. The rule would say go; synthetic evidence alone caps it at conditional go.", evidence: evidence(2) }),
  section("executive-summary", "Executive summary", { bodyMd: "Awareness climbs to 58% within the week, led by club grinders. Intent settles near 27% [[P2]] while the loudest objection is price [[P3]].\n\n- Awareness is high and rising.\n- Intent is moderate and price-sensitive.\n- Value seekers are the soft spot.", evidence: evidence(3) }),
  section("predictions", "Headline predictions", { bodyMd: "The table gives the median and the 10–90% band across three replicas. One row is low-confidence: treat it as directional.", charts: [spec("intent-trajectory", "trajectory", "Intent climbs to 27% by day 4", ["A:intentMean"], "round", "share")] }),
  section("timeline", "Timeline of reactions", { bodyMd: "Reactions peak on day 2 after the price reveal, then settle [[P4]].", evidence: evidence(4), charts: [spec("sentiment-spread", "distribution", "Opinion spread by round", ["hist:A:sentiment"], "bin", "share", false), spec("missing-dist", "distribution", "Opinion spread, intent", ["hist:A:intent"], "bin", "share", false)] }),
  section("segments", "Segments", { bodyMd: "Club grinders lead on awareness; value seekers trail on every measure.", charts: [spec("segment-intent", "segment_bars", "Value seekers trail on intent", ["A:intentMean:club", "A:intentMean:rec", "A:intentMean:value"], "segment", "share"), spec("segment-awareness", "trajectory", "Awareness by segment", ["A:awarenessRate:club", "A:awarenessRate:rec", "A:awarenessRate:value"], "round", "share")] }),
  section("price-value", "Price and value perception", { bodyMd: "The acceptable range runs $189–$249; $219 sits at the indifference point. Demand falls steadily above $199.", charts: [spec("psm", "psm", "Acceptable prices run $189–$249", ["psm:q-psm"], "price", "usd", false), spec("gg", "demand", "Revenue peaks at $199", ["gg:q-gg"], "price", "usd", false)] }),
  section("narratives", "Narratives", { bodyMd: "Three narratives drive the conversation: \"fair price for a real upgrade\" `N1`, \"wait for reviews\" `N2` and \"just another paddle\" `N3`.", charts: [spec("sov", "share_of_voice", "Kestrel led brand mentions", ["sov:A"], "variant", "share", false)] }),
  section("competitive", "Competitive context", { bodyMd: "Rival Pro X holds 27% of brand mentions; nobody mentions a price cut yet." }),
  section("risks", "Risks", { bodyMd: "Four risks matter; two are near-term.", risks: RISKS as never, complianceConditions: [{ text: "Approved-list status confirmed with the tournament body.", open: true }, { text: "Weight within the 8.5 oz rule.", open: false }] }),
  section("recommendations", "Recommendations", { bodyMd: "Three moves, in order of expected effect.", recommendations: RECOMMENDATIONS as never }),
  section("comparison", "Scenario comparison", { bodyMd: "Only one variant ran, so there is nothing to compare yet." }),
  section("methodology", "Methodology, assumptions, limitations and cost", { bodyMd: "80 simulated agents, three replicas, 8 days. **Synthetic evidence: directional, best for comparing options, not for absolute market sizing.**\n\n| Item | Value |\n| --- | --- |\n| Agents | 80 |\n| Replicas | 3 |\n\nCost was $1.16 in mock mode." }),
];

const GROUP_A: ReportGroupRef = { id: "fx-grp-199", label: "$199", letter: "A", worldId: "fx-wld-2", baseSeed: 1000 };
const SCENARIO = { id: "fx-scn-launch", title: "Kestrel Apex Foam launch", question: "How will the pickleball community react to our new paddle at $219?" };

function report(id: string, extra: Partial<ReportDto>): ReportDto {
  return {
    id,
    scenarioId: SCENARIO.id,
    runGroupIds: [GROUP_A.id],
    template: "launch_pricing_memo",
    status: "ready",
    title: "Kestrel Apex Foam: Conditional go at $219",
    verdict: VERDICT,
    bottomLine: null,
    sections: MEMO_SECTIONS,
    predictions: PREDICTIONS as never,
    audit: AUDIT,
    isMock: true,
    costUsd: 1.16,
    error: null,
    createdAt: NOW,
    completedAt: NOW,
    ...extra,
  };
}

const page = (data: ReportDto, groups: readonly ReportGroupRef[], withLifts: boolean): ReportPageData => ({
  report: data,
  series: baseSources(withLifts),
  scenario: SCENARIO,
  templateLabel: "Launch & pricing",
  groups,
  agents: 80,
  days: 8,
});

const WRITING = MEMO_SECTIONS.map((s, i): ReportSection => (i < 4 ? s : { ...s, status: i === 4 ? "writing" : "pending", bodyMd: "", charts: [], evidence: [] }));
const FAILED = MEMO_SECTIONS.map((s): ReportSection => (s.id === "competitive" ? { ...s, status: "failed", bodyMd: "" } : s));
const COMPARE_GROUPS: readonly ReportGroupRef[] = [
  GROUP_A,
  { id: "fx-grp-219", label: "$219", letter: "B", worldId: "fx-wld-2", baseSeed: 1000 },
  { id: "fx-grp-239", label: "$239", letter: "C", worldId: "fx-wld-1", baseSeed: 2000 },
];

/** The report page's data for a fixture report id, or null. */
export function reportFixture(id: string): ReportPageData | null {
  switch (id) {
    case "fx-rep-memo":
      return page(report(id, {}), [GROUP_A], false);
    case "fx-rep-writing":
      return page(report(id, { status: "generating", verdict: null, predictions: [], audit: null, sections: WRITING, completedAt: null }), [GROUP_A], false);
    case "fx-rep-compare":
      return page(report(id, { runGroupIds: COMPARE_GROUPS.map((g) => g.id), title: "Launch & pricing memo: $199 vs $219 vs $239" }), COMPARE_GROUPS, true);
    case "fx-rep-failed":
      return page(report(id, { status: "partial", sections: FAILED }), [GROUP_A], false);
    default:
      return null;
  }
}
