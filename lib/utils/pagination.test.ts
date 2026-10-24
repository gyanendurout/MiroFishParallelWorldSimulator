import { describe, expect, it } from "vitest";
import { z } from "zod";

import { LimitParam, decodeCursor, encodeCursor, toPage } from "./pagination";

const ID = "0192f1c4-0000-7000-8000-000000000001";
const SEQ_KEY = z.tuple([z.int(), z.uuid()]);
const badCursor = expect.objectContaining({
  code: "VALIDATION",
  status: 400,
  details: { reason: "bad_cursor" },
});

describe("cursor pagination (API.md section 1.3)", () => {
  it("round-trips a key through an opaque base64url cursor", () => {
    const cursor = encodeCursor([42, ID]);

    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"))).toEqual({
      v: 1,
      k: [42, ID],
    });
    expect(decodeCursor(cursor, SEQ_KEY)).toEqual([42, ID]);
  });

  it.each([
    ["garbage", "not-base64!"],
    ["empty", ""],
    ["foreign key shape", encodeCursor(["2026-10-18T00:00:00.000Z", ID])],
    ["wrong version", Buffer.from(JSON.stringify({ v: 2, k: [1, ID] })).toString("base64url")],
  ])("rejects a %s cursor", (_name, cursor) => {
    expect(() => decodeCursor(cursor, SEQ_KEY)).toThrow(badCursor);
  });

  it("returns `limit` items and a cursor only when an extra row was fetched", () => {
    const rows = [
      { seq: 3, id: ID },
      { seq: 2, id: ID },
      { seq: 1, id: ID },
    ];
    const keyOf = (row: { seq: number; id: string }) => [row.seq, row.id] as const;

    const page = toPage(rows, 2, keyOf, (row) => row.seq);

    expect(page.items).toEqual([3, 2]);
    expect(decodeCursor(page.nextCursor ?? "", SEQ_KEY)).toEqual([2, ID]);
    expect(toPage(rows.slice(0, 2), 2, keyOf, (row) => row.seq)).toEqual({
      items: [3, 2],
      nextCursor: null,
    });
    expect(toPage([], 2, keyOf, (row) => row.seq)).toEqual({ items: [], nextCursor: null });
  });

  it("validates limit: default 50, 1..200", () => {
    expect(LimitParam.parse(undefined)).toBe(50);
    expect(LimitParam.parse("200")).toBe(200);
    expect(LimitParam.parse("1")).toBe(1);
    expect(LimitParam.safeParse("201").success).toBe(false);
    expect(LimitParam.safeParse("0").success).toBe(false);
    expect(LimitParam.safeParse("2.5").success).toBe(false);
  });
});
