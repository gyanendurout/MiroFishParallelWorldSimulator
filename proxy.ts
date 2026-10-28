// Next 16 Proxy (Node.js runtime): nonce CSP for documents and the optional ACCESS_CODE gate (API.md §8).
import { NextResponse, type NextRequest } from "next/server";

import { getEnv } from "@/lib/config/env";
import { isDevelopment } from "@/lib/config/runtime";
import { ACCESS_COOKIE, isSecureRequest, verifyAccessToken } from "@/lib/utils/access-token";
import { buildCsp, createNonce } from "@/lib/utils/csp";

const OPEN_PATHS = new Set(["/access", "/api/access"]);
const UNAUTHORIZED_BODY = {
  ok: false,
  error: { code: "UNAUTHORIZED", message: "Access code required" },
} as const;

function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

async function hasAccess(request: NextRequest): Promise<boolean> {
  const code = getEnv().ACCESS_CODE;
  if (!code || OPEN_PATHS.has(request.nextUrl.pathname)) return true;
  return verifyAccessToken(request.cookies.get(ACCESS_COOKIE)?.value, code);
}

function deny(request: NextRequest, isApi: boolean): NextResponse {
  if (isApi) {
    return NextResponse.json(UNAUTHORIZED_BODY, {
      status: 401,
      headers: { "cache-control": "no-store" },
    });
  }
  const target = new URL("/access", request.url);
  target.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(target, 307);
}

/** The root layout reads `x-nonce`; Next applies the nonce to its own scripts from the request CSP header. */
function withCsp(request: NextRequest): NextResponse {
  const nonce = createNonce();
  const csp = buildCsp({
    nonce,
    development: isDevelopment(),
    https: isSecureRequest(request),
  });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", csp);
  return response;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const isApi = isApiPath(request.nextUrl.pathname);
  if (!(await hasAccess(request))) return deny(request, isApi);
  return isApi ? NextResponse.next() : withCsp(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt|api/inngest$|api/health$).*)"],
};
