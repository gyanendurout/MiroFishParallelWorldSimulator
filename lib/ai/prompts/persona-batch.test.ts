// lib/ai/prompts/persona-batch.test.ts
import { describe, expect, it } from "vitest";

import { describeAgent } from "@/lib/engine/agents/persona";
import { sampleWorldAgents } from "@/lib/engine/agents/sample";
import { testSpec } from "@/tests/helpers/spec-fixture";

import { buildPersonaPrompt, PROMPT_VERSION } from "./persona-batch";

describe("persona@1 prompt", () => {
  const spec = testSpec();
  const agents = sampleWorldAgents({ spec, n: 80, worldSeed: 42, indices: [0, 1, 2] }).map((a) =>
    describeAgent(a, spec),
  );
  const p = buildPersonaPrompt({
    worldBrief: spec.worldBrief,
    subject: spec.subject.name,
    competitors: spec.competitors,
    agents,
  });

  it("matches the snapshot and never prints sampled numbers", async () => {
    expect(PROMPT_VERSION).toBe("persona@1");
    expect(p.prompt).not.toMatch(/0\.\d{2,}/);
    await expect(
      [p.instructions.map((b) => b.text).join("\n---\n"), p.prompt].join("\n===\n"),
    ).toMatchFileSnapshot("./__snapshots__/persona.prompt.txt");
  });

  it("builds the PersonaBatchMock with the sampled numbers the mock voice needs", () => {
    expect(p.mock.subjectName).toBe(spec.subject.name);
    expect(p.mock.agents.map((a) => [a.index, a.segmentId, typeof a.extraversion])).toEqual(
      agents.map((a) => [a.index, a.segmentId, "number"]),
    );
  });
});
