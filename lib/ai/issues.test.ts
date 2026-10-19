import { describe, expect, it } from "vitest";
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
