import { describe, expect, it } from "vitest";

import {
  autosavePatch,
  initialWizardState,
  nextBlocker,
  questionError,
  stateFromScenario,
  stepFromParam,
  toSettingsPatch,
  userSegmentFieldErrors,
  withNewSegment,
  wizardReducer,
  type UserSegment,
  type WizardState,
} from "./wizard-model";

const QUESTION = "How will club players react to a $219 paddle?";
const base = initialWizardState({ template: "launch_pricing" });
const segment = (name: string, share: number): UserSegment => ({
  key: name,
  name,
  share,
  description: `${name} who play several times a week at local clubs`,
});
const onPopulation = (overrides: Partial<WizardState>): WizardState => ({
  ...base,
  step: 2,
  question: QUESTION,
  ...overrides,
});

describe("wizardReducer", () => {
  it("starts on the standard preset with 80 agents (UI §11.1)", () => {
    expect([base.preset, base.populationSize]).toEqual(["standard", 80]);
  });

  it("applies a preset's world size", () => {
    expect(wizardReducer(base, { type: "preset", value: "thorough" }).populationSize).toBe(150);
  });

  it("marks the choice custom when the size is edited", () => {
    const state = wizardReducer(base, { type: "populationSize", value: 120 });

    expect([state.preset, state.populationSize]).toEqual(["custom", 120]);
  });

  it("keeps the preset when the size is set back to the preset's own", () => {
    expect(wizardReducer(base, { type: "populationSize", value: 80 }).preset).toBe("standard");
  });

  it("clamps the size to 20–300 in steps of 10", () => {
    expect(wizardReducer(base, { type: "populationSize", value: 7 }).populationSize).toBe(20);
    expect(wizardReducer(base, { type: "populationSize", value: 304 }).populationSize).toBe(300);
    expect(wizardReducer(base, { type: "populationSize", value: 124 }).populationSize).toBe(120);
  });

  it("records edits, saves and steps without touching other fields", () => {
    const edited = [
      { type: "question", value: QUESTION },
      { type: "template", value: "message_test" },
      { type: "segmentSource", value: "library" },
      { type: "libraryShares", value: { NEW: 50, REG: 50 } },
      { type: "userSegments", value: [segment("Club", 100)] },
      { type: "saved", scenarioId: "s1", at: "2026-10-18T12:41:00Z" },
      { type: "go", step: 1 },
    ] as const;

    const state = edited.reduce(wizardReducer, base);

    expect(state).toMatchObject({
      question: QUESTION,
      template: "message_test",
      segmentSource: "library",
      libraryShares: { NEW: 50, REG: 50 },
      scenarioId: "s1",
      savedAt: "2026-10-18T12:41:00Z",
      step: 1,
    });
    expect(state.userSegments).toHaveLength(1);
  });
});

describe("validation", () => {
  it("requires a 20–300 character question (FR-SCN-04)", () => {
    expect(questionError("Too short")).toBe("Write a question of 20–300 characters.");
    expect(questionError("x".repeat(301))).toBe("Write a question of 20–300 characters.");
    expect(questionError(QUESTION)).toBeNull();
  });

  it("names why Next is disabled", () => {
    expect(nextBlocker({ ...base, question: "short" })).toBe(
      "Write a question of 20–300 characters.",
    );
    expect(nextBlocker({ ...base, question: QUESTION, template: "" })).toBe("Pick a template.");
    expect(nextBlocker({ ...base, question: QUESTION })).toBeNull();
  });

  it("lets the proposed segments through on the population step", () => {
    expect(nextBlocker(onPopulation({}))).toBeNull();
  });

  it("requires own segments to total 100%", () => {
    const state = onPopulation({
      segmentSource: "user",
      userSegments: [
        segment("Club", 60),
        segment("Rec", 32),
        segment("Coach", 4),
        segment("Value", 2),
      ],
    });

    expect(nextBlocker(state)).toBe("Segments must total 100% (now 98%).");
  });

  it("requires 4–8 named and described own segments", () => {
    const three = [segment("A", 40), segment("B", 30), segment("C", 30)];
    const unnamed = [...three.slice(0, 2), segment("C", 20), { ...segment("D", 10), name: " " }];
    const undescribed = [
      ...three.slice(0, 2),
      segment("C", 20),
      { ...segment("D", 10), description: "short" },
    ];

    expect(nextBlocker(onPopulation({ segmentSource: "user", userSegments: three }))).toBe(
      "Define 4–8 segments.",
    );
    expect(nextBlocker(onPopulation({ segmentSource: "user", userSegments: unnamed }))).toBe(
      "Name every segment.",
    );
    expect(nextBlocker(onPopulation({ segmentSource: "user", userSegments: undescribed }))).toBe(
      "Describe every segment in at least 20 characters.",
    );
  });

  it("requires library shares to total 100% over 4–8 segments", () => {
    const shares = { NEW: 30, REG: 30, IMP: 20, COMP: 15 };

    expect(nextBlocker(onPopulation({ segmentSource: "library", libraryShares: shares }))).toBe(
      "Library shares must total 100% (now 95%).",
    );
    expect(
      nextBlocker(onPopulation({ segmentSource: "library", libraryShares: { NEW: 50, REG: 50 } })),
    ).toBe("Use 4–8 library segments.");
  });
});

describe("toSettingsPatch", () => {
  it("sends the population settings to updateScenarioAction", () => {
    expect(toSettingsPatch(base)).toEqual({
      populationSize: 80,
      segmentSource: "seeds",
      defaultPreset: "standard",
    });
  });

  it("sends library shares or own segments with their source, and standard for a custom preset", () => {
    const library = toSettingsPatch({
      ...base,
      preset: "custom",
      segmentSource: "library",
      libraryShares: { NEW: 100 },
    });
    const own = toSettingsPatch({
      ...base,
      segmentSource: "user",
      userSegments: [segment("Club", 100)],
    });

    expect(library).toMatchObject({ defaultPreset: "standard", libraryShares: { NEW: 100 } });
    expect(own.userSegments).toEqual([
      { name: "Club", share: 100, description: segment("Club", 100).description },
    ]);
  });
});

describe("autosavePatch (R4 merges and re-validates settings)", () => {
  it("sends question, template and the full settings when they are valid", () => {
    expect(autosavePatch({ ...base, question: QUESTION })).toEqual({
      question: QUESTION,
      template: "launch_pricing",
      settings: { populationSize: 80, segmentSource: "seeds", defaultPreset: "standard" },
    });
  });

  it("holds back an unfinished segment choice and an invalid question", () => {
    const state = { ...base, question: "short", segmentSource: "user" as const };

    expect(autosavePatch(state)).toEqual({
      template: "launch_pricing",
      settings: { populationSize: 80, defaultPreset: "standard" },
    });
  });

  it("stops sending question and template once they are locked after a world exists", () => {
    expect(
      autosavePatch({ ...base, question: QUESTION }, { questionLocked: true }),
    ).not.toHaveProperty("question");
  });
});

describe("restoring a draft (PD-24)", () => {
  it("reads the 1-based step from the URL and clamps it", () => {
    expect([
      stepFromParam("2"),
      stepFromParam("3"),
      stepFromParam("9"),
      stepFromParam(undefined),
    ]).toEqual([1, 2, 2, 0]);
  });

  it("rebuilds the state from a stored scenario", () => {
    const state = stateFromScenario(
      {
        id: "s1",
        question: QUESTION,
        template: "launch_pricing",
        updatedAt: "2026-10-18T12:41:00Z",
        settings: { populationSize: 150, segmentSource: "seeds", defaultPreset: "thorough" },
      },
      1,
    );

    expect(state).toMatchObject({
      scenarioId: "s1",
      step: 1,
      question: QUESTION,
      populationSize: 150,
      preset: "thorough",
      savedAt: "2026-10-18T12:41:00Z",
    });
  });

  it("marks a stored size that differs from its preset as custom and keeps own segments", () => {
    const state = stateFromScenario(
      {
        id: "s1",
        question: QUESTION,
        template: "custom",
        updatedAt: "2026-10-18T12:41:00Z",
        settings: {
          populationSize: 120,
          segmentSource: "user",
          userSegments: [{ name: "Club", share: 100, description: "x" }],
        },
      },
      2,
    );

    expect(state.preset).toBe("custom");
    expect(state.userSegments.map((s) => [s.key, s.name])).toEqual([["seg-1", "Club"]]);
  });
});

describe("withNewSegment", () => {
  it("takes the new row's 3% from the largest segment, so the total stays 100", () => {
    const next = withNewSegment(
      [segment("A", 40), segment("B", 30), segment("C", 20), segment("D", 10)],
      "k",
    );

    expect(next.map((s) => s.share)).toEqual([37, 30, 20, 10, 3]);
    expect(next.at(-1)).toMatchObject({ key: "k", name: "", description: "" });
  });
});

describe("userSegmentFieldErrors (inline, per field)", () => {
  it("flags a blank name and a short description that has been typed", () => {
    expect(userSegmentFieldErrors({ ...segment("A", 25), name: " " })).toEqual({
      name: "Name this segment.",
    });
    expect(userSegmentFieldErrors({ ...segment("A", 25), description: "too short" })).toEqual({
      description: "At least 20 characters.",
    });
    expect(userSegmentFieldErrors({ ...segment("A", 25), description: "" })).toEqual({});
  });
});
