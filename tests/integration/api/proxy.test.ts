import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { signAccessToken } from "@/lib/utils/access-token";
import { config, proxy } from "@/proxy";

import { setupApiDatabase, stubEnv } from "../helpers/api-db";

setupApiDatabase();
const CODE = "correct-horse-battery";
const request = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost${path}`, { headers: cookie ? { cookie } : {} });
const passes = (response: Response) => response.headers.get("x-middleware-next") === "1";

describe("proxy (API.md §8, ARCHITECTURE §10.5–10.6)", () => {
  it("keeps the documented matcher, anchoring the API exclusions", () => {
    expect(config.matcher).toEqual([
      "/((?!_next/static|_next/image|favicon.ico|robots.txt|api/inngest$|api/health$).*)",
    ]);
  });

  it("skips the proxy only for exactly /api/inngest and /api/health (Phase 5 L1)", () => {
    const [matcher] = config.matcher;
    const regex = new RegExp(`^${matcher}$`);
    for (const path of ["/api/health", "/api/inngest", "/_next/static/a.js", "/robots.txt"])
      expect(regex.test(path), path).toBe(false);
    for (const path of [
      "/api/healthz",
      "/api/inngest-x",
      "/api/health/anything",
      "/api/inngest/x",
      "/api/runs",
      "/scenarios/a",
    ])
      expect(regex.test(path), path).toBe(true);
  });

  it("passes pages through with a per-request nonce CSP when the gate is off", async () => {
    const response = await proxy(request("/scenarios/abc"));
    expect(passes(response)).toBe(true);
    const nonce = response.headers.get("x-middleware-request-x-nonce");
    expect(nonce).toBeTruthy();
    expect(response.headers.get("content-security-policy")).toContain(`'nonce-${nonce}'`);
    expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(
      response.headers.get("content-security-policy"),
    );
  });

  it("passes API calls through without a CSP", async () => {
    const response = await proxy(request("/api/scenarios"));
    expect(passes(response)).toBe(true);
    expect(response.headers.get("content-security-policy")).toBeNull();
  });

  it("redirects anonymous page requests to /access with the original path (307)", async () => {
    stubEnv({ ACCESS_CODE: CODE });
    const response = await proxy(request("/scenarios/abc?tab=world"));
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get("location") ?? "");
    expect([location.pathname, location.searchParams.get("next")]).toEqual([
      "/access",
      "/scenarios/abc?tab=world",
    ]);
  });

  it("answers anonymous API calls with the 401 envelope", async () => {
    stubEnv({ ACCESS_CODE: CODE });
    const response = await proxy(request("/api/scenarios"));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      ok: false,
      error: { code: "UNAUTHORIZED", message: "Access code required" },
    });
  });

  it("lets a valid cookie through and rejects a cookie signed with a rotated code", async () => {
    stubEnv({ ACCESS_CODE: CODE });
    expect(passes(await proxy(request("/", `pws_access=${await signAccessToken(CODE)}`)))).toBe(true);
    const rotated = `pws_access=${await signAccessToken("old-code-before-rotation")}`;
    expect((await proxy(request("/", rotated))).status).toBe(307);
  });

  it("keeps /access and /api/access open", async () => {
    stubEnv({ ACCESS_CODE: CODE });
    expect(passes(await proxy(request("/access")))).toBe(true);
    expect(passes(await proxy(request("/api/access")))).toBe(true);
  });

  it("does not treat look-alike paths as open", async () => {
    stubEnv({ ACCESS_CODE: CODE });
    expect((await proxy(request("/access/../scenarios"))).status).toBe(307);
    expect((await proxy(request("/api/access-other"))).status).toBe(401);
    expect((await proxy(request("/api"))).status).toBe(401);
  });
});
