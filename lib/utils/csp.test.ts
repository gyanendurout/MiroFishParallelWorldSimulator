import { describe, expect, it } from "vitest";

import { buildCsp, createNonce } from "./csp";

describe("buildCsp (ARCHITECTURE §10.6)", () => {
  it("allows only nonce'd scripts in production and adds unsafe-eval in development", () => {
    const production = buildCsp({ nonce: "abc", development: false, https: true });
    expect(production).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(production).not.toContain("unsafe-eval");
    expect(production).toContain("frame-ancestors 'none'");
    expect(production).toContain("upgrade-insecure-requests");
    const development = buildCsp({ nonce: "abc", development: true, https: false });
    expect(development).toContain("'unsafe-eval'");
    expect(development).not.toContain("upgrade-insecure-requests");
  });

  it("creates fresh base64 nonces", () => {
    expect(createNonce()).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(createNonce()).not.toBe(createNonce());
  });
});
