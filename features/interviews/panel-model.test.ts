import { describe, expect, it } from "vitest";

import {
  appendQuestions,
  blankQuestion,
  formProblem,
  issuesByQuestion,
  issuesOf,
  moveQuestion,
  panelAgents,
  priceLadder,
  questionProblem,
  sizeLine,
  toDraft,
  toCreatePanelBody,
  uniqueQuestionId,
} from "./panel-model";

describe("panel builder (FR-INT-03, EN §18.2)", () => {
  it("builds a price ladder of 3–8 prices from floor, ceiling and step", () => {
    expect(priceLadder(149, 299, 30)).toEqual({ ok: true, prices: [149, 179, 209, 239, 269, 299] });
    expect(priceLadder(149, 299, 10)).toEqual({ ok: false, error: "Use at most 8 prices (raise the step)." });
    expect(priceLadder(149, 159, 10)).toEqual({ ok: false, error: "Use at least 3 prices (lower the step)." });
    expect(priceLadder(200, 100, 10).ok).toBe(false);
    expect(priceLadder(1, 1.004, 0.001)).toEqual({ ok: false, error: "Use a step of at least $0.01." });
  });

  it("validates each card inline", () => {
    expect(questionProblem({ id: "q1", type: "open", text: "Why?" })).toBe("Write a prompt of 5–400 characters.");
    expect(questionProblem({ id: "q2", type: "choice", text: "Which one would you buy?", options: ["A"] })).toBe("Add at least two options.");
    expect(questionProblem({ id: "q3", type: "price_gg", text: "How likely are you to buy it at $X?", prices: [199, 189, 219] })).toBe("Use 3–8 ascending prices.");
    expect(questionProblem({ id: "q4", type: "scale", text: "How excited are you?", scale: { min: 1, max: 5, anchors: ["Not at all", "Very"] } })).toBeNull();
    expect(questionProblem({ id: "q5", type: "scale", text: "How excited are you?" })).toBe("Give the scale a range and at least two labels.");
    expect(questionProblem({ id: "q6", type: "choice", text: "Which one would you buy?", options: Array.from({ length: 9 }, (_, i) => `o${i}`) })).toBe("Use at most 8 options.");
    expect(questionProblem({ id: "q9", type: "choice", text: "Which one would you buy?", options: ["A", " "] })).toBe("Fill in or remove the empty options.");
    expect(questionProblem({ id: "q7", type: "price_gg", text: "How likely are you to buy it?", prices: [199, 199, 219] })).toBe("Use 3–8 ascending prices.");
    expect(questionProblem({ id: "q8", type: "price_gg", text: "How likely are you to buy it?", prices: [199, 219, 249] })).toBeNull();
  });

  it("states the panel size instead of a cost estimate (G4)", () => {
    const segments = [{ id: "COMP", agents: 16 }, { id: "VALUE", agents: 24 }];

    expect(panelAgents({ mode: "all" }, segments)).toBe(40);
    expect(panelAgents({ mode: "quota", perSegment: { COMP: 10, VALUE: 40 } }, segments)).toBe(34);
    expect(panelAgents({ mode: "random", k: 60 }, segments)).toBe(40);
    expect(sizeLine(40, 6)).toBe("40 agents × 6 questions = 240 answers");
    expect(sizeLine(1, 1)).toBe("1 agent × 1 question = 1 answers");
  });

  it("moves questions without losing any", () => {
    expect(moveQuestion(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveQuestion(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });

  it("builds the R27 body, with dryRun only when asked", () => {
    const target = { runGroupId: "g1", replicaIndex: 1, requestId: "r1" };
    const form = { title: "  ", selection: { mode: "all" as const }, questions: [] };

    expect(toCreatePanelBody(form, target)).toEqual({ requestId: "r1", runGroupId: "g1", replicaIndex: 1, title: undefined, selection: { mode: "all" }, questions: [] });
    expect(toCreatePanelBody(form, target)).not.toHaveProperty("dryRun");
    expect(toCreatePanelBody(form, target, true)).toHaveProperty("dryRun", true);
  });

  it("names the first problem of the form", () => {
    const good = { id: "a", type: "open" as const, text: "Why would you wait?" };
    const bad = { id: "b", type: "open" as const, text: "No" };

    expect(formProblem([], 10)).toBe("Add at least one question.");
    expect(formProblem([good], 0)).toBe("Choose at least one agent.");
    expect(formProblem([good, bad], 10)).toBe("Question 2: Write a prompt of 5–400 characters.");
    expect(formProblem([good], 10)).toBeNull();
  });

  it("keeps question ids unique when a bank module is added twice", () => {
    expect(uniqueQuestionId("psm", new Set(["psm"]))).toBe("psm-2");
    expect(uniqueQuestionId("x".repeat(32), new Set(["x".repeat(32)]))).toHaveLength(32);
    const once = appendQuestions([], [{ id: "psm", type: "price_psm", text: "Give four prices." }]);
    const twice = appendQuestions(once, [{ id: "psm", type: "price_psm", text: "Give four prices." }]);

    expect(twice.map((question) => question.id)).toEqual(["psm", "psm-2"]);
  });

  it("starts custom questions with the fields their type needs", () => {
    expect(blankQuestion("scale", []).scale?.anchors).toHaveLength(2);
    expect(blankQuestion("choice", []).options).toEqual(["", ""]);
    expect(blankQuestion("price_gg", []).prices).toEqual([]);
    expect(blankQuestion("price_psm", [])).toMatchObject({ productLabel: "this product" });
    expect(blankQuestion("open", [blankQuestion("open", [])]).id).toBe("custom-open-2");
  });

  it("groups server issues by question index", () => {
    const grouped = issuesByQuestion([
      { path: "questions.2.text", message: "Too short" },
      { path: "questions.2.options", message: "Needs options" },
      { path: "selection.k", message: "Too large" },
    ]);

    expect(grouped.get(2)).toEqual(["Too short", "Needs options"]);
    expect(grouped.get(-1)).toEqual(["Too large"]);
  });

  it("copies bank questions into editable drafts", () => {
    const options = ["A", "B"] as const;
    const draft = toDraft({ id: "c", type: "choice", text: "Which one?", options });

    expect(draft.options).toEqual(["A", "B"]);
    expect(draft.options).not.toBe(options);
  });

  it("reads issues only from a VALIDATION shape", () => {
    expect(issuesOf({ issues: [{ path: "a", message: "b", code: "x" }, { nope: 1 }] })).toEqual([{ path: "a", message: "b" }]);
    expect(issuesOf({ reason: "x" })).toEqual([]);
    expect(issuesOf(undefined)).toEqual([]);
  });
});
