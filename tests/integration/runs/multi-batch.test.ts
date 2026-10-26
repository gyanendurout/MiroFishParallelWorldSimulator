// tests/integration/runs/multi-batch.test.ts — TESTING §7: several batches per round; completion order never matters
import { describe, expect, it } from "vitest";

import type { AiClient } from "@/lib/ai/types";
import type { EngineContext } from "@/lib/engine";
import { runDigest } from "@/lib/engine/runs/digest";
import { createRng } from "@/lib/utils/rng";

import { replicaSetup } from "../helpers/canonical";
import { completeReplica } from "../helpers/run-replica";
import { createTestEngine } from "../helpers/test-context";

/** The same client, but every call resolves after a seeded 0–4 ms delay, so completions arrive out of order. */
function outOfOrder(ai: AiClient): AiClient {
  const rng = createRng("test:multi-batch:delays");
  return {
    provider: ai.provider,
    structured: async (args) => {
      await new Promise((resolve) => setTimeout(resolve, rng.int(0, 4)));
      return ai.structured(args);
    },
  };
}

async function multiBatchReplica(ctx: EngineContext): Promise<{ runId: string; steps: readonly string[] }> {
  const { runId } = await replicaSetup(ctx, { size: 60, maxActivePerRound: 40 });
  return { runId, steps: (await completeReplica(ctx, runId)).steps };
}

describe("multi-batch rounds (TESTING §7, ENGINE §7.3)", () => {
  it("splits each round's active agents into batches of ≤ 20, one turn per active agent", async () => {
    const t = await createTestEngine();
    const { runId, steps } = await multiBatchReplica(t.ctx);
    const turns = (await t.ctx.repos.llmCalls.listByRun(runId)).filter((c) => c.purpose === "agent_turn");
    expect(steps.some((s) => s.endsWith("-batch-02"))).toBe(true);
    for (const round of [1, 2, 3]) {
      const active = (await t.ctx.repos.agentStates.listByRound(runId, round)).filter((s) => s.active);
      const batches = steps.filter((s) => s.startsWith(`round-0${round}-batch-`));
      const calls = turns.filter((c) => c.stepId?.startsWith(`round-0${round}-batch-`));
      expect([calls.length, batches.length]).toEqual([active.length, Math.ceil(active.length / 20)]);
      expect(batches.every((b) => calls.filter((c) => c.stepId === b).length <= 20)).toBe(true);
    }
    await t.close();
  });

  it("gives the same digest when the calls complete in a random order", async () => {
    const [plain, shuffled] = await Promise.all([createTestEngine(), createTestEngine()]);
    const a = await multiBatchReplica(plain.ctx);
    const b = await multiBatchReplica({ ...shuffled.ctx, ai: outOfOrder(shuffled.ctx.ai) });
    expect(b.steps).toEqual(a.steps);
    expect(await runDigest(shuffled.ctx, b.runId)).toBe(await runDigest(plain.ctx, a.runId));
    await Promise.all([plain.close(), shuffled.close()]);
  });
});
