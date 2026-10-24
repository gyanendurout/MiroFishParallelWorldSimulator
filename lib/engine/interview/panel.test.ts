import { describe, expect, it } from "vitest";

import { getEnv } from "@/lib/config/env";
import { QuestionResultSchema, type PanelAnswerRecord, type PanelQuestion } from "@/lib/engine/schemas";

import { estimatePanelCost, questionCount, questionStats } from "./panel";

const scale: PanelQuestion = { id: "q-likely", type: "scale", text: "How likely are you to buy it?", scale: { min: 1, max: 5, anchors: ["no", "unlikely", "maybe", "likely", "yes"] }, choiceMode: "single" };
const agent = (i: number): string => `00000000-0000-7000-8000-${String(i + 1).padStart(12, "0")}`;
const rec = (agentIndex: number, segmentId: string, value: number | null, text = `answer ${agentIndex}`): PanelAnswerRecord =>
  ({ agentId: agent(agentIndex), agentIndex, segmentId, questionId: "q-likely", text, value, values: null, label: "", mapConfidence: 0.9, flags: value === null ? ["unmapped"] : [] });

describe("panel statistics (ENGINE §18.3)", () => {
  it("computes n, mean, top-2-box, distribution and three representatives per segment", () => {
    const stats = questionStats(scale, [rec(0, "IMP", 5), rec(1, "IMP", 4), rec(2, "IMP", 2), rec(3, "IMP", 4), rec(4, "VALUE", 1), rec(5, "VALUE", null)]);
    expect(stats.overall).toEqual({ n: 5, mean: 3.2, top2Box: 0.6, distribution: { "1": 0.2, "2": 0.2, "4": 0.4, "5": 0.2 } });
    expect(stats.bySegment.IMP).toMatchObject({ n: 4, mean: 3.75, top2Box: 0.75 });
    expect(stats.representatives.IMP?.map((r) => r.agentId)).toEqual([agent(1), agent(3), agent(0)]);
    expect(QuestionResultSchema.safeParse(stats).success).toBe(true);
  });

  it("estimates one answer call per agent plus one mapping call per 20 agents; Gabor-Granger rungs count as questions", () => {
    expect(questionCount([scale, { ...scale, id: "gg", type: "price_gg", prices: [199, 249, 299] }])).toBe(4);
    const est = estimatePanelCost([scale, { ...scale, id: "q-two" }], 41, getEnv());
    expect(est.calls).toBe(41 + 3);
    expect(est.usd).toBeGreaterThan(0);
  });
});
