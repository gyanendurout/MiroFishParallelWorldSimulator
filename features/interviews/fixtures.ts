/**
 * TEMPORARY fixtures (USE_FIXTURES=1; removed in T4.7.5). Ids start with `fx-` (PD-16). Deterministic: the same
 * call always returns the same data, so screenshots are stable. Agents come from the world fixture (composed in
 * `app/runs/[groupId]/interview/load.ts`), so ids here are `fx-agt-<index>`.
 */
import type {
  ChatInterviewDto,
  InterviewDto,
  PanelAnswerRecord,
  PanelInterviewDto,
  PanelQuestion,
  PanelResults,
} from "./contract-stub";

export const FIXTURE_CHAT_ID = "fx-int-chat";
export const FIXTURE_PANEL_ID = "fx-int-panel";
export const FIXTURE_RUNNING_ID = "fx-int-running";
export const FIXTURE_FAILED_ID = "fx-int-failed";
export const FIXTURE_CHAT_AGENT = "fx-agt-0";

const NOW = "2026-10-18T14:30:00Z";
const SEGMENTS = ["club", "rec", "value", "pros"] as const;
const PANEL_AGENTS = 40;
const PSM_FIRST = 149;
const PSM_LAST = 299;
const PSM_N = 74;
const PSM_EXCLUDED = 6;
const GG_LADDER = [179, 199, 219, 239, 259, 279] as const;
const GG_DEMAND = [0.8, 0.74, 0.66, 0.52, 0.3, 0.18] as const;
const GG_MAX_PRICE = 199;
const RUNNING_ANSWERED = 41;
const RUNNING_TOTAL = 60;

const QUESTIONS: readonly PanelQuestion[] = [
  { id: "psm", type: "price_psm", text: "Give four prices in US dollars, each with a one-line reason.", productLabel: "this paddle", choiceMode: "single" },
  { id: "gg", type: "price_gg", text: "How likely are you to buy this paddle in the next 3 months at each of these prices?", prices: [...GG_LADDER], productLabel: "this paddle", choiceMode: "single" },
  { id: "excite", type: "scale", text: "How excited are you about this paddle?", scale: { min: 1, max: 5, anchors: ["Not at all", "Slightly", "Somewhat", "A lot", "Completely"] }, choiceMode: "single" },
  { id: "wait", type: "yesno", text: "Would you wait for a sale before buying?", choiceMode: "single" },
  { id: "choice", type: "choice", text: "Which of these would you buy?", options: ["$199 polymer core", "$249 foam core", "Keep my current paddle"], choiceMode: "single" },
  { id: "why", type: "open", text: "What would stop you from buying at $219?", choiceMode: "single" },
];

const logistic = (price: number, centre: number, width: number, rising: boolean): number => {
  const share = 1 / (1 + Math.exp(-(price - centre) / width));
  return rising ? share : 1 - share;
};
const round3 = (value: number): number => Math.round(value * 1000) / 1000;

function psmCurves() {
  return Array.from({ length: PSM_LAST - PSM_FIRST + 1 }, (_, index) => {
    const price = PSM_FIRST + index;
    return {
      price,
      tooCheap: round3(logistic(price, 168, 11, false)),
      bargain: round3(logistic(price, 205, 16, false)),
      gettingExpensive: round3(logistic(price, 222, 17, true)),
      tooExpensive: round3(logistic(price, 262, 15, true)),
    };
  });
}

type Curve = ReturnType<typeof psmCurves>[number];
const crossing = (curves: readonly Curve[], a: keyof Curve, b: keyof Curve): number | null =>
  curves.reduce<Curve | null>(
    (best, point) => (best === null || Math.abs(point[a] - point[b]) < Math.abs(best[a] - best[b]) ? point : best),
    null,
  )?.price ?? null;

function psmResult(): NonNullable<PanelResults["psm"]> {
  const curves = psmCurves();
  return {
    n: PSM_N,
    excluded: PSM_EXCLUDED,
    curves,
    pmc: crossing(curves, "tooCheap", "gettingExpensive"),
    opp: crossing(curves, "tooCheap", "tooExpensive"),
    ipp: crossing(curves, "bargain", "gettingExpensive"),
    pme: crossing(curves, "tooExpensive", "bargain"),
    intervals: { pmc: null, opp: null, ipp: null, pme: null },
    bySegment: {},
    warning: null,
  };
}

const stats = (n: number, distribution: Record<string, number>, mean: number | null = null, top2Box: number | null = null) => ({ n, mean, top2Box, distribution });
const quote = (agentIndex: number, text: string) => ({ agentId: `fx-agt-${agentIndex}`, text });

function questionResults(): PanelResults["questions"] {
  return {
    excite: {
      overall: stats(40, { "1": 0.075, "2": 0.125, "3": 0.25, "4": 0.325, "5": 0.225 }, 3.5, 0.55),
      bySegment: {
        club: stats(13, { "3": 0.15, "4": 0.45, "5": 0.4 }, 4.25, 0.85),
        rec: stats(12, { "2": 0.2, "3": 0.4, "4": 0.3, "5": 0.1 }, 3.3, 0.4),
        value: stats(9, { "1": 0.3, "2": 0.3, "3": 0.2, "4": 0.2 }, 2.3, 0.2),
        pros: stats(6, { "4": 0.5, "5": 0.5 }, 4.5, 1),
      },
      representatives: {},
    },
    wait: {
      overall: stats(40, { yes: 0.55, no: 0.45 }),
      bySegment: {
        club: stats(13, { yes: 0.3, no: 0.7 }),
        rec: stats(12, { yes: 0.6, no: 0.4 }),
        value: stats(9, { yes: 0.9, no: 0.1 }),
        pros: stats(6, { yes: 0.2, no: 0.8 }),
      },
      representatives: {},
    },
    choice: {
      overall: stats(40, { "$199 polymer core": 0.3, "$249 foam core": 0.25, "Keep my current paddle": 0.45 }),
      bySegment: {},
      representatives: {},
    },
    why: {
      overall: stats(40, {}),
      bySegment: {},
      representatives: {
        club: [quote(0, "Honestly, I need to hit it first. Foam cores can feel dead after a month."), quote(4, "At $219 it has to beat my current paddle on a demo day, not on a spec sheet.")],
        rec: [quote(1, "I play twice a week. I cannot justify $219 for that."), quote(5, "If my partner buys one first I would try it.")],
        value: [quote(2, "I would wait for a sale; last year the same price dropped by $40 in spring.")],
        pros: [quote(3, "Tournament approval status is the first thing I check.")],
      },
    },
  };
}

function panelResults(): PanelResults {
  return {
    questions: questionResults(),
    psm: psmResult(),
    gaborGranger: {
      n: 40,
      ladder: [...GG_LADDER],
      demand: [...GG_DEMAND],
      revenue: GG_LADDER.map((price, i) => price * (GG_DEMAND[i] ?? 0)),
      revenueMaxPrice: GG_MAX_PRICE,
      elasticities: [-0.6, -0.9, -1.8, -4.1, -3.2],
      bySegment: {},
    },
    excluded: {},
  };
}

function panelAnswers(): PanelAnswerRecord[] {
  return Array.from({ length: PANEL_AGENTS }, (_, index) => index).flatMap((index) => {
    const segmentId = SEGMENTS[index % SEGMENTS.length] ?? null;
    const base = { agentId: `fx-agt-${index}`, agentIndex: index, segmentId, mapConfidence: 0.9, flags: [] as PanelAnswerRecord["flags"] };
    const excite = 1 + ((index * 7) % 5);
    return [
      { ...base, questionId: "excite", text: "It looks interesting, but I want to try it first.", value: excite, values: null, label: `${excite} of 5` },
      { ...base, questionId: "wait", text: index % 2 === 0 ? "I would wait for a sale." : "No, I would buy it now.", value: index % 2 === 0 ? 1 : 0, values: null, label: index % 2 === 0 ? "Yes" : "No" },
      { ...base, questionId: "why", text: "Price against my current paddle and no way to try it.", value: null, values: null, label: "" },
    ];
  });
}

function panelBase(id: string): Pick<PanelInterviewDto, "kind" | "id" | "replicaIndex" | "panel"> {
  return { kind: "panel", id, replicaIndex: 0, panel: { questions: QUESTIONS, agentCount: PANEL_AGENTS } };
}

function chatFixture(): ChatInterviewDto {
  return {
    kind: "chat",
    id: FIXTURE_CHAT_ID,
    status: "active",
    agentId: FIXTURE_CHAT_AGENT,
    replicaIndex: 0,
    transcript: [
      { id: "t1", role: "user", text: "What would make you buy at $219?", at: NOW },
      { id: "t2", role: "agent", text: "Honestly? A demo day. I have been burned by paddles that felt dead after a month. I would want to hit it first.", at: NOW },
      { id: "t3", role: "user", text: "Is $219 fair for you?", at: NOW },
      { id: "t4", role: "agent", text: "", at: NOW, error: true },
    ],
  };
}

/** R28 for `fx-*` ids; null for anything else (the page then answers 404). */
export function interviewFixture(id: string): InterviewDto | null {
  switch (id) {
    case FIXTURE_CHAT_ID:
      return chatFixture();
    case FIXTURE_PANEL_ID:
      return { ...panelBase(id), status: "completed", title: "Price panel · 40 agents", progress: { answered: PANEL_AGENTS, total: PANEL_AGENTS }, results: panelResults(), answers: panelAnswers(), estimateUsd: 0.31 };
    case FIXTURE_RUNNING_ID:
      return { ...panelBase(id), status: "running", title: "Price panel · 60 agents", progress: { answered: RUNNING_ANSWERED, total: RUNNING_TOTAL }, results: null, estimateUsd: 0.31 };
    case FIXTURE_FAILED_ID:
      return { ...panelBase(id), status: "failed", title: "Price panel · 60 agents", progress: { answered: 12, total: RUNNING_TOTAL }, results: null };
    default:
      return null;
  }
}
