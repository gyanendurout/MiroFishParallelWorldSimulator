import { afterEach, describe, expect, it, vi, type MockInstance } from "vitest";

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

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("createLogger", () => {
  it("writes one JSON line with ts, level, scope and msg first, then the fields", () => {
    const { stdout } = captureConsole();

    createLogger("jobs").info("step.completed", { runId: "r1", durationMs: 12 });

    expect(stdout).toHaveBeenCalledTimes(1);
    const [line] = linesOf(stdout);
    expect(line).toEqual({
      ts: expect.any(String),
      level: "info",
      scope: "jobs",
      msg: "step.completed",
      runId: "r1",
      durationMs: 12,
    });
    expect(Object.keys(line ?? {}).slice(0, 4)).toEqual(["ts", "level", "scope", "msg"]);
    expect(new Date(String(line?.ts)).toISOString()).toBe(line?.ts);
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

  it("keeps ts, level, scope and msg when fields reuse those names", () => {
    const { stdout } = captureConsole();

    createLogger("api").info("real", {
      ts: "x",
      level: "error",
      scope: "other",
      msg: "fake",
      n: 1,
    });

    expect(linesOf(stdout)[0]).toMatchObject({ level: "info", scope: "api", msg: "real", n: 1 });
    expect(linesOf(stdout)[0]?.ts).not.toBe("x");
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

  it("still writes the event when a field cannot be serialised", () => {
    const { stdout } = captureConsole();
    class Cyclic {
      readonly self: Cyclic = this;
    }

    logger.info("cyclic", { value: new Cyclic() });

    expect(linesOf(stdout)[0]).toMatchObject({ level: "info", scope: "app", msg: "cyclic" });
    expect(linesOf(stdout)[0]).not.toHaveProperty("value");
  });

  it("cuts cyclic objects and cause chains instead of recursing forever", () => {
    const { stderr } = captureConsole();
    const loop: Record<string, unknown> = { name: "loop" };
    loop.self = loop;
    const error = new Error("again");
    error.cause = error;

    logger.error("cycles", { loop, err: error });

    expect(JSON.stringify(linesOf(stderr)[0])).toContain("[truncated]");
    expect(linesOf(stderr)[0]).toMatchObject({ loop: { name: "loop" }, err: { message: "again" } });
  });

  it("exports a ready logger scoped to the app", () => {
    const { stdout } = captureConsole();

    logger.info("boot");

    expect(linesOf(stdout)[0]).toMatchObject({ scope: "app", msg: "boot" });
  });
});

describe("redact", () => {
  it("drops keys matching key, secret, token, password, authorization or cookie at any depth", () => {
    const fields = {
      apiKey: "k",
      clientSecret: "s",
      sessionToken: "t",
      runId: "r1",
      headers: { Authorization: "Bearer t", COOKIE: "c", accept: "application/json" },
      attempts: [{ password: "p", attempt: 1 }],
    };

    expect(redact(fields)).toEqual({
      runId: "r1",
      headers: { accept: "application/json" },
      attempts: [{ attempt: 1 }],
    });
  });

  it("drops prompt and completion text by exact name, ignoring case", () => {
    const fields = { prompt: "You are…", Completion: "Sure…", promptVersion: "agent-turn@1" };

    expect(redact(fields)).toEqual({ promptVersion: "agent-turn@1" });
  });

  it("reduces errors to name, message, code, stack and cause", () => {
    const err = Object.assign(new Error("denied"), { apiKey: "k", status: 401 });

    const redacted = redact({ err }).err as Record<string, unknown>;

    expect(Object.keys(redacted).toSorted()).toEqual(["message", "name", "stack"]);
  });

  it("returns new objects and leaves the input untouched", () => {
    const fields = { nested: { token: "t", keep: 1 } };

    const redacted = redact(fields);

    expect(redacted).not.toBe(fields);
    expect(fields).toEqual({ nested: { token: "t", keep: 1 } });
  });
});
