import { describe, expect, it } from "vitest";

import { createRng } from "@/lib/utils/rng";

import type { PanelMockAgent, PanelMockQuestion } from "./contexts";
import { mockChatAnswer, mockPanelAnswer, mockPanelMap } from "./generators/panel";

const QUESTIONS: readonly PanelMockQuestion[] = [
  { id: "nps", type: "scale", text: "Recommend?", scale: { min: 0, max: 10 } },
  { id: "comfort", type: "scale", text: "Comfort?" },
  { id: "replace", type: "yesno", text: "Replace yours?" },
  { id: "pick", type: "choice", text: "Which?", options: ["A", "B", "C"] },
  {
    id: "md",
    type: "choice",
    choiceMode: "best_worst",
    text: "Best and worst?",
    options: ["Spin", "Power", "Price", "Warranty"],
  },
  { id: "psm", type: "price_psm", text: "Four prices?" },
  { id: "gg", type: "price_gg", text: "Buy at?", prices: [149, 249, 349] },
  { id: "why", type: "open", text: "Why?" },
];
const agent = (sentiment: number, priceSensitivity = 3): PanelMockAgent => ({
  ref: `a${sentiment}`,
  priceSensitivity,
  intent: 0.3,
  sentiment,
  affinities: { pick: [0.1, 0.9, 0.2], md: [0.4, 0.9, 0.1, 0.5] },
});

describe("mock panel answers (ENGINE.md section 19)", () => {
  it("verbalises every question type from the precomputed values", () => {
    const { answers } = mockPanelAnswer({
      agent: agent(0.4),
      questions: QUESTIONS,
      basePrice: 249,
      valueSeedKey: "pws:7:panel:0",
    });
    const text = Object.fromEntries(answers.map((a) => [a.questionId, a.text]));

    expect(Object.keys(text)).toEqual([
      "nps",
      "comfort",
      "replace",
      "pick",
      "md",
      "psm",
      "gg@149",
      "gg@249",
      "gg@349",
      "why",
    ]);
    expect(text.nps).toMatch(/^I'd say \d+ out of 10\.$/);
    expect(text.comfort).toMatch(/out of 5\.$/);
    expect(text.replace).toBe("Yes, I think so.");
    expect(text.pick).toBe("I'd pick B.");
    expect(text.md).toBe("Best: Power. Worst: Price.");
    expect(text.psm).toMatch(
      /^Too cheap below \$\d+, a bargain at \$\d+, getting expensive at \$\d+, too expensive at \$\d+\.$/,
    );
    expect(text["gg@149"]).toMatch(/^At \$149 I'm /);
  });

  it("maps the same values it verbalised, with non-increasing Gabor-Granger likelihoods", () => {
    const ctx = { questions: QUESTIONS, basePrice: 249, valueSeedKey: "pws:7:panel:0" };
    const { mappings } = mockPanelMap({ ...ctx, agents: [agent(-0.4, 5)] });
    const gg = mappings.filter((m) => m.questionId.startsWith("gg@")).map((m) => m.value ?? 0);
    const psm = mappings.find((m) => m.questionId === "psm")?.values ?? [];

    expect(mappings.some((m) => m.questionId === "why")).toBe(false);
    expect(mappings.find((m) => m.questionId === "replace")?.value).toBe(0);
    expect(gg).toEqual([...gg].sort((a, b) => b - a));
    expect(psm).toEqual([...psm].sort((a, b) => a - b));
  });
});

describe("mock chat answer", () => {
  it.each([
    [0.5, "I'm fairly positive."],
    [-0.5, "Honestly, I'm not convinced."],
    [0, "I'm still on the fence."],
  ])("reflects sentiment %s", (sentiment, mood) => {
    const answer = mockChatAnswer(
      {
        stanceText: "Curious.",
        sentiment,
        memorySummary: "",
        worldVariables: {},
        question: "Thoughts?",
      },
      createRng("pws:7:chat"),
    );

    expect(answer).toContain(mood);
    expect(answer).toContain("I haven't seen much yet.");
  });

  it("mentions world variables and the memory summary when present", () => {
    const answer = mockChatAnswer(
      {
        stanceText: "Curious.",
        sentiment: 0,
        memorySummary: "The price reveal.",
        worldVariables: { price: 249 },
        question: "?",
      },
      createRng("pws:7:chat"),
    );

    expect(answer).toContain("With price 249, ");
    expect(answer).toContain("What stuck with me: The price reveal.");
  });
});
