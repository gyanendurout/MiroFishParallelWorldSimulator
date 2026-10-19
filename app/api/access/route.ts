import { z } from "zod";

import { getEnv } from "@/lib/config/env";
import {
  accessCookie,
  clearedAccessCookie,
  codesMatch,
  isSecureRequest,
  safeNext,
  signAccessToken,
} from "@/lib/utils/access-token";
import { readJsonBody, withRoute } from "@/lib/utils/api";
import { NotFoundError, UnauthorizedError } from "@/lib/utils/errors";

const MAX_CODE_CHARS = 200;
const MAX_NEXT_CHARS = 2_000;
const AccessBody = z.strictObject({
  code: z.string().min(1).max(MAX_CODE_CHARS),
  next: z.string().max(MAX_NEXT_CHARS).optional(),
});

/** With ACCESS_CODE unset both methods are NOT_FOUND (API.md section 4.4), before the body is read. */
function requireGate(): string {
  const code = getEnv().ACCESS_CODE;
  if (!code) throw new NotFoundError("Page");
  return code;
}

/**
 * R32 POST /api/access: a constant-time match sets the cookie and returns a same-site `next`; a
 * mismatch is a generic 401 with no cookie and no hint (FR-ACC-03). Outside the gate (gate "open").
 */
export const POST = withRoute({
  gate: "open",
  handler: async ({ request }) => {
    const code = requireGate();
    const body = await readJsonBody(request, AccessBody);
    if (!codesMatch(body.code, code)) throw new UnauthorizedError("That code didn't work.");
    const cookie = accessCookie(await signAccessToken(code), { secure: isSecureRequest(request) });
    return { data: { next: safeNext(body.next) }, headers: { "set-cookie": cookie } };
  },
});

/** R32 DELETE /api/access: sign out by expiring the cookie. */
export const DELETE = withRoute({
  gate: "open",
  handler: async ({ request }) => {
    requireGate();
    const cookie = clearedAccessCookie({ secure: isSecureRequest(request) });
    return { data: { signedOut: true }, headers: { "set-cookie": cookie } };
  },
});
