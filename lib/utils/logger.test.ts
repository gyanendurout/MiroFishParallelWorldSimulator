import { afterEach, describe, expect, it, vi, type MockInstance } from "vitest";

import { APP_VERSION } from "@/lib/config/version";

import { createLogger, logger, redact } from "./logger";

type ConsoleSpy = MockInstance<(...data: unknown[]) => void>;

/** Silences console.log and console.error and returns their spies. */
function captureConsole(): { readonly stdout: ConsoleSpy; readonly stderr: ConsoleSpy } {
  return {
    stdout: vi.spyOn(console, "log").mockImplementation(() => undefined),
    stderr: vi.spyOn(console, "error").mockImplementation(() => undefined),
  };
}

/** Every JSON line written through a spy. */
function linesOf(spy: ConsoleSpy): Record<string, unknown>[] {
  return spy.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
}

function revokedProxy(): object {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  return proxy;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("createLogger", () => {
  it("writes one JSON line: ts, level, scope, msg, env and version first, then the fields", () => {
    const { stdout } = captureConsole();

    createLogger("jobs").info("step.completed", { runId: "r1", durationMs: 12 });

    expect(stdout).toHaveBeenCalledTimes(1);
    const [line] = linesOf(stdout);
    expect(line).toEqual({
      ts: expect.any(String),
      level: "info",
      scope: "jobs",
      msg: "step.completed",
      env: "test",
      version: APP_VERSION,
      runId: "r1",
      durationMs: 12,
    });
    expect(Object.keys(line ?? {}).slice(0, 6)).toEqual([
      "ts",
      "level",
      "scope",
      "msg",
      "env",
      "version",
    ]);
    expect(new Date(String(line?.ts)).toISOString()).toBe(line?.ts);
  });

  it("reports NODE_ENV as env", () => {
    vi.stubEnv("NODE_ENV", "production");
    const { stdout } = captureConsole();

    logger.info("boot");

    expect(linesOf(stdout)[0]?.env).toBe("production");
  });

  it("sends debug and info to console.log, warn and error to console.error", () => {
    vi.stubEnv("LOG_LEVEL", "debug");
    const { stdout, stderr } = captureConsole();
    const log = createLogger("test");

    log.debug("d");
    log.info("i");
    log.warn("w");
    log.error("e");

    expect(linesOf(stdout).map((line) => line.level)).toEqual(["debug", "info"]);
    expect(linesOf(stderr).map((line) => line.level)).toEqual(["warn", "error"]);
  });

  it.each([
    ["debug", ["debug", "info", "warn", "error"]],
    ["info", ["info", "warn", "error"]],
    ["warn", ["warn", "error"]],
    ["error", ["error"]],
  ])("writes only levels at or above LOG_LEVEL=%s", (level, written) => {
    vi.stubEnv("LOG_LEVEL", level);
    const { stdout, stderr } = captureConsole();
    const log = createLogger("test");

    log.debug("d");
    log.info("i");
    log.warn("w");
    log.error("e");

    const levels = [...linesOf(stdout), ...linesOf(stderr)].map((line) => line.level);
    expect(levels.toSorted()).toEqual(written.toSorted());
  });

  it("falls back to info when LOG_LEVEL is invalid", () => {
    vi.stubEnv("LOG_LEVEL", "verbose");
    const { stdout } = captureConsole();

    logger.debug("hidden");
    logger.info("shown");

    expect(linesOf(stdout).map((line) => line.msg)).toEqual(["shown"]);
  });

  it("keeps fields that reuse a head name under field_<name>, leaving the head intact", () => {
    const { stdout } = captureConsole();

    createLogger("api").info("real", {
      ts: "x",
      level: "error",
      scope: "other",
      msg: "fake",
      env: "e",
      version: "v",
      n: 1,
    });

    const [line] = linesOf(stdout);
    expect(line).toMatchObject({
      level: "info",
      scope: "api",
      msg: "real",
      env: "test",
      version: APP_VERSION,
      field_ts: "x",
      field_level: "error",
      field_scope: "other",
      field_msg: "fake",
      field_env: "e",
      field_version: "v",
      n: 1,
    });
    expect(line?.ts).not.toBe("x");
  });

  it("serialises errors with name, message, stack and cause chain", () => {
    const { stderr } = captureConsole();
    const cause = Object.assign(new Error("socket closed"), { code: "ECONNRESET" });

    logger.error("db.down", { err: new Error("query failed", { cause }) });

    expect(linesOf(stderr)[0]?.err).toEqual({
      name: "Error",
      message: "query failed",
      stack: expect.stringContaining("query failed"),
      cause: {
        name: "Error",
        message: "socket closed",
        code: "ECONNRESET",
        stack: expect.any(String),
      },
    });
  });

  it.each([
    [
      "a throwing getter",
      () => ({
        get boom(): never {
          throw new Error("getter exploded");
        },
      }),
    ],
    ["a revoked proxy", () => ({ value: revokedProxy() })],
  ])("never throws for %s and still writes the event", (_label, makeFields) => {
    const { stdout } = captureConsole();
    const fields = makeFields();

    expect(() => logger.info("hostile", fields)).not.toThrow();
    expect(linesOf(stdout)[0]).toMatchObject({
      level: "info",
      msg: "hostile",
      logError: expect.any(String),
    });
  });

  it("cuts cyclic objects, class instances and cause chains instead of recursing forever", () => {
    const { stderr } = captureConsole();
    const loop: Record<string, unknown> = { name: "loop" };
    loop.self = loop;
    class Cyclic {
      readonly label = "c";
      readonly self: Cyclic = this;
    }
    const error = new Error("again");
    error.cause = error;

    logger.error("cycles", { loop, node: new Cyclic(), err: error });

    const [line] = linesOf(stderr);
    expect(JSON.stringify(line)).toContain("[truncated]");
    expect(line).toMatchObject({
      loop: { name: "loop" },
      node: { label: "c" },
      err: { message: "again" },
    });
  });

  it("exports a ready logger scoped to the app", () => {
    const { stdout } = captureConsole();

    logger.info("boot");

    expect(linesOf(stdout)[0]).toMatchObject({ scope: "app", msg: "boot" });
  });
});

describe("redact", () => {
  it("replaces values of keys matching key, secret, token, password, authorization or cookie", () => {
    const fields = {
      apiKey: "k",
      clientSecret: "s",
      sessionToken: "t",
      runId: "r1",
      headers: { Authorization: "Bearer t", COOKIE: "c", accept: "application/json" },
      attempts: [{ password: "p", attempt: 1 }],
    };

    expect(redact(fields)).toEqual({
      apiKey: "[redacted]",
      clientSecret: "[redacted]",
      sessionToken: "[redacted]",
      runId: "r1",
      headers: { Authorization: "[redacted]", COOKIE: "[redacted]", accept: "application/json" },
      attempts: [{ password: "[redacted]", attempt: 1 }],
    });
  });

  it("replaces prompt and completion text by exact name, ignoring case", () => {
    const fields = { prompt: "You are…", Completion: "Sure…", promptVersion: "agent-turn@1" };

    expect(redact(fields)).toEqual({
      prompt: "[redacted]",
      Completion: "[redacted]",
      promptVersion: "agent-turn@1",
    });
  });

  it("replaces the prompt and completion text of call records (promptText, completionText)", () => {
    const fields = {
      promptText: "You are…",
      CompletionText: "Sure…",
      promptVersion: "agent-turn@1",
    };

    expect(redact(fields)).toEqual({
      promptText: "[redacted]",
      CompletionText: "[redacted]",
      promptVersion: "agent-turn@1",
    });
  });

  it("keeps numeric token counts such as inputTokens", () => {
    const fields = {
      inputTokens: 120,
      output_tokens: 30,
      maxTokens: "lots",
      nextPageToken: "n",
      apiKeyTokens: 5,
    };

    expect(redact(fields)).toEqual({
      inputTokens: 120,
      output_tokens: 30,
      maxTokens: "[redacted]",
      nextPageToken: "[redacted]",
      apiKeyTokens: "[redacted]",
    });
  });

  it("keeps booleans, null and undefined under sensitive names (health reports keys as booleans)", () => {
    const fields = {
      keyConfigured: true,
      signingKeyConfigured: false,
      apiKey: null,
      sessionToken: undefined,
    };

    const redacted = redact(fields);

    expect(redacted).toStrictEqual({
      keyConfigured: true,
      signingKeyConfigured: false,
      apiKey: null,
      sessionToken: undefined,
    });
  });

  it("walks class instances and nested class instances by their own enumerable fields", () => {
    class RequestHeaders {
      constructor(
        readonly authorization: string,
        readonly accept: string,
      ) {}
    }
    class Outbound {
      constructor(
        readonly headers: RequestHeaders,
        readonly attempt: number,
        readonly apiKey: string,
      ) {}
    }

    const redacted = redact({
      request: new Outbound(new RequestHeaders("Bearer t", "json"), 2, "k"),
    });

    expect(redacted).toEqual({
      request: {
        headers: { authorization: "[redacted]", accept: "json" },
        attempt: 2,
        apiKey: "[redacted]",
      },
    });
  });

  it("uses toJSON like JSON.stringify does, then redacts the result", () => {
    const money = { toJSON: () => ({ amount: "1.25", currency: "USD", signingKey: "k" }) };

    expect(redact({ money })).toEqual({
      money: { amount: "1.25", currency: "USD", signingKey: "[redacted]" },
    });
  });

  it("logs a URL as origin and path only, never its credentials, query or hash", () => {
    const url = new URL("https://user:pw@api.example.com/v1/runs?token=abc#frag");

    expect(redact({ url })).toEqual({ url: "https://api.example.com/v1/runs" });
  });

  it("logs dates as ISO strings and invalid dates as null", () => {
    const fields = { at: new Date("2026-10-18T12:00:00.000Z"), never: new Date(Number.NaN) };

    expect(redact(fields)).toEqual({ at: "2026-10-18T12:00:00.000Z", never: null });
  });

  it("summarises binary data as its type and byte length", () => {
    const fields = {
      body: Buffer.from("secret bytes"),
      view: new Uint16Array(4),
      raw: new ArrayBuffer(8),
    };

    expect(redact(fields)).toEqual({
      body: { type: "Buffer", byteLength: 12 },
      view: { type: "Uint16Array", byteLength: 8 },
      raw: { type: "ArrayBuffer", byteLength: 8 },
    });
  });

  it("reduces errors to name, message, code, stack and cause", () => {
    const err = Object.assign(new Error("denied"), { apiKey: "k", status: 401 });

    const redacted = redact({ err }).err as Record<string, unknown>;

    expect(Object.keys(redacted).toSorted()).toEqual(["message", "name", "stack"]);
  });

  it("returns new objects and leaves the input untouched", () => {
    const fields = { nested: { token: "t", keep: 1 } };

    const redacted = redact(fields);

    expect(redacted).toEqual({ nested: { token: "[redacted]", keep: 1 } });
    expect(redacted).not.toBe(fields);
    expect(fields).toEqual({ nested: { token: "t", keep: 1 } });
  });
});
