import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/engine")>();
  const fetched = {
    kind: "url" as const,
    title: "Paddle review: foam cores in 2026",
    filename: null,
    mimeType: "text/html",
    sourceUrl: "https://example.com/paddle-review",
    finalUrl: "https://example.com/paddle-review",
    fetchedAt: new Date("2026-10-18T09:00:00.000Z"),
    byteSize: 52_000,
    contentText: "Foam cores have changed how paddles feel. ".repeat(20),
    contentHash: "url-hash",
    charCount: 860,
    wordCount: 140,
    tokenEstimate: 215,
    parseWarnings: [],
  };
  return {
    ...actual,
    prepareSeed: vi.fn(async (source: { kind: string }) =>
      source.kind === "url" ? fetched : actual.prepareSeed(source as never),
    ),
  };
});

import { POST as addSeeds } from "@/app/api/scenarios/[id]/seeds/route";
import { POST as createScenarioRoute } from "@/app/api/scenarios/route";

import { setupApiDatabase } from "../helpers/api-db";
import { call, dataOf } from "../helpers/route";

setupApiDatabase();

describe("POST /api/scenarios/:id/seeds with { url } (R6)", () => {
  it("stores the fetched page with its source and final URL", async () => {
    const created = await call(createScenarioRoute, "/api/scenarios", {
      json: { question: "How do reviewers see foam paddles in 2026?", template: "custom" },
    });
    const id = dataOf<{ scenario: { id: string } }>(created, 201).scenario.id;
    const res = await call(addSeeds, "", {
      params: { id },
      json: { url: "https://example.com/paddle-review" },
    });
    expect(dataOf<{ seeds: unknown[] }>(res, 201).seeds).toEqual([
      expect.objectContaining({
        kind: "url",
        sourceUrl: "https://example.com/paddle-review",
        fetchedAt: "2026-10-18T09:00:00.000Z",
        title: "Paddle review: foam cores in 2026",
      }),
    ]);
  });
});
