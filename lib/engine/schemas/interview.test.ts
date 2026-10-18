import { describe, expect, it } from "vitest";

import {
  PanelQuestionSchema,
  normalizePanelAnswers,
  normalizePanelMapping,
  type MappedQuestion,
} from "./interview";

const QUESTIONS: readonly MappedQuestion[] = [
  { id: "sc", type: "scale" },
  { id: "nps", type: "scale", scale: { min: 0, max: 10 } },
  { id: "yn", type: "yesno" },
  { id: "pick", type: "choice", optionCount: 3 },
  { id: "md", type: "choice", choiceMode: "best_worst", optionCount: 4 },
  { id: "md2", type: "choice", choiceMode: "best_worst" },
  { id: "psm", type: "price_psm" },
  { id: "gg", type: "price_gg" },
  { id: "open", type: "open" },
];

describe("normalizePanelMapping range checks (ENGINE.md section 18.3)", () => {
  it.each([
    ["sc", 3, null, true],
    ["sc", 3.5, null, false],
    ["sc", 6, null, false],
    ["sc", null, null, false],
    ["nps", 0, null, true],
    ["nps", 11, null, false],
    ["yn", 1, null, true],
    ["yn", 2, null, false],
    ["pick", 2, null, true],
    ["pick", 3, null, false],
    ["pick", 1.5, null, false],
    ["pick", null, null, false],
    ["md", null, [1, 3], true],
    ["md", null, [1], false],
    ["md", null, [1, 4], false],
    ["md", null, null, false],
    ["md2", null, [0, 1], true],
    ["psm", null, [50, 99, 199, 299], true],
    ["psm", null, [50, 0, 199, 299], false],
    ["psm", null, null, false],
    ["gg@249", 5, null, true],
    ["gg@249", 0, null, false],
    ["gg@249", null, null, false],
    ["open", null, null, true],
  ] as const)("%s value=%s values=%j is valid: %s", (questionId, value, values, valid) => {
    const raw = {
      agentRef: "A1",
      questionId,
      value,
      values: values ? [...values] : null,
      label: "x",
      confidence: 0.5,
    };

    const [mapping] = normalizePanelMapping(
      { mappings: [raw] },
      { agentRefs: ["A1"], questions: QUESTIONS },
    ).mappings;

    expect(mapping?.flags).toEqual(valid ? [] : ["unmapped"]);
    expect(mapping?.value ?? null).toBe(valid ? value : null);
  });
});

describe("normalizePanelAnswers", () => {
  it("keeps known question ids once, trimmed, and caps answers at 120 words", () => {
    const long = Array.from({ length: 130 }, (_, i) => `w${i}`).join(" ");

    const result = normalizePanelAnswers(
      {
        answers: [
          { questionId: " gg@249 ", text: long },
          { questionId: "gg@249", text: "duplicate" },
          { questionId: "unknown", text: "dropped" },
        ],
      },
      { questionIds: ["gg@249"] },
    );

    expect(result.answers).toHaveLength(1);
    expect(result.answers[0]?.questionId).toBe("gg@249");
    expect(result.answers[0]?.text.split(" ").length).toBeLessThanOrEqual(121);
  });
});

describe("PanelQuestionSchema cross-field rules (ENGINE.md section 18.2)", () => {
  const question = {
    id: "q1",
    type: "scale" as const,
    text: "How likely are you to buy it?",
    scale: { min: 1, max: 5, anchors: ["Not at all", "Certainly"] },
  };

  it("accepts a well-formed question", () => {
    expect(PanelQuestionSchema.safeParse(question).success).toBe(true);
  });

  it.each([
    [
      "a scale whose min is not below its max",
      { ...question, scale: { ...question.scale, min: 5 } },
    ],
    ["a choice question without options", { ...question, type: "choice", scale: undefined }],
    ["a choice question with one option", { ...question, type: "choice", options: ["Only"] }],
    ["a falling price ladder", { ...question, type: "price_gg", prices: [199, 149, 249] }],
    [
      "a price ladder with a repeated price",
      { ...question, type: "price_gg", prices: [149, 149, 249] },
    ],
  ])("rejects %s", (_label, candidate) => {
    expect(PanelQuestionSchema.safeParse(candidate).success).toBe(false);
  });
});
