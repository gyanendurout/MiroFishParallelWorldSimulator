import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { signAccessToken } from "@/lib/utils/access-token";
import { IdParams, withRoute } from "@/lib/utils/api";
import { InvalidStateError } from "@/lib/utils/errors";

import { setupApiDatabase, stubEnv } from "../helpers/api-db";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();

const ID = "0192f1c4-0000-7000-8000-000000000001";
const CODE = "correct-horse-battery";
const SECRET = "secret stack detail";
const echo = withRoute({
  params: IdParams,
  query: z.object({ n: z.coerce.number().int().default(1) }),
  body: z.object({ name: z.string().min(1) }),
  handler: async ({ params, query, body }) => ({
    status: 201,
    data: { id: params.id, n: query.n, name: body.name },
  }),
});
const ping = withRoute({ handler: async () => ({ data: { pong: true } }) });

/** JSON lines the logger wrote to one console stream. */
function logLines(stream: "log" | "error"): () => Record<string, unknown>[] {
  const spy = vi.spyOn(console, stream).mockImplementation(() => undefined);
  return () => spy.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
}

type Issues = { issues: { path: string }[] };

describe("withRoute", () => {
  it("parses params, query and body and returns the envelope with standard headers", async () => {
    const res = await call(echo, "/api/x", {
      params: { id: ID },
      query: { n: 3 },
      json: { name: "A" },
    });

    expect(dataOf(res, 201)).toEqual({ id: ID, n: 3, name: "A" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("echoes a well-formed incoming x-request-id and replaces a malformed one (PD-30)", async () => {
    const echoed = await call(ping, "/api/p", { headers: { "x-request-id": "req-12345678" } });
    const malformed = ["short", "has spaces in it", `{"msg":"forged log line"}`, "x".repeat(129)];
    const replaced = await Promise.all(
      malformed.map((id) => call(ping, "/api/p", { headers: { "x-request-id": id } })),
    );

    expect(echoed.headers.get("x-request-id")).toBe("req-12345678");
    for (const res of replaced) {
      expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  it("returns VALIDATION issues for params, query and body", async () => {
    const firstPath = async (init: Parameters<typeof call>[2]) =>
      (errorOf(await call(echo, "/api/x", init), 400, "VALIDATION").details as Issues).issues[0]
        ?.path;

    await expect(firstPath({ params: { id: "nope" }, json: { name: "A" } })).resolves.toBe("id");
    await expect(
      firstPath({ params: { id: ID }, query: { n: "x" }, json: { name: "A" } }),
    ).resolves.toBe("n");
    await expect(firstPath({ params: { id: ID }, json: { name: "" } })).resolves.toBe("name");
  });

  it("reads an empty body as {} and answers a body that is not JSON with invalid_json", async () => {
    const res = await call(echo, "/api/x", { params: { id: ID }, method: "POST" });
    const broken = await echo(
      new Request("http://localhost/api/x", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: "{",
      }),
      { params: Promise.resolve({ id: ID }) },
    );

    expect(errorOf(res, 400, "VALIDATION").details).toMatchObject({ issues: [{ path: "name" }] });
    expect(broken.status).toBe(400);
    expect(await broken.json()).toMatchObject({
      ok: false,
      error: { code: "VALIDATION", details: { reason: "invalid_json" } },
    });
  });

  it("rejects bodies over 1 MB with 413", async () => {
    const res = await call(echo, "/api/x", {
      params: { id: ID },
      json: { name: "x".repeat(1_048_577) },
    });

    expect(errorOf(res, 413, "LIMIT_EXCEEDED").details).toMatchObject({
      reason: "body_too_large",
      limit: "MAX_JSON_BODY_BYTES",
      max: 1_048_576,
    });
  });

  it("refuses state-changing requests from another origin, and only those (API.md section 9)", async () => {
    const foreign = { origin: "https://evil.example" };
    const post = await call(echo, "/api/x", {
      params: { id: ID },
      json: { name: "A" },
      headers: foreign,
    });
    const get = await call(ping, "/api/p", { headers: foreign });
    const noOrigin = await echo(
      new Request("http://localhost/api/x", { method: "POST", body: '{"name":"A"}' }),
      { params: Promise.resolve({ id: ID }) },
    );

    expect(errorOf(post, 403, "UNAUTHORIZED").details).toEqual({ reason: "forbidden_origin" });
    expect(dataOf(get)).toEqual({ pong: true });
    expect(noOrigin.status).toBe(201);
  });

  it("maps AppErrors and hides unknown errors, logging them with the request id", async () => {
    const conflict = withRoute({
      handler: async () => {
        throw new InvalidStateError("Busy", "ingesting");
      },
    });
    const boom = withRoute({
      handler: async () => {
        throw new Error(SECRET);
      },
    });
    const stderr = logLines("error");

    expect(errorOf(await call(conflict, "/api/c"), 409, "CONFLICT").details).toEqual({
      reason: "ingesting",
    });
    expect(stderr()).toEqual([]);
    const res = await call(boom, "/api/b");

    expect(errorOf(res, 500, "INTERNAL").message).not.toContain("secret");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(stderr()).toEqual([
      expect.objectContaining({
        level: "error",
        msg: "api.error",
        code: "INTERNAL",
        requestId: res.headers.get("x-request-id"),
        err: expect.objectContaining({ message: SECRET }),
      }),
    ]);
  });

  it("re-checks the access cookie when ACCESS_CODE is set, except on open routes (ARCHITECTURE.md section 10.5)", async () => {
    stubEnv({ ACCESS_CODE: CODE });
    const open = withRoute({ gate: "open", handler: async () => ({ data: { pong: true } }) });
    const cookie = `pws_access=${await signAccessToken(CODE)}`;
    const stale = `pws_access=${await signAccessToken("old-code-before-rotation")}`;

    expect(errorOf(await call(ping, "/api/p"), 401, "UNAUTHORIZED")).toEqual({
      code: "UNAUTHORIZED",
      message: "Access code required",
    });
    errorOf(await call(ping, "/api/p", { headers: { cookie: stale } }), 401, "UNAUTHORIZED");
    expect(dataOf(await call(ping, "/api/p", { headers: { cookie } }))).toEqual({ pong: true });
    expect(dataOf(await call(open, "/api/p"))).toEqual({ pong: true });
  });

  it("checks the gate before the origin and the body", async () => {
    stubEnv({ ACCESS_CODE: CODE });

    const res = await call(echo, "/api/x", {
      params: { id: "nope" },
      json: { name: "" },
      headers: { origin: "https://evil.example" },
    });

    expect(res.status).toBe(401);
  });

  it("passes Response replies through and still adds the standard headers", async () => {
    const raw = withRoute({
      handler: async () =>
        new Response("# Title", { headers: { "content-type": "text/markdown" } }),
    });
    const res = await call(raw, "/api/r");

    expect(res.text).toBe("# Title");
    expect(res.headers.get("content-type")).toBe("text/markdown");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-request-id")).not.toBeNull();
  });

  it("sends a reply's etag and extra headers, and leaves the body to handlers without a body schema", async () => {
    const raw = withRoute({
      handler: async ({ request }) => ({
        data: { text: await request.text() },
        etag: 'W/"1-2-3"',
        headers: { "set-cookie": "a=1; Path=/" },
      }),
    });
    const res = await raw(
      new Request("http://localhost/api/u", {
        method: "POST",
        headers: { origin: "http://localhost" },
        body: "raw bytes",
      }),
      { params: Promise.resolve({}) },
    );

    expect(await res.json()).toEqual({ ok: true, data: { text: "raw bytes" } });
    expect(res.headers.get("etag")).toBe('W/"1-2-3"');
    expect(res.headers.get("set-cookie")).toBe("a=1; Path=/");
  });

  it("writes one info line per request without the query string", async () => {
    stubEnv({ LOG_LEVEL: "info" });
    const stdout = logLines("log");

    const res = await call(ping, "/api/p", { query: { secret: "s3cr3t" } });

    expect(stdout()).toEqual([
      expect.objectContaining({
        level: "info",
        msg: "api.request",
        requestId: res.headers.get("x-request-id"),
        method: "GET",
        route: "/api/p",
        status: 200,
        durationMs: expect.any(Number),
      }),
    ]);
    expect(JSON.stringify(stdout())).not.toContain("s3cr3t");
  });
});
