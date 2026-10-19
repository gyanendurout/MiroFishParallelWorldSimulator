import { createHash, timingSafeEqual } from "node:crypto";

import { jwtVerify, SignJWT } from "jose";

import { createLogger } from "./logger";

/**
 * The optional ACCESS_CODE gate's cookie (API.md section 8, ARCHITECTURE.md section 10.5): a compact
 * JWS (HS256) with claims `{ sub: "pws-team", v: 1, iat, exp }`, used by proxy.ts, withRoute() and
 * /api/access. Values here never reach logs.
 */
export const ACCESS_COOKIE = "pws_access";
export const ACCESS_TTL_SECONDS = 2_592_000; // 30 days
const SUBJECT = "pws-team";
const TOKEN_VERSION = 1;
/** Resolves `next` paths; an origin that differs from it means the path left the site. */
const NEXT_BASE = "http://pws.invalid";

const log = createLogger("access");

function sha256(text: string): Buffer {
  return createHash("sha256").update(text, "utf8").digest();
}

/** HMAC key = SHA-256("pws-access-v1:" + ACCESS_CODE): rotating the code invalidates every cookie (FR-ACC-04). */
function accessKey(code: string): Uint8Array {
  return new Uint8Array(sha256(`pws-access-v1:${code}`));
}

export async function signAccessToken(code: string, now: Date = new Date()): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({ v: TOKEN_VERSION })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(SUBJECT)
    .setIssuedAt(iat)
    .setExpirationTime(iat + ACCESS_TTL_SECONDS)
    .sign(accessKey(code));
}

/** False for a missing, forged, expired or foreign-version token (API.md section 8: unauthenticated). */
export async function verifyAccessToken(
  token: string | undefined,
  code: string,
  now: Date = new Date(),
): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, accessKey(code), {
      algorithms: ["HS256"],
      subject: SUBJECT,
      currentDate: now,
    });
    return payload["v"] === TOKEN_VERSION;
  } catch (error) {
    // A rejected token is an expected outcome (the caller answers 401 or redirects), not a fault.
    log.debug("access.token_rejected", { reason: error instanceof Error ? error.name : "unknown" });
    return false;
  }
}

/** Constant-time comparison over SHA-256 digests, so neither content nor length leaks. */
export function codesMatch(candidate: string, code: string): boolean {
  return timingSafeEqual(sha256(candidate), sha256(code));
}

function cookieAttributes(maxAge: number, secure: boolean): readonly string[] {
  return ["HttpOnly", "SameSite=Lax", "Path=/", `Max-Age=${maxAge}`, ...(secure ? ["Secure"] : [])];
}

export function accessCookie(token: string, options: { readonly secure: boolean }): string {
  return [
    `${ACCESS_COOKIE}=${token}`,
    ...cookieAttributes(ACCESS_TTL_SECONDS, options.secure),
  ].join("; ");
}

export function clearedAccessCookie(options: { readonly secure: boolean }): string {
  return [`${ACCESS_COOKIE}=`, ...cookieAttributes(0, options.secure)].join("; ");
}

export function readCookie(header: string | null, name: string): string | undefined {
  const pair = header
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return pair?.slice(name.length + 1);
}

/**
 * Open-redirect guard (PD-15): a same-site path, as the browser will resolve it. Resolving against
 * a placeholder origin catches every form that leaves the site ("//host", "/\host", "/\t/host",
 * "https://…"), and a normalised path that starts with "//" ("/.//host") is refused too.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next?.startsWith("/") || !URL.canParse(next, NEXT_BASE)) return "/";
  const url = new URL(next, NEXT_BASE);
  const path = `${url.pathname}${url.search}${url.hash}`;
  return url.origin === NEXT_BASE && !path.startsWith("//") ? path : "/";
}

export function isSecureRequest(request: Request): boolean {
  const isHttps = new URL(request.url).protocol === "https:";
  return isHttps || request.headers.get("x-forwarded-proto") === "https";
}
