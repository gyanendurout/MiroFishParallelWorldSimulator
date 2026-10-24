import { afterEach, describe, expect, it, vi } from "vitest";

import nextConfig from "@/next.config";

afterEach(() => vi.unstubAllEnvs());

async function headerMap(): Promise<Record<string, string>> {
  const rules = (await nextConfig.headers?.()) ?? [];
  expect(rules.map((rule) => rule.source)).toEqual(["/:path*"]);
  return Object.fromEntries(
    (rules[0]?.headers ?? []).map((header) => [header.key.toLowerCase(), header.value]),
  );
}

describe("static security headers (API.md §9)", () => {
  it("sends the documented headers on every path and leaves the CSP to proxy.ts", async () => {
    const headers = await headerMap();
    expect(headers).toMatchObject({
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "permissions-policy": "camera=(), microphone=(), geolocation=(), browsing-topics=()",
      "x-frame-options": "DENY",
    });
    expect(headers["content-security-policy"]).toBeUndefined();
    expect(headers["strict-transport-security"]).toBeUndefined();
  });

  it("adds HSTS in production builds only", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await headerMap())["strict-transport-security"]).toBe(
      "max-age=63072000; includeSubDomains; preload",
    );
  });
});
