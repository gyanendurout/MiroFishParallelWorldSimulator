import { describe, expect, it } from "vitest";

import { DELETE, POST } from "@/app/api/access/route";
import { verifyAccessToken } from "@/lib/utils/access-token";

import { setupApiDatabase, stubEnv } from "../helpers/api-db";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();

const CODE = "correct-horse-battery";
const tokenOf = (cookie: string) => cookie.split(";")[0]?.slice("pws_access=".length);

describe("/api/access (R32)", () => {
  it("is NOT_FOUND while the gate is off, whatever the body", async () => {
    errorOf(await call(POST, "/api/access", { json: { code: CODE } }), 404, "NOT_FOUND");
    errorOf(await call(POST, "/api/access", { json: {} }), 404, "NOT_FOUND");
    errorOf(await call(DELETE, "/api/access", { method: "DELETE" }), 404, "NOT_FOUND");
  });

  it("answers a wrong code with a generic 401 and no cookie", async () => {
    stubEnv({ ACCESS_CODE: CODE });

    const res = await call(POST, "/api/access", { json: { code: "guess-guess-guess" } });

    expect(errorOf(res, 401, "UNAUTHORIZED")).toEqual({
      code: "UNAUTHORIZED",
      message: "That code didn't work.",
    });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("validates the body: a code of 1-200 characters and no other fields", async () => {
    stubEnv({ ACCESS_CODE: CODE });

    errorOf(await call(POST, "/api/access", { json: { code: "" } }), 400, "VALIDATION");
    errorOf(
      await call(POST, "/api/access", { json: { code: "x".repeat(201) } }),
      400,
      "VALIDATION",
    );
    errorOf(
      await call(POST, "/api/access", { json: { code: CODE, admin: true } }),
      400,
      "VALIDATION",
    );
  });

  it("sets a verifiable HttpOnly cookie and returns a safe next path", async () => {
    stubEnv({ ACCESS_CODE: CODE });

    const res = await call(POST, "/api/access", {
      json: { code: CODE, next: "/scenarios?tab=world" },
    });

    expect(dataOf(res)).toEqual({ next: "/scenarios?tab=world" });
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^pws_access=[^;]+; HttpOnly; SameSite=Lax; Path=\/; Max-Age=2592000$/);
    await expect(verifyAccessToken(tokenOf(cookie), CODE)).resolves.toBe(true);
    expect(dataOf(await call(POST, "/api/access", { json: { code: CODE } }))).toEqual({
      next: "/",
    });
    expect(
      dataOf(await call(POST, "/api/access", { json: { code: CODE, next: "//evil.example" } })),
    ).toEqual({ next: "/" });
  });

  it("marks the cookie Secure over HTTPS", async () => {
    stubEnv({ ACCESS_CODE: CODE });

    const res = await call(POST, "/api/access", {
      json: { code: CODE },
      headers: { "x-forwarded-proto": "https" },
    });

    expect(res.headers.get("set-cookie")).toMatch(/; Secure$/);
  });

  it("refuses a sign-in posted from another site", async () => {
    stubEnv({ ACCESS_CODE: CODE });

    const res = await call(POST, "/api/access", {
      json: { code: CODE },
      headers: { origin: "https://evil.example" },
    });

    expect(errorOf(res, 403, "UNAUTHORIZED").details).toEqual({ reason: "forbidden_origin" });
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("signs out by expiring the cookie", async () => {
    stubEnv({ ACCESS_CODE: CODE });

    const res = await call(DELETE, "/api/access", { method: "DELETE" });

    expect(dataOf(res)).toEqual({ signedOut: true });
    expect(res.headers.get("set-cookie")).toBe(
      "pws_access=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
    );
  });
});
