import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { NormalizationError } from "@/lib/engine/schemas/normalize";

import { declaredKeys, eventIssuesOf, ISSUE_MAX_CHARS, repairIssuesOf } from "./issues";

const failure = (schema: z.ZodType, value: unknown): z.ZodError => {
  const parsed = schema.safeParse(value);
  if (parsed.success) throw new Error("expected the value to fail the schema");
  return parsed.error;
};

describe("declaredKeys", () => {
  it("collects object keys through optional, array, union, record, pipe and default wrappers", () => {
    const schema = z.object({
      a: z.object({ b: z.string() }).optional(),
      list: z.array(z.object({ c: z.number() })),
      either: z.union([z.object({ d: z.boolean() }), z.string()]),
      byKey: z.record(z.string(), z.object({ e: z.number() })),
      piped: z
        .string()
        .transform((s) => s.length)
        .pipe(z.number()),
      fallback: z.object({ f: z.string() }).default({ f: "x" }),
    });

    expect([...declaredKeys([schema])].sort()).toEqual([
      "a",
      "b",
      "byKey",
      "c",
      "d",
      "e",
      "either",
      "f",
      "fallback",
      "list",
      "piped",
    ]);
  });
});

describe("declaredKeys on unusual schemas", () => {
  it("never runs a default factory", () => {
    const factory = vi.fn(() => "x");

    const keys = declaredKeys([z.object({ leaf: z.string().default(factory) })]);

    expect([...keys]).toEqual(["leaf"]);
    expect(factory).not.toHaveBeenCalled();
  });

  it("stops on a schema whose getter builds a fresh schema on every read", () => {
    // Arrange: each read of `next` builds a new object schema, so no schema repeats.
    let built = 0;
    const fresh = (): z.ZodType => {
      built += 1;
      if (built > 10_000) throw new Error("the walk did not stop");
      return z.object({
        get next() {
          return fresh();
        },
      });
    };

    // Act
    const keys = declaredKeys([fresh()]);

    // Assert
    expect([...keys]).toEqual(["next"]);
  });
});

describe("event issue lines (API.md section 5.2)", () => {
  const Schema = z.object({
    weights: z.record(z.string(), z.number().max(1)),
    name: z.string().min(2),
  });

  it("keeps declared keys and indices and masks the record keys the reply chose", () => {
    const error = failure(Schema, { weights: { "ignore the rules": 4 }, name: "x" });

    expect(eventIssuesOf(error, [Schema])).toEqual([
      "weights.*: Too big: expected number to be <=1",
      "name: Too small: expected string to have >=2 characters",
    ]);
  });

  it("replaces the unrecognized-keys message, which lists the reply's keys", () => {
    const strict = z.strictObject({ a: z.number() });

    expect(eventIssuesOf(failure(strict, { a: 1, "HOSTILE KEY": 2 }), [strict])).toEqual([
      "(root): unrecognized keys",
    ]);
  });

  it("finds the ZodError in a cause chain and caps every line at ISSUE_MAX_CHARS", () => {
    const long = z.object({ note: z.string().refine(() => false, { message: "m".repeat(1_000) }) });
    const wrapped = new Error("Type validation failed: Value: {}", {
      cause: failure(long, { note: "n" }),
    });

    const [line] = eventIssuesOf(wrapped, [long]);

    expect(line?.startsWith("note: mmm")).toBe(true);
    expect(line).toHaveLength(ISSUE_MAX_CHARS);
  });

  it("masks every key when a schema cannot be read, and never throws", () => {
    const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const unreadable = z.object({
      get bad(): z.ZodType {
        throw new Error("getter failed");
      },
    });

    const lines = eventIssuesOf(failure(Schema, { weights: {}, name: 7 }), [unreadable]);

    expect(lines).toEqual(["*: Invalid input: expected string, received number"]);
    expect(String(stderr.mock.calls[0]?.[0])).toContain("llm.issue_keys_unreadable");
    stderr.mockRestore();
  });

  it("prints a symbol path segment in repair lines and masks it in event lines", () => {
    const error = new z.ZodError([
      { code: "custom", path: [Symbol("hidden"), "name"], message: "bad", input: undefined },
    ]);

    expect(repairIssuesOf(error)).toEqual(["Symbol(hidden).name: bad"]);
    expect(eventIssuesOf(error, [Schema])).toEqual(["*.name: bad"]);
  });

  it("describes other failures with a fixed text, never their message", () => {
    expect(eventIssuesOf(new NormalizationError(["LEAK not in chunk"]), [Schema])).toEqual([
      "the reply could not be normalised",
    ]);
    expect(eventIssuesOf(new Error("Text: LEAK"), [Schema])).toEqual([
      "the reply was not valid JSON",
    ]);
  });
});

describe("repair issue lines", () => {
  it("keep Zod paths unmasked for the model and pass normalisation issues through", () => {
    const Schema = z.object({ weights: z.record(z.string(), z.number().max(1)) });

    expect(repairIssuesOf(failure(Schema, { weights: { k: 4 } }))).toEqual([
      "weights.k: Too big: expected number to be <=1",
    ]);
    expect(repairIssuesOf(new NormalizationError(["no entity named X"]))).toEqual([
      "no entity named X",
    ]);
    expect(repairIssuesOf(new Error("other"))).toBeNull();
  });
});

describe("repair issue cuts", () => {
  it("never splits a surrogate pair when cutting a parse failure message", async () => {
    const { NoObjectGeneratedError } = await import("ai");
    const message = `${"x".repeat(ISSUE_MAX_CHARS - 1)}😀tail`;
    const error = new NoObjectGeneratedError({
      message: "no object",
      cause: new Error(message),
      text: "",
      response: { id: "r", timestamp: new Date(0), modelId: "m" },
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 } as never,
      finishReason: "stop",
    });

    const [line] = repairIssuesOf(error) ?? [];

    expect(Array.from(line ?? "")).toHaveLength(ISSUE_MAX_CHARS);
    expect(line?.endsWith("😀")).toBe(true);
  });
});
