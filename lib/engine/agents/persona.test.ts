// lib/engine/agents/persona.test.ts
import { describe, expect, it } from "vitest";

import {
  normalizePersonaBatch,
  PersonaProfileSchema,
  type PersonaBatchLLM,
} from "@/lib/engine/schemas";
import { testSpec } from "@/tests/helpers/spec-fixture";

import {
  describeAgent,
  fallbackPersona,
  mergeInterestTags,
  personaMismatches,
  stanceWords,
} from "./persona";
import { sampleWorldAgents } from "./sample";

const spec = testSpec();
const agents = sampleWorldAgents({ spec, n: 80, worldSeed: 42, indices: [0, 1] });
const described = agents.map((a) => describeAgent(a, spec));

const persona = (
  index: number,
  over: Partial<PersonaBatchLLM["personas"][number]> = {},
): PersonaBatchLLM["personas"][number] => ({
  index,
  echo: { age: described[index]?.age ?? 0, segmentId: described[index]?.segmentId ?? "" },
  name: "Maria Lopez",
  handle: "Maria Lopez!!",
  bio: "Maria plays twice a week.",
  voice: { tone: "warm and direct", verbosity: "medium", emoji: "rare", slang: ["dink"] },
  interests: ["dinking"],
  changeMyMind: "A demo day.",
  stanceText: "Curious but careful.",
  ...over,
});

describe("persona inputs are words, not numbers (ENGINE §4.3)", () => {
  it("describes an agent in words and keeps the numbers for the mock context only", () => {
    const d = described[0];
    expect(d?.persuadability).toMatch(/^(easy|medium|hard) to persuade$/);
    expect(["low", "mid", "high"]).toContain(d?.extraversion);
    expect(d?.numbers.baselineSentiment).toBe(agents[0]?.baseline.sentiment);
    expect(stanceWords({ aware: false, sentiment: 0.4, intent: 0.7 }, "Kestrel Apex Foam")).toBe(
      "has not heard of Kestrel Apex Foam yet",
    );
    expect(stanceWords({ aware: true, sentiment: -0.3, intent: 0.1 }, "Kestrel")).toBe(
      "knows Kestrel, feels negative about it and is unlikely to buy",
    );
  });
});

describe("personas around T1.2c's normalizePersonaBatch", () => {
  it("reports echo mismatches (the model cannot change sampled numbers, FR-WLD-07)", () => {
    const batch = normalizePersonaBatch(
      { personas: [persona(0, { echo: { age: 99, segmentId: "XX" } }), persona(1)] },
      { agents: described.map((d) => ({ index: d.index, fallbackInterests: d.interests })) },
    );
    expect(personaMismatches(batch, described)).toEqual([0]);
  });

  it("keeps no numeric field a reply adds: a persona has none besides index and echo (FR-WLD-07)", () => {
    const tampered = {
      ...persona(0),
      age: 19,
      stubbornness: 0.99,
      ocean: { o: 1, c: 1, e: 1, a: 1, n: 1 },
    } as PersonaBatchLLM["personas"][number];
    const batch = normalizePersonaBatch(
      { personas: [tampered] },
      { agents: [{ index: 0, fallbackInterests: ["gear"] }] },
    );
    expect(Object.keys(batch.personas[0] ?? {}).toSorted()).toEqual([
      "bio",
      "changeMyMind",
      "echo",
      "handle",
      "index",
      "interests",
      "name",
      "stanceText",
      "voice",
    ]);
  });

  it("cuts a long fallback stance to 200 characters without splitting one", () => {
    const d = described[1] ?? fail();
    const fb = fallbackPersona({ ...d, stance: `knows ${"🎾".repeat(300)}` });
    expect(fb.persona.stanceText.isWellFormed()).toBe(true);
    expect(PersonaProfileSchema.safeParse(fb.persona).success).toBe(true);
  });

  it("builds deterministic fallbacks with valid handles and merges interest tags", () => {
    const fb = fallbackPersona(described[1] ?? fail());
    expect(fallbackPersona(described[1] ?? fail())).toEqual(fb);
    expect(fb.handle).toMatch(/^@[a-z0-9_]{3,20}$/);
    expect(mergeInterestTags(["gear", "value"], ["Gear", "Weekend Games", ""])).toEqual([
      "gear",
      "value",
      "weekend-games",
    ]);
  });
});

function fail(): never {
  throw new Error("fixture");
}
