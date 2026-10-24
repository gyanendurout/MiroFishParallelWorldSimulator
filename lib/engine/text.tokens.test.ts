// lib/engine/text.tokens.test.ts — the engine's token estimate follows the ingest constant (G1 review)
import { describe, expect, it, vi } from "vitest";

import type * as Limits from "@/lib/config/limits";

import { estimateTokens } from "./text";

vi.mock("@/lib/config/limits", async (importOriginal) => {
  const actual = await importOriginal<typeof Limits>();
  return { ...actual, INGEST_LIMITS: { ...actual.INGEST_LIMITS, charsPerToken: 2 } };
});

describe("estimateTokens", () => {
  it("divides by INGEST_LIMITS.charsPerToken (the chunker's estimate), rounding up", () => {
    expect([estimateTokens("abcde"), estimateTokens(""), estimateTokens("ab")]).toEqual([3, 0, 1]);
  });
});
