import { describe, expect, it, vi } from "vitest";

import { uploadSeedFiles } from "./hooks";

const file = new File(["Foam cores have changed the market."], "notes.txt", { type: "text/plain" });

describe("uploadSeedFiles (R6 multipart)", () => {
  it("posts every file as a `file` part and returns the envelope", async () => {
    const envelope = { ok: true, data: { seeds: [], rejected: [] } };
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(envelope), { status: 201 }));

    const result = await uploadSeedFiles("s1", [file], fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];

    expect(url).toBe("/api/scenarios/s1/seeds");
    expect((init.body as FormData).getAll("file")).toHaveLength(1);
    expect(result).toEqual(envelope);
  });

  it("turns a non-envelope answer or a network failure into a safe error", async () => {
    const html = vi.fn().mockResolvedValue(new Response("<html>", { status: 502 }));
    const offline = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));

    expect(await uploadSeedFiles("s1", [file], html)).toMatchObject({
      ok: false,
      error: { code: "INTERNAL", message: expect.stringContaining("Couldn’t upload") },
    });
    expect(await uploadSeedFiles("s1", [file], offline)).toMatchObject({ ok: false });
  });

  it("says uploads are not available while the R6 route is missing (contract stub)", async () => {
    const missing = vi.fn().mockResolvedValue(new Response("<html>", { status: 404 }));

    expect(await uploadSeedFiles("s1", [file], missing)).toMatchObject({
      error: { message: "Uploading files isn’t available yet. Paste the text instead." },
    });
  });
});
