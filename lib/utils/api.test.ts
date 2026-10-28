import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { clearEnvCache } from "@/lib/config/env";

import { signAccessToken } from "./access-token";
import { ok, parseJsonBytes, parseWith, readBodyCapped, runAction, toApiError } from "./api";
import { ConflictError, NotFoundError, ValidationError } from "./errors";

/** Silences stderr and returns the JSON lines the logger wrote there (warn and error). */
function captureStderr(): () => Record<string, unknown>[] {
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () =>
    stderr.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
}

const cookieJar = vi.hoisted(() => ({ value: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "pws_access" && cookieJar.value ? { value: cookieJar.value } : undefined,
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  clearEnvCache();
  cookieJar.value = undefined;
});

describe("ok", () => {
  it("wraps data in the success envelope", () => {
    expect(ok({ id: 1 })).toEqual({ ok: true, data: { id: 1 } });
  });
});

describe("toApiError", () => {
  it("serialises an AppError, omitting absent details", () => {
    expect(toApiError(new NotFoundError("Scenario"))).toEqual({
      status: 404,
      body: { ok: false, error: { code: "NOT_FOUND", message: "Scenario not found." } },
    });
  });

  it("keeps the details of an AppError", () => {
    expect(toApiError(new ConflictError("Busy", "jobs_active", "ingesting")).body.error).toEqual({
      code: "CONFLICT",
      message: "Busy",
      details: { reason: "jobs_active", status: "ingesting" },
    });
  });

  it("maps a ZodError to VALIDATION issues with dotted paths", () => {
    const result = z.object({ a: z.object({ b: z.int() }) }).safeParse({ a: { b: "x" } });
    if (result.success) throw new Error("expected a failure");

    expect(toApiError(result.error)).toMatchObject({
      status: 400,
      body: {
        error: {
          code: "VALIDATION",
          details: { issues: [{ path: "a.b", code: "invalid_type" }] },
        },
      },
    });
  });

  it("hides unknown errors behind INTERNAL", () => {
    const { status, body } = toApiError(new Error('relation "scenarios" does not exist'));

    expect(status).toBe(500);
    expect(body.error.code).toBe("INTERNAL");
    expect(body.error.message).not.toContain("relation");
    expect(body.error).not.toHaveProperty("details");
  });
});

describe("parseWith", () => {
  it("returns the parsed output or throws ValidationError with the issues", () => {
    const schema = z.object({ n: z.coerce.number().default(1) });

    expect(parseWith(schema, {})).toEqual({ n: 1 });
    expect(() => parseWith(schema, { n: "x" })).toThrow(ValidationError);
    expect(() => parseWith(schema, { n: "x" })).toThrow(
      expect.objectContaining({ details: { issues: [expect.objectContaining({ path: "n" })] } }),
    );
  });
});

describe("runAction", () => {
  it("wraps results and errors in the envelope and logs only 5xx", async () => {
    const stderr = captureStderr();

    await expect(runAction(async () => 7)).resolves.toEqual({ ok: true, data: 7 });
    await expect(
      runAction(async () => {
        throw new NotFoundError("Seed");
      }),
    ).resolves.toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    await expect(
      runAction(async () => {
        throw new Error("boom");
      }),
    ).resolves.toMatchObject({ ok: false, error: { code: "INTERNAL" } });

    expect(stderr()).toEqual([
      expect.objectContaining({ level: "error", msg: "action.error", code: "INTERNAL" }),
    ]);
  });
});

describe("runAction access re-check (ARCHITECTURE section 10.5)", () => {
  const CODE = "a-long-enough-access-code";

  it("runs without a cookie while no ACCESS_CODE is set", async () => {
    await expect(runAction(async () => 1)).resolves.toEqual({ ok: true, data: 1 });
  });

  it("answers UNAUTHORIZED without a valid cookie and runs with one", async () => {
    vi.stubEnv("ACCESS_CODE", CODE);
    clearEnvCache();
    const work = vi.fn(async () => 2);
    await expect(runAction(work)).resolves.toMatchObject({
      ok: false,
      error: { code: "UNAUTHORIZED" },
    });
    cookieJar.value = "forged";
    await expect(runAction(work)).resolves.toMatchObject({ ok: false });
    expect(work).not.toHaveBeenCalled();
    cookieJar.value = await signAccessToken(CODE);
    await expect(runAction(work)).resolves.toEqual({ ok: true, data: 2 });
  });
});

describe("readBodyCapped and parseJsonBytes", () => {
  const post = (body: string, headers: Record<string, string> = {}) =>
    new Request("http://localhost/x", { method: "POST", body, headers });
  const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

  it("reads up to the cap and rejects larger bodies, declared or streamed", async () => {
    expect(text(await readBodyCapped(post("abc"), 3, "body_too_large"))).toBe("abc");
    await expect(readBodyCapped(post("abcd"), 3, "body_too_large")).rejects.toMatchObject({
      status: 413,
      details: { reason: "body_too_large", limit: "MAX_JSON_BODY_BYTES", max: 3, actual: 4 },
    });
    await expect(
      readBodyCapped(post("a", { "content-length": "99" }), 3, "upload_too_large"),
    ).rejects.toMatchObject({
      details: { reason: "upload_too_large", limit: "MAX_UPLOAD_REQUEST_BYTES", actual: 99 },
    });
  });

  it("joins a body streamed in several chunks", async () => {
    const chunks = ["ab", "cd", "e"].map((part) => new TextEncoder().encode(part));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    });
    // Node requires `duplex` for stream bodies; the DOM RequestInit type does not declare it yet.
    const init: RequestInit & { readonly duplex: "half" } = {
      method: "POST",
      body: stream,
      duplex: "half",
    };

    expect(
      text(await readBodyCapped(new Request("http://localhost/x", init), 5, "body_too_large")),
    ).toBe("abcde");
  });

  it("reads a request without a body as empty", async () => {
    const empty = await readBodyCapped(new Request("http://localhost/x"), 3, "body_too_large");

    expect(empty.byteLength).toBe(0);
  });

  it("treats an empty body as {} and invalid JSON as VALIDATION invalid_json", () => {
    expect(parseJsonBytes(new Uint8Array())).toEqual({});
    expect(parseJsonBytes(new TextEncoder().encode('{"a":1}'))).toEqual({ a: 1 });
    expect(() => parseJsonBytes(new TextEncoder().encode("{"))).toThrow(
      expect.objectContaining({ code: "VALIDATION", details: { reason: "invalid_json" } }),
    );
  });
});
