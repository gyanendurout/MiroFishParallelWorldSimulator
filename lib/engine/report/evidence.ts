// lib/engine/report/evidence.ts — step evidence-pack (ENGINE §17.1): deterministic, from usable replicas only
import type { AgentRecord, NarrativeRecord, PostRecord, ReportRecord, RunEventRecord, RunGroupRecord, RunRecord, ScenarioRecord, WorldRecord } from "@/lib/db/repositories";
import { SCALAR_METRIC_KEYS, SEGMENT_METRIC_KEYS, type EvidencePack, type GroupAggregate, type PopulationSpec, type RoundMetrics, type VariantLetter } from "@/lib/engine/schemas";
import { REPORT_TEMPLATES, scenarioTemplate } from "@/lib/templates";
import { InternalError } from "@/lib/utils/errors";

import { REPORT } from "../constants";
import { stepResult, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import { aggregateGroup, band, finalRound, scalarValue, type ReplicaRounds } from "../metrics/aggregate";
import { computeLift } from "../metrics/lift";
import { roundWindows, scheduleDays, simLabel } from "../rounds/schedule";
import { USABLE_STATUSES } from "../runs/group-status";
import { slugify } from "../text";
import { reportProgress } from "./progress";
import { allocatePostQuotas, packHash, selectPackPosts, verdictInputsFor, type ReplicaFinal } from "./selection";

type Letter = VariantLetter;
const LETTERS: readonly Letter[] = ["A", "B", "C", "D"];
type PackPost = EvidencePack["posts"][number];
type GroupData = {
  readonly letter: Letter; readonly group: RunGroupRecord; readonly usable: readonly RunRecord[]; readonly world: WorldRecord; readonly spec: PopulationSpec;
  readonly agents: readonly AgentRecord[]; readonly events: readonly RunEventRecord[]; readonly replicas: readonly ReplicaRounds[]; readonly aggregate: GroupAggregate;
  /** The last round every usable replica settled (ENGINE §15 "final") and each replica's metrics at it. */
  readonly finalRound: number; readonly finals: readonly ReplicaFinal[];
  /** The lowest usable replica: it supplies posts, narratives and cascades. */
  readonly source: RunRecord | null;
};

async function loadGroup(ctx: EngineContext, groupId: string, letter: Letter): Promise<GroupData> {
  const group = must(await ctx.repos.runGroups.findById(groupId), `Run group ${letter}`);
  const usable = (await ctx.repos.runs.listByGroup(group.id)).filter((r) => USABLE_STATUSES.has(r.status)).toSorted((a, b) => a.replicaIndex - b.replicaIndex);
  const [world, agents, events, rounds] = await Promise.all([
    ctx.repos.worlds.findById(group.worldId), ctx.repos.agents.listByWorld(group.worldId), ctx.repos.runEvents.listByGroup(group.id), Promise.all(usable.map((r) => ctx.repos.runRounds.listRange(r.id))),
  ]);
  const replicas = usable.map((r, i) => ({ runId: r.id, rounds: (rounds[i] ?? []).flatMap((x) => (x.status === "settled" && x.metrics ? [x.metrics] : [])) }));
  const last = finalRound(replicas);
  const w = must(world, `World of ${letter}`);
  return {
    letter, group, usable, world: w, spec: must(w.spec, "World spec"), agents, events, replicas, aggregate: aggregateGroup(replicas, ctx.clock.now().toISOString()), finalRound: last,
    finals: usable.flatMap((r, i) => (replicas[i]?.rounds ?? []).filter((m) => m.round === last).map((metrics) => ({ replicaIndex: r.replicaIndex, metrics }))),
    source: usable[0] ?? null,
  };
}

function seriesOf(g: GroupData, brands: readonly string[]): EvidencePack["series"] {
  const L = g.letter;
  const at = (round: number): RoundMetrics[] => g.replicas.flatMap((r) => r.rounds.filter((m) => m.round === round));
  const points = (pick: (m: RoundMetrics) => number | null) => g.aggregate.byRound.map((r) => ({ round: r.round, simDay: r.simDay, ...band(at(r.round).map(pick)) }));
  const dayOf = new Map(g.aggregate.byRound.map((r) => [r.round, r.simDay]));
  const scalar = SCALAR_METRIC_KEYS.map((k) => [`${L}:${k}`, { metric: k, letter: L, points: g.aggregate.byRound.map((r) => ({ round: r.round, simDay: r.simDay, ...r.metrics[k] })) }] as const);
  const segment = Object.entries(g.aggregate.bySegment).flatMap(([seg, rows]) => SEGMENT_METRIC_KEYS.map((m) => [`${L}:${m}:${seg}`, { metric: m, letter: L, segmentId: seg, points: rows.map((r) => ({ round: r.round, simDay: dayOf.get(r.round) ?? 1, ...r.metrics[m] })) }] as const));
  const sov = brands.map((b) => [`${L}:sov:${b}`, { metric: `sov:${b}`, letter: L, points: points((m) => m.shareOfVoice.cumulative[b] ?? 0) }] as const);
  const hist = (["sentiment", "intent"] as const).flatMap((scale) => [0, 1, 2, 3, 4].map((bin) => [`${L}:hist:${scale}:${bin}`, { metric: `hist:${scale}:${bin}`, letter: L, points: points((m) => (scale === "sentiment" ? m.sentimentHist : m.intentHist)[bin] ?? 0) }] as const));
  return Object.fromEntries([...scalar, ...segment, ...sov, ...hist]);
}

const isPaired = (g: GroupData, base: GroupData): boolean => g.group.worldId === base.group.worldId && g.group.baseSeed === base.group.baseSeed;

function liftsOf(base: GroupData, variants: readonly GroupData[]): EvidencePack["lifts"] {
  const values = (g: GroupData, k: (typeof SCALAR_METRIC_KEYS)[number]) => g.finals.map((f) => ({ replicaIndex: f.replicaIndex, value: scalarValue(f.metrics, k) }));
  return variants.flatMap((v) => SCALAR_METRIC_KEYS.map((metric) => ({ ...computeLift({ metric, baseline: values(base, metric), variant: values(v, metric), paired: isPaired(v, base) }), variant: v.letter })));
}

function packPost(g: GroupData, p: PostRecord, i: number): PackPost {
  const author = p.authorAgentId ? g.agents.find((a) => a.id === p.authorAgentId) : undefined;
  return {
    ref: `P${i + 1}`, postId: p.id, letter: g.letter, replica: g.source?.replicaIndex ?? 0, round: p.round, simLabel: simLabel(p.simMinute), platform: p.platform, kind: p.kind,
    authorHandle: author?.handle ?? p.authorLabel ?? "Narrator", authorSegmentId: p.authorSegmentId, actorRole: author?.actorRole ?? null, content: p.content, sentiment: p.sentiment, engagement: p.engagement, topics: p.topics,
  };
}

/** ≤ 120 posts over all groups (a fair quota each, trimmed by priority), in letter order (A first), each group's in (round, seq) order. */
function packPosts(groups: readonly GroupData[], posts: ReadonlyMap<Letter, readonly PostRecord[]>, narratives: ReadonlyMap<Letter, readonly NarrativeRecord[]>): PackPost[] {
  const narrativeIds = (g: GroupData) => new Set((narratives.get(g.letter) ?? []).flatMap((n) => n.representativePostIds));
  const full = groups.map((g) => selectPackPosts(posts.get(g.letter) ?? [], narrativeIds(g)));
  const quotas = allocatePostQuotas(full.map((f) => f.length), REPORT.maxPackPosts);
  const rows = groups.flatMap((g, i) => selectPackPosts(posts.get(g.letter) ?? [], narrativeIds(g), quotas[i] ?? 0).map((p) => ({ g, p })));
  return rows.map(({ g, p }, i) => packPost(g, p, i));
}

function packNarratives(groups: readonly GroupData[], narratives: ReadonlyMap<Letter, readonly NarrativeRecord[]>, refOf: ReadonlyMap<string, string>): EvidencePack["narratives"] {
  const rows = groups.flatMap((g) => (narratives.get(g.letter) ?? []).map((n) => ({ letter: g.letter, n })));
  return rows.map(({ letter, n }, i) => ({
    ref: `N${i + 1}`, letter, round: n.round, kind: n.kind, title: n.title, summary: n.summary, stance: n.stance,
    segmentsDriving: n.segmentsDriving, momentum: n.momentum, share: n.shareOfPosts, postRefs: n.representativePostIds.flatMap((id) => refOf.get(id) ?? []), ...(n.risk ? { risk: n.risk } : {}),
  }));
}

/** Evaluated letter (§17.5): the clear_gain variant with the best primary-metric lift (ties by letter), else A. */
function evaluatedLetter(lifts: EvidencePack["lifts"], primary: string): Letter {
  const best = lifts.filter((l) => l.metric === primary && l.classification === "clear_gain").toSorted((a, b) => (b.median ?? 0) - (a.median ?? 0) || a.variant.localeCompare(b.variant))[0];
  return best?.variant ?? "A";
}

async function panelsOf(ctx: EngineContext, scenarioId: string, groupIds: readonly string[]): Promise<EvidencePack["panels"]> {
  const all = await ctx.repos.interviews.listByScenario(scenarioId);
  const panels = all.filter((i) => i.kind === "panel" && i.status === "completed" && groupIds.includes(i.runGroupId)).toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  return panels.map((i, k) => ({
    ref: `I${k + 1}`, interviewId: i.id, title: i.title, n: i.agentIds.length,
    questions: (i.panel?.questions ?? []).map((q) => ({ id: q.id, type: q.type, text: q.text, results: i.results?.questions[q.id] ?? null })),
    ...(i.results?.psm ? { psm: i.results.psm } : {}), ...(i.results?.gaborGranger ? { gaborGranger: i.results.gaborGranger } : {}), ...(i.results?.maxdiff ? { maxdiff: i.results.maxdiff } : {}),
  }));
}

async function sourceRows(ctx: EngineContext, groups: readonly GroupData[]) {
  const posts = new Map(await Promise.all(groups.map(async (g) => [g.letter, g.source ? await ctx.repos.posts.listInRounds({ worldId: g.world.id, runId: g.source.id, fromRound: 1, toRound: g.source.totalRounds }) : []] as const)));
  const narratives = new Map(await Promise.all(groups.map(async (g) => [g.letter, g.source ? await ctx.repos.narratives.listByRun(g.source.id) : []] as const)));
  return { posts, narratives };
}

/** ENGINE §17.1: the pack of a report (baseline A plus up to three compared groups). */
export async function buildEvidencePack(ctx: EngineContext, report: ReportRecord): Promise<EvidencePack> {
  const scenario = must(await ctx.repos.scenarios.findById(report.scenarioId), "Scenario");
  const ids = [report.runGroupId, ...report.compareRunGroupIds].slice(0, LETTERS.length);
  const groups = await Promise.all(ids.map((id, i) => loadGroup(ctx, id, LETTERS[i] ?? "A")));
  const [base, ...variants] = groups;
  if (!base) throw new InternalError("A report needs a run group.");
  const { posts, narratives } = await sourceRows(ctx, groups);
  const selected = packPosts(groups, posts, narratives);
  const refOf = new Map(selected.map((p) => [p.postId, p.ref]));
  const lifts = liftsOf(base, variants);
  const brands = ["subject", ...base.spec.competitors.map((c) => slugify(c))];
  const pack = assemblePack({ scenario, report, groups, base, lifts, brands, selected, narratives: packNarratives(groups, narratives, refOf), refOf });
  const facts = await ctx.repos.knowledge.listFacts(scenario.id, REPORT.topFacts);
  const panels = await panelsOf(ctx, scenario.id, groups.map((g) => g.group.id));
  return { ...pack, panels, facts: facts.map((f, i) => ({ ref: `F${i + 1}`, statement: f.statement, quote: f.quote })), stats: { ...pack.stats, interviews: panels.length } };
}

type AssembleInput = {
  readonly scenario: ScenarioRecord; readonly report: ReportRecord; readonly groups: readonly GroupData[]; readonly base: GroupData;
  readonly lifts: EvidencePack["lifts"]; readonly brands: readonly string[]; readonly selected: readonly PackPost[]; readonly narratives: EvidencePack["narratives"]; readonly refOf: ReadonlyMap<string, string>;
};

function packGroup(g: GroupData, base: GroupData): EvidencePack["groups"][number] {
  return {
    letter: g.letter, runGroupId: g.group.id, label: g.group.label, variables: g.group.variant.variables, worldId: g.world.id, baseSeed: g.group.baseSeed, replicasUsed: g.usable.length, runIds: g.usable.map((r) => r.id),
    paired: isPaired(g, base), preset: g.group.config.preset, schedule: { rounds: g.source?.totalRounds ?? 0, days: scheduleDays(roundWindows(g.group.config.schedule)) },
    agents: g.agents.filter((a) => a.actorRole === null).length, events: g.events.map((e) => ({ ordinal: e.ordinal, simLabel: simLabel(e.simMinute), title: e.title, authorKind: e.authorKind, variables: e.variables })),
  };
}

function segmentFinalsOf(g: GroupData): EvidencePack["segmentFinals"][Letter] {
  return Object.fromEntries(Object.entries(g.aggregate.bySegment).flatMap(([seg, rows]) => {
    const final = rows.find((r) => r.round === g.finalRound)?.metrics;
    return final ? [[seg, final] as const] : [];
  }));
}

function cascadesOf(groups: readonly GroupData[], refOf: ReadonlyMap<string, string>): EvidencePack["cascades"] {
  return groups.flatMap((g) => (g.finals.find((f) => f.replicaIndex === g.source?.replicaIndex)?.metrics.cascades.top ?? []).flatMap((c) => {
    const rootRef = refOf.get(c.rootPostId);
    return rootRef ? [{ letter: g.letter, rootRef, size: c.size, depth: c.depth, breadth: c.breadth }] : [];
  }));
}

function costOf(groups: readonly GroupData[]): EvidencePack["cost"] {
  const usd = (g: GroupData): number => Number(g.usable.reduce((t, r) => t + r.costUsd, 0).toFixed(6));
  return { simulationUsd: Number(groups.reduce((s, g) => s + usd(g), 0).toFixed(6)), perGroup: Object.fromEntries(groups.map((g) => [g.letter, usd(g)])), llmCalls: groups.reduce((s, g) => s + g.usable.reduce((t, r) => t + r.llmCallCount, 0), 0) };
}

function verdictInputsOf(input: AssembleInput): EvidencePack["verdictInputs"] {
  if (!REPORT_TEMPLATES[input.report.template].hasVerdict) return null;
  const letter = evaluatedLetter(input.lifts, scenarioTemplate(input.scenario.template).primaryMetric);
  const evaluated = input.groups.find((g) => g.letter === letter) ?? input.base;
  const own = input.narratives.filter((n) => n.letter === evaluated.letter);
  const lastRound = Math.max(0, ...own.map((n) => n.round));
  const finalNarratives = own.filter((n) => n.round === lastRound).map((n) => ({ kind: n.kind, stance: n.stance, momentum: n.momentum, shareOfPosts: n.share }));
  return verdictInputsFor({ letter: evaluated.letter, finals: evaluated.finals, segments: evaluated.spec.segments, finalNarratives });
}

function assemblePack(input: AssembleInput): EvidencePack {
  const { groups, base } = input;
  return {
    version: 1, hash: "",
    scenario: { question: input.scenario.question, template: input.report.template, subject: { name: base.spec.subject.name, aliases: base.spec.subject.aliases }, competitors: base.spec.competitors, worldBrief: base.spec.worldBrief },
    groups: groups.map((g) => packGroup(g, base)),
    series: Object.fromEntries(groups.flatMap((g) => Object.entries(seriesOf(g, input.brands)))),
    finals: Object.fromEntries(groups.map((g) => [g.letter, g.aggregate.final])),
    segmentFinals: Object.fromEntries(groups.map((g) => [g.letter, segmentFinalsOf(g)])),
    lifts: input.lifts, segments: base.spec.segments.map((s) => ({ id: s.id, name: s.name, share: s.share, isSkeptic: s.isSkeptic, description: s.description })),
    narratives: input.narratives, posts: [...input.selected], cascades: cascadesOf(groups, input.refOf), panels: [], facts: [], cost: costOf(groups), verdictInputs: verdictInputsOf(input),
    stats: { posts: input.selected.length, rounds: base.source?.totalRounds ?? 0, replicas: base.usable.length, narratives: input.narratives.length, interviews: 0, eligibleQuotes: input.selected.filter((p) => p.content.length >= REPORT.eligibleQuoteMinChars).length },
  };
}

/** Every UUID in the pack mapped to a stable ref (letter, replica, seq), so the hash does not depend on generated ids. */
function stableIds(pack: EvidencePack): Map<string, string> {
  return new Map([
    ...pack.posts.map((p) => [p.postId, `${p.letter}:${p.replica}:${p.ref}`] as const),
    ...pack.groups.flatMap((g) => [[g.runGroupId, `group:${g.letter}`] as const, [g.worldId, `world:${g.letter}`] as const, ...g.runIds.map((id, i) => [id, `run:${g.letter}:${i}`] as const)]),
    ...pack.panels.map((p) => [p.interviewId, `panel:${p.ref}`] as const),
  ]);
}

/** Step evidence-pack: build (or keep, on a section retry) the pack; queued or partial → generating (DM §8.4). */
export const evidencePackStep: EngineStep<{ reportId: string; rebuild: boolean }, { posts: number; narratives: number; hash: string }> = async (ctx, { reportId, rebuild }) => {
  const report = must(await ctx.repos.reports.findById(reportId), "Report");
  const pack = report.evidencePack && !rebuild ? report.evidencePack : await buildEvidencePack(ctx, report);
  const hashed: EvidencePack = { ...pack, hash: packHash(pack, stableIds(pack)) };
  await ctx.repos.transaction(async (tx) => {
    await tx.reports.transition(reportId, "generating", { startedAt: report.startedAt ?? ctx.clock.now(), error: null });
    await tx.reports.update(reportId, { evidencePack: hashed, evidenceHash: hashed.hash });
  });
  return stepResult({ posts: hashed.posts.length, narratives: hashed.narratives.length, hash: hashed.hash }, [], reportProgress(report.template, "evidence-pack", 1));
};
