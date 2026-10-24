import { describe, expect, it } from "vitest";

import { VerdictInputsSchema } from "@/lib/engine/schemas";
import { postRecord, roundMetrics } from "@/tests/helpers/records";

import { packHash, selectPackPosts, verdictInputsFor } from "./selection";

const segment = (over: Partial<ReturnType<typeof roundMetrics>["bySegment"][string]>) => ({
  n: 4, awarenessRate: 1, sentimentMean: 0, intentMean: 0.1, negShare: 0, intentTop2Box: 0, posts: 1, deltaFromBaseline: { awarenessRate: 0, sentimentMean: 0, intentMean: 0 }, ...over,
});

describe("evidence-pack selection (ENGINE §17.1, §17.5)", () => {
  it("takes the top 6 per round, narrative posts and the 10 most negative and positive engaged posts, ordered by (round, seq)", () => {
    const posts = Array.from({ length: 40 }, (_, i) => postRecord({ id: `p${i}`, seq: 100000 * (1 + (i % 2)) + i, round: 1 + (i % 2), engagement: i % 9, sentiment: ((i * 7) % 21) / 10 - 1 }));
    const picked = selectPackPosts(posts, new Set(["p39"]));
    expect(picked.map((p) => p.id)).toContain("p39");
    expect(picked.map((p) => [p.round, p.seq])).toEqual(picked.map((p) => [p.round, p.seq]).toSorted((a, b) => (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0)));
    expect(new Set(picked.map((p) => p.id)).size).toBe(picked.length);
    expect(picked.length).toBeLessThanOrEqual(6 * 2 + 1 + 20);
    const round1Top = posts.filter((p) => p.round === 1).toSorted((a, b) => b.engagement - a.engagement || a.seq - b.seq).slice(0, 6).map((p) => p.id);
    expect(round1Top.every((id) => picked.some((p) => p.id === id))).toBe(true);
  });

  it("is deterministic and independent of input order", () => {
    const posts = Array.from({ length: 30 }, (_, i) => postRecord({ id: `q${i}`, seq: i, round: 1 + (i % 3), engagement: (i * 5) % 7, sentiment: ((i * 3) % 11) / 5 - 1 }));
    expect(selectPackPosts(posts.toReversed(), new Set()).map((p) => p.id)).toEqual(selectPackPosts(posts, new Set()).map((p) => p.id));
  });

  it("builds verdict inputs from replica finals: dI band, red and good segments, rising negative narratives", () => {
    const finals = [0.1, 0.12, 0.14].map((d, replicaIndex) => ({
      replicaIndex,
      metrics: roundMetrics({ round: 3, sentimentMean: 0.2, negShare: 0.1, deltaFromBaseline: { awarenessRate: 0, sentimentMean: 0, intentMean: d },
        bySegment: { VALUE: segment({ sentimentMean: -0.3, negShare: 0.6 }), ENTH: segment({ sentimentMean: 0.4, intentMean: 0.6, deltaFromBaseline: { awarenessRate: 0, sentimentMean: 0, intentMean: 0.15 } }) } }),
    }));
    const inputs = verdictInputsFor({ letter: "A", finals, segments: [{ id: "VALUE", share: 0.12 }, { id: "ENTH", share: 0.05 }, { id: "GONE", share: 0.3 }], finalNarratives: [{ kind: "narrative", stance: "negative", momentum: "rising", shareOfPosts: 0.25 }] });
    expect(inputs.intentDelta.median).toBeCloseTo(0.12, 12);
    expect([inputs.sentiment.median, inputs.negShare.median, inputs.redSegments, inputs.goodSegments, inputs.risingNegative, inputs.replicas, inputs.openCompliance]).toEqual([0.2, 0.1, ["VALUE"], ["ENTH"], true, 3, false]);
    expect(VerdictInputsSchema.safeParse(inputs).success).toBe(true);
  });

  it("ignores small red segments and non-narrative or weak negative clusters", () => {
    const finals = [{ replicaIndex: 0, metrics: roundMetrics({ round: 2, bySegment: { VALUE: segment({ sentimentMean: -0.5 }) } }) }];
    const inputs = verdictInputsFor({ letter: "B", finals, segments: [{ id: "VALUE", share: 0.05 }], finalNarratives: [{ kind: "risk", stance: "negative", momentum: "rising", shareOfPosts: 0.5 }, { kind: "narrative", stance: "negative", momentum: "rising", shareOfPosts: 0.1 }] });
    expect([inputs.evaluatedLetter, inputs.redSegments, inputs.risingNegative]).toEqual(["B", [], false]);
  });

  it("hashes the pack with ids replaced by stable refs", () => {
    const a = { hash: "", posts: [{ postId: "019a-aaa", ref: "P1" }], groups: [{ runGroupId: "g-1", runIds: ["r-1"], worldId: "w-1" }] };
    const b = { hash: "x", posts: [{ postId: "019a-bbb", ref: "P1" }], groups: [{ runGroupId: "g-2", runIds: ["r-2"], worldId: "w-2" }] };
    const ids = (x: typeof a) => new Map([[x.posts[0]?.postId ?? "", "A:0:1"], [x.groups[0]?.runGroupId ?? "", "group:A"], [x.groups[0]?.runIds[0] ?? "", "run:A:0"], [x.groups[0]?.worldId ?? "", "world:A"]]);
    expect(packHash(a, ids(a))).toBe(packHash(b, ids(b)));
    expect(packHash(a, ids(a))).toMatch(/^[0-9a-f]{64}$/);
    expect(packHash({ ...a, extra: 1 }, ids(a))).not.toBe(packHash(a, ids(a)));
  });
});
