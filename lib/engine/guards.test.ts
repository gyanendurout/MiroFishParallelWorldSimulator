// lib/engine/guards.test.ts
import { describe, expect, it } from "vitest";

import { InternalError, NotFoundError } from "@/lib/utils/errors";

import { assertNever, must } from "./guards";

describe("must", () => {
  it("returns every present value, falsy ones included", () => {
    expect([must(0, "Zero"), must("", "Empty"), must(false, "False")]).toEqual([0, "", false]);
  });

  it("throws NotFoundError naming what was missing", () => {
    expect(() => must(null, "World spec")).toThrow(new NotFoundError("World spec"));
    expect(() => must(undefined, "Round 3")).toThrow("Round 3 not found.");
  });
});

describe("assertNever", () => {
  it("throws InternalError without echoing the value (it may hold prompt or seed text)", () => {
    const value = { kind: "mystery", text: "seed text the user pasted" } as never;
    expect(() => assertNever(value)).toThrow(InternalError);
    expect(() => assertNever(value)).not.toThrow(/seed text/);
  });

  it("never fails while describing a value that cannot be serialised", () => {
    const circular: { self?: unknown } = {};
    circular.self = circular;
    expect(() => assertNever(circular as never)).toThrow(InternalError);
    expect(() => assertNever(BigInt(1) as never)).toThrow(InternalError);
  });
});
