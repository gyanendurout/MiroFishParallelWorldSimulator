import { createHash } from "node:crypto";

import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";

import {
  ACCESS_COOKIE,
  ACCESS_TTL_SECONDS,
  accessCookie,
  clearedAccessCookie,
  codesMatch,
  isSecureRequest,
  readCookie,
  safeNext,
  signAccessToken,
  verifyAccessToken,
} from "./access-token";

const CODE = "correct-horse-battery";
const DAY_MS = 86_400_000;
const ISSUED = new Date("2026-10-01T00:00:00Z");

/** The documented key (API.md section 8): SHA-256("pws-access-v1:" + ACCESS_CODE). */
function documentedKey(code: string): Uint8Array {
  return new Uint8Array(createHash("sha256").update(`pws-access-v1:${code}`, "utf8").digest());
}

async function tokenWith(claims: { v: number }, subject: string): Promise<string> {
  const iat = Math.floor(ISSUED.getTime() / 1000);
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(subject)
    .setIssuedAt(iat)
    .setExpirationTime(iat + ACCESS_TTL_SECONDS)
    .sign(documentedKey(CODE));
}

/** The same token with the first signature character replaced. */
function tampered(token: string): string {
  const [header, payload, signature = ""] = token.split(".");
  const first = signature.startsWith("A") ? "B" : "A";
  return `${header}.${payload}.${first}${signature.slice(1)}`;
}

describe("access token (API.md section 8)", () => {
  it("round-trips with the right code and fails with another, a tampered or a missing token", async () => {
    const token = await signAccessToken(CODE, ISSUED);
    const soon = new Date(ISSUED.getTime() + DAY_MS);

    await expect(verifyAccessToken(token, CODE, soon)).resolves.toBe(true);
    await expect(verifyAccessToken(token, `${CODE}-rotated`, soon)).resolves.toBe(false);
    await expect(verifyAccessToken(tampered(token), CODE, soon)).resolves.toBe(false);
    await expect(verifyAccessToken(undefined, CODE, soon)).resolves.toBe(false);
    await expect(verifyAccessToken("", CODE, soon)).resolves.toBe(false);
  });

  it("verifies tokens signed with the documented key, version and subject only", async () => {
    const soon = new Date(ISSUED.getTime() + DAY_MS);

    await expect(
      verifyAccessToken(await tokenWith({ v: 1 }, "pws-team"), CODE, soon),
    ).resolves.toBe(true);
    await expect(
      verifyAccessToken(await tokenWith({ v: 2 }, "pws-team"), CODE, soon),
    ).resolves.toBe(false);
    await expect(verifyAccessToken(await tokenWith({ v: 1 }, "someone"), CODE, soon)).resolves.toBe(
      false,
    );
  });

  it("expires after 30 days and rejects unsigned tokens", async () => {
    const token = await signAccessToken(CODE, ISSUED);
    const unsigned = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${token.split(".")[1]}.`;

    await expect(
      verifyAccessToken(token, CODE, new Date(ISSUED.getTime() + 29 * DAY_MS)),
    ).resolves.toBe(true);
    await expect(
      verifyAccessToken(token, CODE, new Date(ISSUED.getTime() + 31 * DAY_MS)),
    ).resolves.toBe(false);
    await expect(verifyAccessToken(unsigned, CODE, ISSUED)).resolves.toBe(false);
  });

  it("compares codes in constant time over digests of any length", () => {
    expect(codesMatch(CODE, CODE)).toBe(true);
    expect(codesMatch("x", CODE)).toBe(false);
    expect(codesMatch(`${CODE} `, CODE)).toBe(false);
  });

  it("builds the cookie attributes, the sign-out cookie and reads cookies back", () => {
    expect(accessCookie("t", { secure: true })).toBe(
      `${ACCESS_COOKIE}=t; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ACCESS_TTL_SECONDS}; Secure`,
    );
    expect(accessCookie("t", { secure: false })).not.toContain("Secure");
    expect(clearedAccessCookie({ secure: false })).toBe(
      `${ACCESS_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`,
    );
    expect(clearedAccessCookie({ secure: true })).toContain("; Secure");
    expect(readCookie(`a=1; ${ACCESS_COOKIE}=abc.def; b=2`, ACCESS_COOKIE)).toBe("abc.def");
    expect(readCookie("pws_access_old=x", ACCESS_COOKIE)).toBeUndefined();
    expect(readCookie(null, ACCESS_COOKIE)).toBeUndefined();
  });

  it("keeps the cookie for 30 days", () => {
    expect(ACCESS_TTL_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it.each([
    ["/scenarios?tab=world", "/scenarios?tab=world"],
    ["/reports/abc#verdict", "/reports/abc#verdict"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/\t/evil.example", "/"],
    ["/.//evil.example", "/"],
    ["https://evil.example", "/"],
    ["javascript:alert(1)", "/"],
    ["", "/"],
    [null, "/"],
    [undefined, "/"],
  ])("safeNext(%j) → %s", (next, expected) => {
    expect(safeNext(next)).toBe(expected);
  });

  it("treats https URLs and x-forwarded-proto https as secure", () => {
    const forwarded = { headers: { "x-forwarded-proto": "https" } };

    expect(isSecureRequest(new Request("https://pws.example/api/access"))).toBe(true);
    expect(isSecureRequest(new Request("http://localhost/api/access", forwarded))).toBe(true);
    expect(isSecureRequest(new Request("http://localhost/api/access"))).toBe(false);
  });
});
