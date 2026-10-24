// lib/engine/rounds/events.test.ts
import { describe, expect, it } from "vitest";

import type { DefaultRunEvent } from "@/lib/engine/schemas";
import { scenarioTemplate } from "@/lib/templates";
import { stateRecord } from "@/tests/helpers/records";
import { testSpec } from "@/tests/helpers/spec-fixture";

import { baseWorldVars, defaultRunEvents, provisionalState, renderEventContent, toEventDraft, worldVarsThrough } from "./events";

const event = (ordinal: number, round: number, variables: Record<string, number>) => ({ ordinal, round, variables });
const template = (over: Partial<DefaultRunEvent>): DefaultRunEvent => ({
  day: 2, time: "09:00", authorKind: "named_actor", authorRole: "influencer", authorLabel: "Paddle reviewer", platform: "forum", communitySlug: "nope",
  title: "Review", content: "{{subject}} at ${{price}}", setsVariables: ["price"], aboutSubject: true, ...over,
});

describe("round events (ENGINE §3.3, §6.3)", () => {
  it("renders {{var}} and {{subject}}, leaving unknown placeholders", () => {
    expect(renderEventContent("Meet {{subject}} at ${{ price }} — {{nope}}", { price: 249 }, "Kestrel Apex Foam")).toBe("Meet Kestrel Apex Foam at $249 — {{nope}}");
  });

  it("recomputes world variables from the base in ordinal order (idempotent)", () => {
    const events = [event(1, 2, { price: 229 }), event(0, 1, { price: 249, promo: 1 }), event(2, 3, { price: 199 })];
    expect(worldVarsThrough({ price: 219 }, events, 0)).toEqual({ price: 219 });
    expect(worldVarsThrough({ price: 219 }, events, 2)).toEqual({ price: 229, promo: 1 });
  });

  it("keeps a variable an event sets out of the base until that event (D51)", () => {
    expect(baseWorldVars({ worldVariables: { price: 219, colour: "teal" } }, { price: 249, launch: "online" }, [{ variables: { price: 249 } }])).toEqual({ colour: "teal", launch: "online" });
  });

  it("maps template events to drafts: the voicing actor, the variant's values, a world community (D50)", () => {
    const spec = testSpec();
    expect(defaultRunEvents({ template: "launch_pricing", spec })).toHaveLength(scenarioTemplate("launch_pricing").defaultEvents.length);
    const reviewer = toEventDraft(template({ actorRole: "reviewer" }), spec, { price: 249, message: "x" });
    expect(reviewer).toMatchObject({ authorRole: "reviewer", authorLabel: "Paddle reviewer", communitySlug: spec.communities[0]?.slug, variables: { price: 249 }, content: "{{subject}} at ${{price}}" });
    expect(toEventDraft(template({ actorRole: "athlete" }), spec, {}).authorRole).toBe("reviewer"); // no athlete: the first influencer-class actor
    expect(toEventDraft(template({ authorKind: "narrator", authorRole: "narrator", platform: "feed", communitySlug: undefined }), spec, {})).not.toHaveProperty("authorRole");
    expect(toEventDraft(template({ authorKind: "media", authorRole: "narrator", actorRole: "media", platform: "feed" }), spec, {})).toMatchObject({ authorRole: "media" });
  });

  it("carries the previous state forward into the provisional row (D12)", () => {
    const prev = stateRecord({ agentId: "a1", round: 2, awareness: 0.7, sentiment: 0.3, lastActiveRound: 2, activeTurns: 4, memoryNote: "old", fjSentiment: 0.1 });
    expect(provisionalState(prev, 3, { active: true, exposed: false })).toMatchObject({ round: 3, awareness: 0.7, sentiment: 0.3, lastActiveRound: 2, activeTurns: 4, active: true, exposed: false, memoryNote: null, fjSentiment: null });
  });
});
