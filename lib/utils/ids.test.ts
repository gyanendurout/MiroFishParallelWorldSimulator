import { describe, expect, it } from "vitest";
import { z } from "zod";

import { newId } from "./ids";

describe("newId", () => {
  it("returns a version 7 UUID", () => {
    const id = newId();

    expect(z.uuid().safeParse(id).success).toBe(true);
    expect(id[14]).toBe("7");
  });

  it("is unique and time-ordered", () => {
    const ids = Array.from({ length: 50 }, () => newId());

    expect(new Set(ids).size).toBe(50);
    expect(ids.toSorted()).toEqual(ids);
  });
});
