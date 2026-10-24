// tests/integration/reports/evidence.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { evidencePackStep } from "@/lib/engine/report/evidence";
import { insertQueuedReport, newReportRow } from "@/lib/engine/report/template";
import { EvidencePackSchema } from "@/lib/engine/schemas";

import { reportGroup } from "../helpers/canonical";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

describe("evidence-pack step (mock; ENGINE §17.1)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("builds a deterministic, bounded pack with finals, series, posts, narratives and verdict inputs", async () => {
    const { group, scenario } = await reportGroup(t.ctx, { replicas: 2 });
    const report = await t.ctx.repos.transaction((tx) => insertQueuedReport(tx, newReportRow({ scenario, group, template: "launch_pricing_memo", isMock: true })));
    const first = await evidencePackStep(t.ctx, { reportId: report.id, rebuild: true });
    const stored = await t.ctx.repos.reports.findById(report.id);
    const pack = stored?.evidencePack;
    if (!pack) throw new Error("no pack");
    expect(EvidencePackSchema.safeParse(pack).success).toBe(true);
    expect([stored?.status, stored?.evidenceHash, pack.hash]).toEqual(["generating", first.summary.hash, first.summary.hash]);
    const population = (await t.ctx.repos.agents.listByWorld(group.worldId)).filter((a) => a.actorRole === null).length;
    expect(pack.groups.map((g) => [g.letter, g.replicasUsed, g.agents, g.paired])).toEqual([["A", 2, population, true]]);
    const intent = pack.series["A:intentMean"]?.points ?? [];
    expect(intent.length).toBeGreaterThan(1);
    expect(intent.every((p, i) => p.round === i && p.n === 2)).toBe(true);
    expect(pack.finals.A?.intentMean.n).toBe(2);
    expect(pack.posts.length).toBeGreaterThan(0);
    expect(pack.posts.length).toBeLessThanOrEqual(120);
    expect(pack.posts.every((p, i) => p.ref === `P${i + 1}` && p.letter === "A" && p.replica === 0)).toBe(true);
    expect(pack.narratives.every((n) => n.postRefs.every((r) => pack.posts.some((p) => p.ref === r)))).toBe(true);
    expect(pack.verdictInputs).toMatchObject({ evaluatedLetter: "A", replicas: 2, openCompliance: false });
    expect(pack.stats.eligibleQuotes).toBe(pack.posts.filter((p) => p.content.length >= 40).length);
    expect(pack.facts.length).toBeGreaterThan(0);
    expect((await t.ctx.repos.jobEvents.list({ refType: "report", refId: report.id, limit: 10 })).map((e) => e.data)).toEqual([{ from: null, to: "queued" }, { from: "queued", to: "generating" }]);
    expect(first.progress).toMatchObject({ phase: "evidence-pack", done: 1 });
    expect((await evidencePackStep(t.ctx, { reportId: report.id, rebuild: true })).summary.hash).toBe(first.summary.hash);
    expect((await evidencePackStep(t.ctx, { reportId: report.id, rebuild: false })).summary.hash).toBe(first.summary.hash);
  });

  it("gives an identical hash for a second report on an identically built group (ids replaced by stable refs)", async () => {
    const build = async () => {
      const { group, scenario } = await reportGroup(t.ctx, { replicas: 1 });
      const report = await t.ctx.repos.transaction((tx) => insertQueuedReport(tx, newReportRow({ scenario, group, template: "market_pulse", isMock: true })));
      return (await evidencePackStep(t.ctx, { reportId: report.id, rebuild: true })).summary.hash;
    };
    const [a, b] = [await build(), await build()];
    expect(a).toBe(b);
    expect(a).not.toMatch(UUID);
  });
});
