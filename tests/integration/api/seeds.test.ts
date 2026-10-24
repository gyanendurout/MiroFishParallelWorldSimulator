import { describe, expect, it } from "vitest";

import { POST as addSeeds } from "@/app/api/scenarios/[id]/seeds/route";
import { POST as createScenarioRoute } from "@/app/api/scenarios/route";
import { DELETE as deleteSeed } from "@/app/api/seeds/[id]/route";
import { getRepositories } from "@/lib/db/repositories";
import type { SeedDto } from "@/lib/engine/schemas/dto";

import { buildPdf, buildScannedPdf } from "../../fixtures/ingest/build";
import { setupApiDatabase, stubEnv } from "../helpers/api-db";
import { call, dataOf, errorOf, ORIGIN } from "../helpers/route";

setupApiDatabase();
type Added = { seeds: SeedDto[]; rejected: { filename: string; error: { code: string } }[] };
type Issues = { issues: { path: string }[] };
const TEXT =
  "Kestrel Apex is a foam-core paddle that launches at $219 on 3 March 2026 with an 18-month warranty.";
const UNKNOWN = "0192f1c4-0000-7000-8000-000000000999";

async function scenarioId(): Promise<string> {
  const res = await call(createScenarioRoute, "/api/scenarios", {
    json: {
      question: "How will players react to the Kestrel Apex at $219?",
      template: "launch_pricing",
    },
  });
  return dataOf<{ scenario: { id: string } }>(res, 201).scenario.id;
}
const send = (id: string, init: { json?: unknown; form?: FormData }) =>
  call(addSeeds, `/api/scenarios/${id}/seeds`, { params: { id }, method: "POST", ...init });
const form = (...files: File[]) =>
  files.reduce((data, file) => {
    data.append("file", file);
    return data;
  }, new FormData());
const pdfFile = (bytes: Uint8Array, name: string) =>
  new File([new Uint8Array(bytes)], name, { type: "application/pdf" });

describe("POST /api/scenarios/:id/seeds (R6)", () => {
  it("adds pasted text and returns a preview, never the text itself", async () => {
    const id = await scenarioId();
    const res = await send(id, { json: { text: TEXT, title: "Launch facts" } });
    expect(dataOf<Added>(res, 201)).toMatchObject({
      seeds: [{ kind: "text", title: "Launch facts", charCount: TEXT.length, preview: TEXT }],
      rejected: [],
    });
    expect(res.text).not.toContain("contentText");
    expect(res.text).not.toContain("contentHash");
  });

  it("rejects short text (400), duplicates (409) and text over the per-scenario cap (422)", async () => {
    const id = await scenarioId();
    const short = errorOf(await send(id, { json: { text: "too short" } }), 400, "VALIDATION");
    expect((short.details as Issues).issues[0]?.path).toBe("text");
    dataOf(await send(id, { json: { text: TEXT } }), 201);
    const duplicate = errorOf(await send(id, { json: { text: TEXT } }), 409, "CONFLICT");
    expect(duplicate.details).toMatchObject({ reason: "duplicate_seed" });
    dataOf(await send(id, { json: { text: "a".repeat(200_000) } }), 201);
    const tooMuch = errorOf(
      await send(id, { json: { text: "b".repeat(150_000) } }),
      422,
      "LIMIT_EXCEEDED",
    );
    expect(tooMuch.details).toMatchObject({ limit: "MAX_SEED_CHARS", max: 300_000 });
  });

  it("caps a scenario at MAX_SEEDS from the environment", async () => {
    stubEnv({ MAX_SEEDS: "2" });
    const id = await scenarioId();
    for (let n = 0; n < 2; n += 1)
      dataOf(await send(id, { json: { text: `${TEXT} Variant ${n}.` } }), 201);
    const error = errorOf(
      await send(id, { json: { text: `${TEXT} One too many.` } }),
      422,
      "LIMIT_EXCEEDED",
    );
    expect(error.details).toMatchObject({ limit: "MAX_SEEDS", max: 2 });
  });

  it("parses uploaded files, collects per-file rejections and fails only when every file is rejected", async () => {
    const id = await scenarioId();
    const notPdf = new File(["plain words, not a pdf"], "bad.pdf", { type: "application/pdf" });
    const mixed = await send(id, {
      form: form(new File([TEXT], "facts.md", { type: "text/markdown" }), notPdf),
    });
    expect(dataOf<Added>(mixed, 201)).toMatchObject({
      seeds: [{ kind: "file", filename: "facts.md" }],
      rejected: [{ filename: "bad.pdf", error: { code: "VALIDATION" } }],
    });
    const pdf = pdfFile(
      buildPdf(["Kestrel Apex launch brief for the spring season."]),
      "sample.pdf",
    );
    dataOf(await send(id, { form: form(pdf) }), 201);
    const scan = errorOf(
      await send(id, { form: form(pdfFile(buildScannedPdf(), "scan.pdf")) }),
      400,
      "VALIDATION",
    );
    expect(scan.details).toMatchObject({ reason: "no_text" });
  });

  it("uses a title part for a single file and refuses a form without files", async () => {
    const id = await scenarioId();
    const data = form(new File([TEXT], "facts.txt", { type: "text/plain" }));
    data.append("title", "  Launch brief  ");
    expect(dataOf<Added>(await send(id, { form: data }), 201).seeds[0]?.title).toBe("Launch brief");
    const empty = new FormData();
    empty.append("title", "No file");
    const error = errorOf(await send(id, { form: empty }), 400, "VALIDATION");
    expect((error.details as Issues).issues[0]?.path).toBe("file");
  });

  it("enforces 4 MB per file and 4.4 MB per request (413), the latter before reading", async () => {
    const id = await scenarioId();
    const big = new File([new Uint8Array(4_194_305).fill(97)], "big.txt", { type: "text/plain" });
    const tooBig = errorOf(await send(id, { form: form(big) }), 413, "LIMIT_EXCEEDED");
    expect(tooBig.details).toMatchObject({ reason: "upload_too_large" });
    const half = () =>
      new File([new Uint8Array(2_300_000).fill(98)], "half.txt", { type: "text/plain" });
    // Pre-encoded bytes: cancelling undici's own FormData encoder stream mid-way raises an
    // unhandled rejection inside undici; a network body (or a plain byte stream) does not.
    const encoded = new Response(form(half(), half()));
    const streamed = new Request(`${ORIGIN}/api/scenarios/${id}/seeds`, {
      method: "POST",
      headers: { "content-type": encoded.headers.get("content-type") ?? "", origin: ORIGIN },
      body: new Uint8Array(await encoded.arrayBuffer()),
    });
    const overCap = await addSeeds(streamed, { params: Promise.resolve({ id }) });
    expect([
      overCap.status,
      ((await overCap.json()) as { error: { code: string } }).error.code,
    ]).toEqual([413, "LIMIT_EXCEEDED"]);
    const declared = await call(addSeeds, "", {
      params: { id },
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=x", "content-length": "4400001" },
    });
    expect(errorOf(declared, 413, "LIMIT_EXCEEDED").details).toMatchObject({ actual: 4_400_001 });
  });

  it("blocks private URLs, refuses seeds while extracting and marks ready knowledge stale", async () => {
    const id = await scenarioId();
    const blocked = errorOf(
      await send(id, { json: { url: "http://127.0.0.1:8080/admin" } }),
      400,
      "VALIDATION",
    );
    expect(blocked.details).toMatchObject({ reason: "blocked_address" });
    const repos = await getRepositories();
    await repos.scenarios.update(id, { status: "ingesting" });
    const busy = errorOf(await send(id, { json: { text: TEXT } }), 409, "CONFLICT");
    expect(busy.details).toMatchObject({ reason: "ingesting" });
    await repos.scenarios.update(id, { status: "ready" });
    dataOf(await send(id, { json: { text: TEXT } }), 201);
    expect((await repos.scenarios.findById(id))?.knowledgeStale).toBe(true);
  });

  it("is 404 for an unknown scenario, 400 for an unsupported content type or malformed body", async () => {
    errorOf(await send(UNKNOWN, { json: { text: TEXT } }), 404, "NOT_FOUND");
    const id = await scenarioId();
    const res = await call(addSeeds, "", {
      params: { id },
      method: "POST",
      headers: { "content-type": "text/plain" },
    });
    expect(errorOf(res, 400, "VALIDATION").details).toMatchObject({ reason: "unsupported_type" });
    const broken = new Request(`${ORIGIN}/api/scenarios/${id}/seeds`, {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=zzz", origin: ORIGIN },
      body: "not a multipart body",
    });
    const response = await addSeeds(broken, { params: Promise.resolve({ id }) });
    expect(response.status).toBe(400);
    const both = errorOf(
      await send(id, { json: { url: "https://example.com", text: TEXT } }),
      400,
      "VALIDATION",
    );
    expect(both.details).toHaveProperty("issues");
  });
});

describe("R6 checks before reading the body (review fixes)", () => {
  it("answers 404 / 409 before any body is read", async () => {
    const huge = { "content-type": "multipart/form-data; boundary=x", "content-length": "4400001" };
    errorOf(
      await call(addSeeds, "", { params: { id: UNKNOWN }, method: "POST", headers: huge }),
      404,
      "NOT_FOUND",
    );
    const id = await scenarioId();
    await (await getRepositories()).scenarios.update(id, { status: "ingesting" });
    const busy = await call(addSeeds, "", { params: { id }, method: "POST", headers: huge });
    expect(errorOf(busy, 409, "CONFLICT").details).toMatchObject({ reason: "ingesting" });
  });

  it("refuses more file parts than MAX_SEEDS allows, inserting none", async () => {
    stubEnv({ MAX_SEEDS: "2" });
    const id = await scenarioId();
    const files = [1, 2, 3].map(
      (n) => new File([`${TEXT} File ${n}.`], `f${n}.txt`, { type: "text/plain" }),
    );
    const error = errorOf(await send(id, { form: form(...files) }), 422, "LIMIT_EXCEEDED");
    expect(error.details).toMatchObject({ limit: "MAX_SEEDS", max: 2, actual: 3 });
    expect(await (await getRepositories()).seeds.listByScenario(id)).toEqual([]);
  });
});

describe("DELETE /api/seeds/:id (R7)", () => {
  it("removes a seed, reports staleness and refuses while extracting", async () => {
    const id = await scenarioId();
    const [seed] = dataOf<Added>(await send(id, { json: { text: TEXT } }), 201).seeds;
    const seedId = seed?.id ?? "";
    const remove = () => call(deleteSeed, "", { params: { id: seedId }, method: "DELETE" });
    const repos = await getRepositories();
    await repos.scenarios.update(id, { status: "ingesting" });
    errorOf(await remove(), 409, "CONFLICT");
    await repos.scenarios.update(id, { status: "ready" });
    expect(dataOf(await remove())).toEqual({ deleted: seedId, knowledgeStale: true });
    expect((await repos.scenarios.findById(id))?.knowledgeStale).toBe(true);
    errorOf(await remove(), 404, "NOT_FOUND");
  });

  it("keeps a draft scenario fresh", async () => {
    const id = await scenarioId();
    const [seed] = dataOf<Added>(await send(id, { json: { text: TEXT } }), 201).seeds;
    const res = await call(deleteSeed, "", { params: { id: seed?.id ?? "" }, method: "DELETE" });
    expect(dataOf<{ knowledgeStale: boolean }>(res).knowledgeStale).toBe(false);
  });
});
