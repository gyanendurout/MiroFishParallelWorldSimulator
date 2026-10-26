// lib/engine/narratives/index.ts
import { mockSeedKey } from "@/lib/ai/mock";
import { buildNarrativesPrompt, PROMPT_VERSION } from "@/lib/ai/prompts/narratives";
import type { NewNarrativeRecord, PostRecord } from "@/lib/db/repositories";
import { NarrativeSetLLMSchema, NarrativeSetSchema, normalizeNarrativeSet, type NarrativeItem, type NarrativeSet, type RoundMetrics } from "@/lib/engine/schemas";
import { truncate } from "@/lib/engine/schemas/normalize";

import { callSettings, modelLabel, stepNames } from "../calls";
import { NARRATIVES } from "../constants";
import { domainEvent, stepResult, type DomainEvent, type EngineContext, type EngineStep } from "../context";
import { createRng, streamKey } from "../random";
import { checkCostGate, isStopped, supersededInTx, type DispatchFence } from "../runs/gates";
import { loadRunScope, runRef, type RunScope } from "../runs/scope";

export const NARRATIVES_PROMPT_VERSION = PROMPT_VERSION;

/** ENGINE §14: top 60 by engagement (ties: seq) + 20 others sampled from `narratives:{r}`, returned in seq order. */
export function selectWindowPosts<P extends { readonly seq: number; readonly engagement: number }>(posts: readonly P[], runSeed: number, round: number): P[] {
  const ranked = posts.toSorted((a, b) => b.engagement - a.engagement || a.seq - b.seq);
  const sampled = createRng(streamKey(runSeed, "narratives", round)).shuffle(ranked.slice(NARRATIVES.topPosts)).slice(0, NARRATIVES.sampledPosts);
  return [...ranked.slice(0, NARRATIVES.topPosts), ...sampled].toSorted((a, b) => a.seq - b.seq);
}

const toneOf = (s: number): string => (s > 0.1 ? "positive" : s < -0.1 ? "negative" : "neutral");
/** The mock's momentum input: group sizes keyed `<tone>:<topic>`, as Phase 1's narrativeGroups keys them. */
export function groupSizes(posts: readonly Pick<PostRecord, "sentiment" | "topics">[]): Record<string, number> {
  return posts.reduce<Record<string, number>>((acc, p) => {
    const key = `${toneOf(p.sentiment)}:${p.topics[0] ?? "general"}`;
    return { ...acc, [key]: (acc[key] ?? 0) + 1 };
  }, {});
}

function narrativeRows(scope: RunScope, set: NarrativeSet, model: string): NewNarrativeRecord[] {
  const row = (kind: "narrative" | "risk", ordinal: number, n: NarrativeItem) => ({
    kind, ordinal, title: n.title, summary: n.summary, stance: n.stance, segmentsDriving: [...n.segmentsDriving], representativePostIds: [...n.representativePostIds],
    momentum: n.momentum, shareOfPosts: n.shareOfPosts, model, promptVersion: PROMPT_VERSION, seed: scope.run.seed,
  });
  return [...set.narratives.map((n, i) => ({ ...row("narrative", i, n), risk: null })), ...set.risks.map((r, i) => ({ ...row("risk", i, r), risk: r.risk }))];
}

const signed = (v: number | null): string => (v === null ? "n/a" : `${v >= 0 ? "+" : ""}${v.toFixed(2)}`);
/** Most refs and characters per ref echoed in the `narratives.ids_removed` event (the refs are model output). */
const MAX_REPORTED_REFS = 10;
const MAX_REF_CHARS = 40;

const metricLine = (m: RoundMetrics): string =>
  `Round ${m.round} (Day ${m.simDay}): aware ${Math.round(100 * m.awarenessRate)}%, sentiment ${signed(m.sentimentMean)}, intent ${m.intentMean.toFixed(2)}, negative ${Math.round(100 * m.negShare)}%`;

/** The window (rounds r − 3 … r) and the one before it, from run rows only (seed copies are round 0). */
async function windowInputs(ctx: EngineContext, scope: RunScope, round: number) {
  const from = Math.max(1, round - NARRATIVES.windowRounds + 1);
  const [posts, rounds, earlier] = await Promise.all([
    ctx.repos.posts.listInRounds({ worldId: scope.world.id, runId: scope.run.id, fromRound: Math.max(1, from - NARRATIVES.windowRounds), toRound: round }),
    ctx.repos.runRounds.listRange(scope.run.id, { from, to: round }), ctx.repos.narratives.listByRun(scope.run.id),
  ]);
  const metrics = rounds.flatMap((r) => (r.metrics ? [r.metrics] : []));
  const lastRound = Math.max(0, ...earlier.filter((n) => n.round < round).map((n) => n.round));
  return {
    picked: selectWindowPosts(posts.filter((p) => p.round >= from), scope.run.seed, round), metrics, previousSizes: groupSizes(posts.filter((p) => p.round < from)),
    previousTitles: earlier.filter((n) => n.round === lastRound && n.kind === "narrative").map((n) => n.title),
  };
}

type NarrativeCall = { readonly set: NarrativeSet; readonly fellBack: boolean };

async function callNarratives(ctx: EngineContext, scope: RunScope, round: number): Promise<NarrativeCall> {
  const input = await windowInputs(ctx, scope, round);
  const handle = (p: PostRecord): string => (p.authorAgentId ? (scope.agentById.get(p.authorAgentId)?.handle ?? "@unknown") : (p.authorLabel ?? "Narrator"));
  const posts = input.picked.map((p, i) => ({ ref: `P${i + 1}`, post: p }));
  const postRefs = new Map(posts.map((x) => [x.ref, x.post.id]));
  const prompt = buildNarrativesPrompt({
    subject: scope.spec.subject.name, round, segments: scope.spec.segments.map((s) => ({ id: s.id, name: s.name })), metrics: input.metrics.map(metricLine), previousTitles: input.previousTitles,
    posts: posts.map(({ ref, post }) => ({ ref, handle: handle(post), segmentId: post.authorSegmentId, sentiment: post.sentiment, engagement: post.engagement, topics: post.topics, text: post.content })),
    previousGroupSizes: input.previousSizes, negShare: input.metrics.at(-1)?.negShare ?? 0,
  });
  const result = await ctx.ai.structured({
    ...callSettings(ctx.env, "narratives", scope.run.config.models.analyst), signal: ctx.signal, purpose: "narratives", promptVersion: PROMPT_VERSION, llmSchema: NarrativeSetLLMSchema, schema: NarrativeSetSchema,
    normalize: (raw) => normalizeNarrativeSet(raw, { postRefs, segmentIds: scope.spec.segments.map((s) => s.id) }), fallback: () => ({ narratives: [], risks: [], removedRefs: [] }),
    instructions: prompt.instructions, prompt: prompt.prompt, ref: runRef(scope.run), stepId: stepNames.roundNarratives(round),
    mockContext: prompt.mock, mockSeedKey: mockSeedKey(scope.run.seed, "narratives", round, 0),
  });
  return { set: result.value, fellBack: result.status === "fallback" };
}

function removedRefsEvents(set: NarrativeSet): DomainEvent[] {
  if (set.removedRefs.length === 0) return [];
  const refs = set.removedRefs.slice(0, MAX_REPORTED_REFS).map((ref) => truncate(ref, MAX_REF_CHARS));
  return [domainEvent("warn", "narratives.ids_removed", `${set.removedRefs.length} narrative refs were not in the input`, { count: set.removedRefs.length, refs })];
}

/** Step round-RR-narratives (ENGINE §14): cost gate, one analyst call, validated rows, then the round is complete (D13). */
export const roundNarrativesStep: EngineStep<{ runId: string; round: number } & DispatchFence, { stop: "cancelled" | "cost_cap" | "group_cost_cap" | null; narratives: number; risks: number; skipped: boolean }> = async (ctx, { runId, round, dispatchCount }) => {
  const scope = await loadRunScope(ctx, runId);
  if (isStopped(scope.run, dispatchCount)) return stepResult({ stop: "cancelled", narratives: 0, risks: 0, skipped: true });
  const gate = await checkCostGate(ctx, scope.run, { turns: 0, summaries: 0, narratives: 1 });
  if (gate.stop) {
    await ctx.repos.runs.update(runId, { currentRound: round });
    return stepResult({ stop: gate.stop, narratives: 0, risks: 0, skipped: true }, [domainEvent("warn", "cost.cap_reached", "Narratives skipped: cost cap reached", { costSoFarUsd: gate.costSoFarUsd, projectedUsd: gate.projectedUsd, capUsd: gate.capUsd })]);
  }
  const { set, fellBack } = await callNarratives(ctx, scope, round);
  const written = await ctx.repos.transaction(async (tx) => {
    if (await supersededInTx(tx, runId, dispatchCount)) return false; // the fence after the analyst call (review C1)
    // An invalid analyst reply must not wipe the round's existing narratives (the fallback is empty).
    if (!fellBack) await tx.narratives.replaceRound(runId, round, narrativeRows(scope, set, modelLabel(ctx, "analyst")));
    await tx.runs.update(runId, { currentRound: round });
    return true;
  });
  if (!written) return stepResult({ stop: "cancelled", narratives: 0, risks: 0, skipped: true });
  const progress = { phase: "narratives", round, totalRounds: scope.run.totalRounds };
  if (fellBack) return stepResult({ stop: null, narratives: 0, risks: 0, skipped: true }, [domainEvent("warn", "narratives.fallback", "The analyst reply was invalid; this round's narratives were left unchanged")], progress);
  return stepResult({ stop: null, narratives: set.narratives.length, risks: set.risks.length, skipped: false }, removedRefsEvents(set), progress);
};
