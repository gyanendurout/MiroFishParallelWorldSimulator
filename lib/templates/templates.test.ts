import { describe, expect, it } from "vitest";

import { ENV_TUNABLES } from "@/lib/config/limits";
import {
  REPORT_TEMPLATE_IDS,
  RUN_PRESET_IDS,
  SCENARIO_TEMPLATE_IDS,
} from "@/lib/engine/schemas/enums";
import { LIBRARY_SEGMENT_IDS } from "@/lib/engine/schemas/scenario";

import { APPROVAL_SHOCK } from "./examples/approval-shock";
import { PREMIUM_PRICE_LADDER } from "./examples/premium-price-ladder";
import { GENERIC_COMPETITORS, MARKET_FACTS_SEED } from "./examples/shared";
import { VALUE_CHALLENGER } from "./examples/value-challenger";
import {
  ACTOR_OVERLAY,
  DEFAULT_GG_LADDER,
  DEFAULT_LIBRARY_SHARES,
  EVENT_AUTHORS,
  EXAMPLES,
  FLAGSHIP_PRICE_RANGE,
  PRICE_BANDS,
  QUESTION_BANK,
  REPORT_TEMPLATES,
  REPORT_TEMPLATE_DEFS,
  ROUND_SCHEDULES,
  RUN_PRESETS,
  SCENARIO_TEMPLATES,
  SEGMENT_LIBRARY,
  SUGGESTED_PANEL_MODULES,
  TEMPLATE_COMMUNITIES,
  actorOverlayCount,
  exampleByKey,
  ladderFromPrices,
  priceBandOf,
  scenarioTemplate,
  scenarioTemplateDefaults,
} from "./index";

const sum = (values: readonly number[]) => values.reduce((total, v) => total + v, 0);
const minuteOf = (day: number, time: string) =>
  (day - 1) * 1440 + Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const LAUNCH_WEEK_END = 540 + sum(ROUND_SCHEDULES["launch-week"].hours) * 60;

describe("scenario templates (ENGINE.md section 3.3)", () => {
  it("defines the seven templates in enum order, each with an existing report template", () => {
    expect(SCENARIO_TEMPLATES.map((t) => t.id)).toEqual([...SCENARIO_TEMPLATE_IDS]);
    for (const t of SCENARIO_TEMPLATES)
      expect(REPORT_TEMPLATES[t.defaultReportTemplate]).toBeDefined();
  });

  it("matches the FR-EVT-02 default events", () => {
    const counts = Object.fromEntries(
      SCENARIO_TEMPLATES.map((t) => [t.id, t.defaultEvents.length]),
    );

    expect(counts).toEqual({
      launch_pricing: 3,
      message_test: 1,
      pr_crisis: 3,
      competitor_move: 2,
      policy_change: 2,
      sponsorship: 3,
      custom: 0,
    });
    expect(scenarioTemplate("launch_pricing").defaultEvents[1]).toMatchObject({
      day: 3,
      time: "09:00",
      authorKind: "brand",
      authorRole: "brand",
      setsVariables: ["price"],
    });
  });

  it("keeps events inside launch-week, in the template's communities, setting declared variables", () => {
    for (const t of SCENARIO_TEMPLATES) {
      const slugs = t.defaultCommunities.map((c) => c.slug);
      for (const e of t.defaultEvents) {
        expect(minuteOf(e.day, e.time)).toBeGreaterThanOrEqual(540);
        expect(minuteOf(e.day, e.time)).toBeLessThan(LAUNCH_WEEK_END);
        if (e.communitySlug) expect(slugs).toContain(e.communitySlug);
        for (const name of e.setsVariables) expect(t.worldVariables).toContain(name);
      }
    }
  });

  it("gives scenario settings defaults per template", () => {
    expect(scenarioTemplateDefaults("launch_pricing")).toEqual({
      populationSize: 80,
      segmentSource: "seeds",
      defaultReportTemplate: "launch_pricing_memo",
      defaultPreset: "standard",
    });
    expect(scenarioTemplateDefaults("custom").defaultReportTemplate).toBe("market_pulse");
  });
});

describe("report templates (ENGINE.md section 17.2)", () => {
  it("defines the five templates; only the memo has a verdict; calibration review is Later", () => {
    expect(Object.keys(REPORT_TEMPLATES)).toEqual([...REPORT_TEMPLATE_IDS]);
    expect(
      Object.values(REPORT_TEMPLATES)
        .filter((t) => t.hasVerdict)
        .map((t) => t.id),
    ).toEqual(["launch_pricing_memo"]);
    expect(REPORT_TEMPLATES.calibration_review.available).toBe(false);
  });

  it("orders the memo's 12 sections (FR-RPT-04)", () => {
    expect(REPORT_TEMPLATES.launch_pricing_memo.sections.map((s) => s.id)).toEqual([
      "verdict",
      "executive-summary",
      "predictions",
      "timeline",
      "segments",
      "price-value",
      "narratives",
      "competitive",
      "risks",
      "recommendations",
      "comparison",
      "methodology",
    ]);
  });

  it("has unique section ids; non-memo templates open with bottom-line and close with methodology", () => {
    for (const t of Object.values(REPORT_TEMPLATES)) {
      const ids = t.sections.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      if (t.available && !t.hasVerdict)
        expect([ids[0], ids.at(-1)]).toEqual(["bottom-line", "methodology"]);
    }
  });
});

describe("question bank (ENGINE.md section 18.8)", () => {
  it("has 14 ordered modules with unique question ids", () => {
    const ids = QUESTION_BANK.flatMap((m) => m.questions.map((q) => q.id));

    expect(QUESTION_BANK.map((m) => m.order)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("asks PSM once, Gabor-Granger on an ascending ladder and MaxDiff on 4-8 items", () => {
    const questions = QUESTION_BANK.flatMap((m) => m.questions);
    const gg = questions.find((q) => q.type === "price_gg");
    const maxdiff = questions.find((q) => q.choiceMode === "best_worst");

    expect(questions.filter((q) => q.type === "price_psm")).toHaveLength(1);
    expect(gg?.prices).toEqual([...(gg?.prices ?? [])].sort((a, b) => a - b));
    expect(maxdiff?.options?.length).toBeGreaterThanOrEqual(4);
    expect(QUESTION_BANK.find((m) => m.id === "anti-sycophancy")?.questions).toHaveLength(6);
  });
});

describe("segment library (ENGINE.md section 3.4)", () => {
  it("has the eight library segments with VALUE as the only skeptic", () => {
    expect(SEGMENT_LIBRARY.map((s) => s.id)).toEqual([...LIBRARY_SEGMENT_IDS]);
    expect(SEGMENT_LIBRARY.filter((s) => s.isSkeptic).map((s) => s.id)).toEqual(["VALUE"]);
  });

  it("default shares sum to 1", () => {
    expect(sum(SEGMENT_LIBRARY.map((s) => s.share))).toBeCloseTo(1, 9);
    expect(sum(Object.values(DEFAULT_LIBRARY_SHARES))).toBe(100);
  });

  it("orders the actor overlay and sizes it as clamp(round(0.04 N), 4, 12)", () => {
    expect(ACTOR_OVERLAY.map((a) => a.role)).toEqual([
      "brand",
      "reviewer",
      "competitor",
      "media",
      "forum_regular",
      "retailer",
      "customer_service",
      "governing_body",
      "reviewer",
      "competitor",
      "athlete",
      "media",
    ]);
    expect([20, 80, 150, 300].map(actorOverlayCount)).toEqual([4, 4, 6, 12]);
  });
});

describe("examples (ENGINE.md section 3.5)", () => {
  it("defines the three examples with library mixes that sum to 1", () => {
    expect(EXAMPLES.map((e) => e.key)).toEqual([
      "ex1-premium-ladder",
      "ex2-delisting-shock",
      "ex3-value-challenger",
    ]);
    for (const e of EXAMPLES) {
      expect(sum(Object.values(e.segmentMix)) / 100).toBeCloseTo(1, 9);
      for (const id of Object.keys(e.segmentMix)) expect(LIBRARY_SEGMENT_IDS).toContain(id);
    }
  });

  it("uses the standard preset, Days 1-8, the template's variables and communities, and the suggested panel", () => {
    for (const e of EXAMPLES) {
      const template = scenarioTemplate(e.template);
      const slugs = template.defaultCommunities.map((c) => c.slug);
      expect(e.preset).toBe("standard");
      expect(e.suggestedPanel).toEqual(["van-westendorp", "gabor-granger", "anti-sycophancy"]);
      for (const v of e.variants)
        expect(template.worldVariables).toEqual(expect.arrayContaining(Object.keys(v.variables)));
      for (const ev of e.events) {
        expect(ev.day).toBeLessThanOrEqual(8);
        if (ev.communitySlug) expect(slugs).toContain(ev.communitySlug);
      }
    }
  });

  it("dates every seed fact", () => {
    const lines = EXAMPLES.flatMap((e) => e.seeds.flatMap((s) => s.text.split("\n")));

    expect(lines.every((line) => line.startsWith("As of 2026-10-18: "))).toBe(true);
  });

  it("names all three generic competitors in every example and looks examples up by key", () => {
    for (const e of EXAMPLES) {
      expect(e.competitors.map((c) => c.key)).toEqual([
        "leader-flagship",
        "carbon-specialist",
        "value-challenger",
      ]);
    }
    expect(exampleByKey("ex3-value-challenger")?.title).toBe("Value challenger");
    expect(exampleByKey("ex9-missing")).toBeUndefined();
  });
});

/** Every object reachable from `value`, the value itself first. */
const objectsIn = (value: unknown): object[] =>
  typeof value === "object" && value !== null
    ? [value, ...Object.values(value).flatMap(objectsIn)]
    : [];

describe("template data is immutable", () => {
  const exported = {
    ACTOR_OVERLAY,
    APPROVAL_SHOCK,
    DEFAULT_GG_LADDER,
    DEFAULT_LIBRARY_SHARES,
    EVENT_AUTHORS,
    EXAMPLES,
    FLAGSHIP_PRICE_RANGE,
    GENERIC_COMPETITORS,
    MARKET_FACTS_SEED,
    PREMIUM_PRICE_LADDER,
    PRICE_BANDS,
    QUESTION_BANK,
    REPORT_TEMPLATES,
    REPORT_TEMPLATE_DEFS,
    ROUND_SCHEDULES,
    RUN_PRESETS,
    SCENARIO_TEMPLATES,
    SEGMENT_LIBRARY,
    SUGGESTED_PANEL_MODULES,
    TEMPLATE_COMMUNITIES,
    VALUE_CHALLENGER,
  };

  it.each(Object.entries(exported))("%s is frozen at every depth", (_name, value) => {
    expect(objectsIn(value).filter((o) => !Object.isFrozen(o))).toEqual([]);
  });

  it("throws when nested data is changed", () => {
    const event = SCENARIO_TEMPLATES[0]?.defaultEvents[0] as { title: string };
    const seeds = EXAMPLES[0]?.seeds as unknown[];
    const preset = RUN_PRESETS.quick.schedule as { rounds: number };

    expect(() => {
      event.title = "changed";
    }).toThrow(TypeError);
    expect(() => seeds.push({})).toThrow(TypeError);
    expect(() => {
      preset.rounds = 1;
    }).toThrow(TypeError);
  });
});

describe("round schedules and run presets (ENGINE.md section 6)", () => {
  it("launch-week = 16 rounds / 192 h; extended = 20 / 288 h; uniform-12h = 14 / 168 h", () => {
    const shape = (id: keyof typeof ROUND_SCHEDULES) => [
      ROUND_SCHEDULES[id].hours.length,
      sum(ROUND_SCHEDULES[id].hours),
    ];

    expect(shape("launch-week")).toEqual([16, 192]);
    expect(shape("launch-week-extended")).toEqual([20, 288]);
    expect(shape("uniform-12h")).toEqual([14, 168]);
  });

  it("keeps run presets inside MAX_AGENTS, MAX_ROUNDS and MAX_REPLICAS", () => {
    expect(Object.keys(RUN_PRESETS)).toEqual([...RUN_PRESET_IDS]);
    expect(RUN_PRESETS).toMatchObject({
      quick: { size: 40, replicas: 1, schedule: { preset: "uniform-12h", rounds: 8 } },
      standard: { size: 80, replicas: 3, schedule: { preset: "launch-week", rounds: 16 } },
      thorough: {
        size: 150,
        replicas: 5,
        schedule: { preset: "launch-week-extended", rounds: 20 },
      },
    });
    for (const p of Object.values(RUN_PRESETS)) {
      expect(p.size).toBeLessThanOrEqual(ENV_TUNABLES.MAX_AGENTS.max);
      expect(p.replicas).toBeLessThanOrEqual(ENV_TUNABLES.MAX_REPLICAS.max);
      expect(p.schedule.rounds).toBeLessThanOrEqual(
        ROUND_SCHEDULES[p.schedule.preset].hours.length,
      );
      expect(p.schedule.rounds).toBeLessThanOrEqual(ENV_TUNABLES.MAX_ROUNDS.max);
    }
  });
});

describe("prices", () => {
  it("bands prices and builds Gabor-Granger ladders from variant prices", () => {
    expect([99, 100, 249, 333].map(priceBandOf)).toEqual(["entry", "mid", "premium", "elite"]);
    expect(ladderFromPrices([333, 199, 249, 299, 199])).toEqual([199, 249, 299, 333]);
    expect(ladderFromPrices([299])).toEqual([99, 149, 199, 249, 299, 349]);
  });
});
