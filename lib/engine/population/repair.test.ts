// lib/engine/population/repair.test.ts
import { describe, expect, it } from "vitest";

import { DEFAULT_LIBRARY_SHARES, SEGMENT_LIBRARY } from "@/lib/templates";
import { rawSpec, testSegments, testSpec, toWireSegment } from "@/tests/helpers/spec-fixture";

import { librarySegments, overlayActors } from "./library";
import { repairPopulationSpec } from "./repair";

describe("library segments and the actor overlay (ENGINE §3.4–3.5)", () => {
  it("takes complete library segments with the scenario's percent shares and an example's skeptic", () => {
    const segs = librarySegments(
      { NEW: 25, REG: 25, IMP: 25, COMP: 25 },
      { segmentId: "COMP", baselineSentiment: -0.1 },
    );
    expect(segs.map((s) => [s.id, s.share])).toEqual([
      ["NEW", 0.25],
      ["REG", 0.25],
      ["IMP", 0.25],
      ["COMP", 0.25],
    ]);
    expect(segs.find((s) => s.id === "COMP")).toMatchObject({
      isSkeptic: true,
      baseline: { sentiment: -0.1 },
    });
    expect(librarySegments(DEFAULT_LIBRARY_SHARES)).toHaveLength(SEGMENT_LIBRARY.length);
  });

  it("sizes the overlay as clamp(round(0.04·N), 4, 12) and names the brand account after the subject", () => {
    expect([12, 80, 150, 300].map((n) => overlayActors(n, "Kestrel").length)).toEqual([
      4, 4, 6, 12,
    ]);
    expect(overlayActors(12, "Kestrel Apex Foam")[0]).toEqual({
      key: "subject-official",
      name: "Kestrel Apex Foam Official",
      role: "brand",
    });
  });

  it("cuts a long brand account name to 60 characters without splitting one", () => {
    const name = overlayActors(12, "🎾".repeat(70))[0]?.name ?? "";
    expect([Array.from(name).length, name.isWellFormed()]).toEqual([60, true]);
  });
});

describe("repairPopulationSpec (facade, API R12; the §3.2 rules are T1.2b's normalizePopulationSpec)", () => {
  it("re-validates an edited domain spec and keeps the user's shares", () => {
    const result = repairPopulationSpec(testSpec(), { source: "edited" });
    expect(result.ok && result.spec.segments.map((s) => s.share)).toEqual(
      testSpec().segments.map((s) => s.share),
    );
  });

  it("repairs a generated wire spec freely", () => {
    const result = repairPopulationSpec(
      rawSpec({
        segments: testSegments()
          .slice(0, 4)
          .map((s, i) => toWireSegment({ ...s, share: [0.3, 0.3, 0.2, 0.1][i] ?? 0 })),
      }),
      { source: "generated" },
    );
    expect(
      result.ok && Math.abs(result.spec.segments.reduce((sum, s) => sum + s.share, 0) - 1) <= 0.001,
    ).toBe(true);
  });

  it("reports issues instead of throwing for an unrecoverable spec", () => {
    expect([
      repairPopulationSpec({ segments: [] }, { source: "edited" }).ok,
      repairPopulationSpec(null, { source: "edited" }).ok,
    ]).toEqual([false, false]);
    const three = repairPopulationSpec(
      rawSpec({ segments: testSegments().slice(0, 3).map(toWireSegment) }),
      { source: "generated" },
    );
    expect(three.ok === false && three.issues.length > 0).toBe(true);
  });

  it("reports a strict-schema violation the rules keep (a user-owned segment id) as issues", () => {
    const segments = testSegments().map((s) => (s.id === "NEW" ? { ...s, id: "new" } : s));
    const result = repairPopulationSpec(testSpec({ segments }), { source: "edited" });
    expect(
      result.ok === false && result.issues.some((i) => i.startsWith("spec.segments.0.id")),
    ).toBe(true);
  });
});
