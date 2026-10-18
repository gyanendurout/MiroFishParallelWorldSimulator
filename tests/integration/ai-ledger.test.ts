import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { createLlmCallRecorder } from "@/lib/ai/calls";
import { createAiClient } from "@/lib/ai/structured";
import type { LlmCallRow } from "@/lib/ai/types";
import { parseEnv } from "@/lib/config/env";
import { createRepositories, type NewLlmCall } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";

import { makeRunFixture } from "./helpers/factories";

// Compile-time contract: lib/ai rows are valid lib/db inserts (lib/ai may not import lib/db).
const rowsFit = (rows: readonly LlmCallRow[]): readonly NewLlmCall[] => rows;

describe("AI layer -> llm_calls ledger", () => {
  let t: TestDatabase;

  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(() => t.close());

  it("records every mock call through the repository with cost 0", async () => {
    const repos = createRepositories(t.db);
    const { scenario, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const onCall = createLlmCallRecorder(
      { insert: (rows) => repos.llmCalls.insertMany(rowsFit(rows)) },
      { logPrompts: false },
    );
    const client = createAiClient({ env: parseEnv({}), onCall });
    const schema = z.object({ summary: z.string() });

    await client.structured({
      purpose: "memory_summary",
      llmSchema: schema,
      schema,
      normalize: (raw) => raw,
      instructions: [{ text: "Persona", cache: true }],
      prompt: "Summarise.",
      maxOutputTokens: 300,
      temperature: 0.3,
      promptVersion: "memory-summary@1",
      mockContext: { notes: ["one", "two"] },
      mockSeedKey: "pws:1000:mock:memory_summary:1:0",
      ref: { scenarioId: scenario.id, refType: "run", refId: runId, runId },
    });

    expect(await repos.llmCalls.sumByRun(runId)).toEqual({ costUsd: 0, calls: 1 });
  });
});
