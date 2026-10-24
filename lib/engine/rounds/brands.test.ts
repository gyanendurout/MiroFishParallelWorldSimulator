// lib/engine/rounds/brands.test.ts
import { describe, expect, it } from "vitest";

import { brandMentionsOf } from "./brands";

describe("brandMentionsOf (ENGINE §12.2)", () => {
  const competitors = ["Volt Paddles", "Kestrel"];

  it("lists the subject first, then competitors named in the content or the topics", () => {
    expect(
      brandMentionsOf({
        content: "Tried the volt paddles demo today.",
        topics: ["kestrel"],
        mentionsSubject: true,
        competitors,
      }),
    ).toEqual(["subject", "volt-paddles", "kestrel"]);
  });

  it("is empty for a post that names no brand", () => {
    expect(
      brandMentionsOf({
        content: "Morning drills.",
        topics: ["drills"],
        mentionsSubject: false,
        competitors,
      }),
    ).toEqual([]);
  });
});
