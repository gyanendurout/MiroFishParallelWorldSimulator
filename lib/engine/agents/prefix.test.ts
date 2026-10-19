// lib/engine/agents/prefix.test.ts
import { describe, expect, it } from "vitest";

import { testSpec } from "@/tests/helpers/spec-fixture";

import { describeAgent, fallbackPersona } from "./persona";
import { PREFIX_VERSION, renderAgentPrefix, renderWorldBlock, splitPrefix } from "./prefix";
import { sampleWorldAgents } from "./sample";

const spec = testSpec();
const [a0, a1, brand] = sampleWorldAgents({ spec, n: 80, worldSeed: 42, indices: [0, 1, 80] });
const render = (a: NonNullable<typeof a0>, handle: string) => {
  const fb = a.segmentId
    ? fallbackPersona(describeAgent(a, spec))
    : {
        name: "Kestrel Apex Foam Official",
        persona: {
          bio: "Official account.",
          voice: {
            tone: "upbeat",
            verbosity: "medium" as const,
            emoji: "rare" as const,
            slang: [],
          },
          interests: ["gear", "news", "community"],
          changeMyMind: "Customer evidence.",
          stanceText: "Proud of the launch.",
        },
      };
  return renderAgentPrefix({
    spec,
    name: fb.name,
    handle,
    sampled: a,
    persona: fb.persona,
    ...(a.actorRole ? { actor: spec.namedActors[0] } : {}),
  });
};

describe("renderAgentPrefix (ENGINE §4.4)", () => {
  it("is at least 512 tokens and the shared world block is ≥ 560 tokens", () => {
    const p = render(a0!, "@maria42");
    expect(p.promptTokens).toBeGreaterThanOrEqual(512);
    expect(Math.ceil(renderWorldBlock(spec).length / 4)).toBeGreaterThanOrEqual(560);
    expect(PREFIX_VERSION).toBe("agent-prefix@1");
  });

  it("shares block A verbatim across agents and splits back into the two cached blocks", () => {
    const p0 = render(a0!, "@maria42");
    const p1 = render(a1!, "@james17");
    expect(p0.blockA).toBe(p1.blockA);
    expect(splitPrefix(p0.systemPrompt)).toEqual([p0.blockA, p0.blockB]);
  });

  it("has a stable hash and matches the snapshot", async () => {
    const p = render(a0!, "@maria42");
    expect(render(a0!, "@maria42").systemPromptHash).toBe(p.systemPromptHash);
    expect(p.systemPromptHash).toMatch(/^[0-9a-f]{64}$/);
    await expect(p.systemPrompt).toMatchFileSnapshot("./__snapshots__/agent-prefix.prompt.txt");
  });

  it("renders named actors as accounts", () => {
    expect(render(brand!, "@subject_official").blockB).toContain(
      "You run the brand account Kestrel Apex Foam Official (@subject_official)",
    );
  });
});
