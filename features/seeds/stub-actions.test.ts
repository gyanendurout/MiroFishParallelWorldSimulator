import { beforeEach, describe, expect, it, vi } from "vitest";

import { addTextSeedAction, addUrlSeedAction, deleteSeedAction } from "./stub-actions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const KEY = Symbol.for("pws.ui-stub-db");
const TEXT =
  "Kestrel Apex Foam launches at $219 with a carbon face and a sixteen millimetre foam core.";

function resetStore(status = "draft") {
  (globalThis as Record<symbol, unknown>)[KEY] = {
    scenarios: new Map([["s1", { status }]]),
    seeds: new Map(),
  };
}

describe("seed stub actions (API.md R6 JSON text form, R7)", () => {
  beforeEach(() => resetStore());

  it("adds a text seed with word count and preview, then deletes it", async () => {
    const added = await addTextSeedAction("s1", { text: TEXT, title: "Launch facts" });
    const seed = added.ok ? added.data.seeds[0] : undefined;

    expect(seed).toMatchObject({ kind: "text", title: "Launch facts", wordCount: 16 });
    expect((await deleteSeedAction(seed?.id ?? "")).ok).toBe(true);
    expect(await deleteSeedAction(seed?.id ?? "")).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("refuses short text, duplicates and changes while ingesting", async () => {
    const short = await addTextSeedAction("s1", { text: "short" });
    await addTextSeedAction("s1", { text: TEXT });
    const duplicate = await addTextSeedAction("s1", { text: TEXT });
    resetStore("ingesting");
    const busy = await addTextSeedAction("s1", { text: TEXT });

    expect(short).toMatchObject({ error: { code: "VALIDATION" } });
    expect(duplicate).toMatchObject({ error: { details: { reason: "duplicate_seed" } } });
    expect(busy).toMatchObject({ error: { details: { reason: "ingesting" } } });
  });

  it("does not fetch links (Lane B owns the SSRF-guarded fetcher)", async () => {
    expect(await addUrlSeedAction("s1", { url: "https://example.com" })).toMatchObject({
      ok: false,
      error: { message: "Fetching links isn't available yet. Paste the text instead." },
    });
  });
});
