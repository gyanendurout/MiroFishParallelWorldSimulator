// lib/engine/rounds/events.ts
import type { AgentStateRecord, NewAgentStateRecord, NewExposureRecord, NewPostRecord, PostRecord, RunEventRecord } from "@/lib/db/repositories";
import type { ActorRole, DefaultRunEvent, EventAuthorKind, EventAuthorRole, Platform, PopulationSpec, ScenarioTemplate, WorldVars } from "@/lib/engine/schemas";
import { scenarioTemplate } from "@/lib/templates";

import { TURN } from "../constants";
import { domainEvent, stepResult, type DomainEvent, type EngineStep } from "../context";
import { must } from "../guards";
import { isStopped, supersededInTx, type DispatchFence } from "../runs/gates";
import { loadRunScope, type RunScope } from "../runs/scope";
import { truncateAtWord } from "../text";
import { selectActiveAgents } from "./activation";
import { eventPostSeq } from "./apply";
import { brandMentionsOf } from "./brands";
import { buildExposure, type RankClock } from "./feed";
import { countsThrough, groupBy, loadRoundHistory, type RoundHistory } from "./load";
import { simLabel, type RoundWindow } from "./schedule";
import { buildViewer, exposureRow, interactionMap, mentionedAgents, toCandidate } from "./view";

/** A template event as the facade returns it (Phase 3 §1.3 `DefaultRunEvent`): `authorRole` names the actor the command resolves to an agent. */
export type RunEventDraft = {
  readonly day: number; readonly time: string; readonly authorKind: EventAuthorKind; readonly platform: Platform; readonly authorRole?: ActorRole; readonly authorLabel: string;
  readonly communitySlug?: string; readonly title: string; readonly content: string; readonly variables: WorldVars; readonly aboutSubject: boolean;
};

/** D50: the actor classes behind a template's authorRole, in preference order. */
const AUTHOR_CLASS: Readonly<Record<EventAuthorRole, readonly ActorRole[]>> = { brand: ["brand", "customer_service"], competitor: ["competitor"], influencer: ["athlete", "reviewer", "forum_regular"], narrator: [] };

function voicingActor(e: DefaultRunEvent, spec: PopulationSpec): ActorRole | undefined {
  const roles = new Set(spec.namedActors.map((a) => a.role));
  if (e.actorRole && roles.has(e.actorRole)) return e.actorRole;
  return AUTHOR_CLASS[e.authorRole].find((r) => roles.has(r));
}

export function toEventDraft(e: DefaultRunEvent, spec: PopulationSpec, variables: WorldVars): RunEventDraft {
  const slug = e.platform === "forum" ? (spec.communities.some((c) => c.slug === e.communitySlug) ? e.communitySlug : spec.communities[0]?.slug) : undefined;
  const role = voicingActor(e, spec);
  const sets = Object.fromEntries(e.setsVariables.flatMap((k) => (variables[k] === undefined ? [] : [[k, variables[k]]])));
  return {
    day: e.day, time: e.time, authorKind: e.authorKind, platform: e.platform, ...(role ? { authorRole: role } : {}), authorLabel: e.authorLabel, ...(slug ? { communitySlug: slug } : {}),
    title: e.title, content: e.content, variables: sets, aboutSubject: e.aboutSubject,
  };
}

/** Facade `defaultRunEvents` (ENGINE §3.3): the template's events for a new run group; pass the variant's variables. */
export function defaultRunEvents(input: { readonly template: ScenarioTemplate; readonly spec: PopulationSpec; readonly variables?: WorldVars }): RunEventDraft[] {
  return scenarioTemplate(input.template).defaultEvents.map((e) => toEventDraft(e, input.spec, input.variables ?? {}));
}

/** ENGINE §6.3 step 2: `{{var}}` from the current world variables, `{{subject}}` from the spec; unknown names stay. */
export function renderEventContent(content: string, vars: WorldVars, subject: string): string {
  return content.replace(/\{\{\s*([a-z][a-zA-Z0-9_]*)\s*\}\}/g, (m: string, key: string) => (key === "subject" ? subject : vars[key] === undefined ? m : String(vars[key])));
}

/** World variables after the events of rounds ≤ round, in ordinal order, recomputed from the base (idempotent across retries). */
export function worldVarsThrough(base: WorldVars, events: readonly Pick<RunEventRecord, "ordinal" | "round" | "variables">[], round: number): WorldVars {
  return events.filter((e) => e.round <= round).toSorted((a, b) => a.ordinal - b.ordinal).reduce<WorldVars>((vars, e) => ({ ...vars, ...e.variables }), { ...base });
}

/** D51: spec and variant variables, without the ones an event of the group sets (they arrive with that event). */
export function baseWorldVars(spec: Pick<PopulationSpec, "worldVariables">, variant: WorldVars, events: readonly Pick<RunEventRecord, "variables">[]): WorldVars {
  const later = new Set(events.flatMap((e) => Object.keys(e.variables)));
  return Object.fromEntries(Object.entries({ ...spec.worldVariables, ...variant }).filter(([k]) => !later.has(k)));
}

export const runBaseVars = (scope: RunScope, events: readonly RunEventRecord[]): WorldVars => baseWorldVars(scope.spec, scope.group.variant.variables, events);

function eventPostRow(scope: RunScope, e: RunEventRecord, vars: WorldVars, round: number): NewPostRecord {
  const max = e.platform === "feed" ? TURN.feedMaxChars : TURN.forumMaxChars;
  const content = truncateAtWord(renderEventContent(e.content, vars, scope.spec.subject.name), max, TURN.cutWindow);
  return {
    worldId: scope.world.id, runId: scope.run.id, round, seq: eventPostSeq(round, e.ordinal), simMinute: e.simMinute, platform: e.platform, kind: "event",
    communitySlug: e.platform === "forum" ? e.communitySlug : null, authorAgentId: e.authorAgentId, authorLabel: e.authorLabel, authorSegmentId: null, runEventId: e.id, content,
    sentiment: e.sentiment, topics: [], mentionsSubject: e.aboutSubject, brandMentions: brandMentionsOf({ content, topics: [], mentionsSubject: e.aboutSubject, competitors: scope.spec.competitors }),
    authorIntent: null, title: e.platform === "forum" ? truncateAtWord(e.title, TURN.maxTitleChars, TURN.cutWindow) : null,
  };
}

/** ENGINE §6.3 steps 1–4 for round r: merge variables in ordinal order, render, one post per event, `event.applied`. */
export function applyRoundEvents(scope: RunScope, events: readonly RunEventRecord[], round: number): { posts: NewPostRecord[]; worldVars: WorldVars; applied: DomainEvent[] } {
  const due = events.filter((x) => x.round === round).toSorted((a, b) => a.ordinal - b.ordinal);
  const steps = due.reduce<{ vars: WorldVars; posts: NewPostRecord[] }>((acc, e) => {
    const vars = { ...acc.vars, ...e.variables };
    return { vars, posts: [...acc.posts, eventPostRow(scope, e, vars, round)] };
  }, { vars: worldVarsThrough(runBaseVars(scope, events), events, round - 1), posts: [] });
  const applied = due.map((e) => domainEvent("info", "event.applied", `${e.title} (${simLabel(e.simMinute)})`, { ordinal: e.ordinal, title: e.title, variables: e.variables }));
  return { posts: steps.posts, worldVars: steps.vars, applied };
}

/** D12: the round-r row starts as round r − 1 carried forward; turns and settle fill the rest. */
export function provisionalState(prev: AgentStateRecord, round: number, flags: { readonly active: boolean; readonly exposed: boolean }): NewAgentStateRecord {
  return {
    runId: prev.runId, agentId: prev.agentId, round, awareness: prev.awareness, sentiment: prev.sentiment, intent: prev.intent, confidence: prev.confidence, stanceText: prev.stanceText,
    aware: prev.aware, shadowAwareness: prev.shadowAwareness, shadowSentiment: prev.shadowSentiment, shadowIntent: prev.shadowIntent, active: flags.active, exposed: flags.exposed,
    lastActiveRound: prev.lastActiveRound, activeTurns: prev.activeTurns, evidence: null, llmAwareness: null, llmSentiment: null, llmIntent: null, fjSentiment: null, fjIntent: null,
    turnStatus: null, innerThought: null, memoryNote: null, memorySummary: null,
  };
}

function exposuresFor(scope: RunScope, history: RoundHistory, round: number, clock: RankClock): NewExposureRecord[] {
  const visible: PostRecord[] = [...history.seedPosts, ...history.runPosts.filter((p) => p.round < round || p.kind === "event")];
  const look = { agents: scope.agentById, counts: countsThrough(history, round - 1), events: new Map(history.events.map((e) => [e.id, e])) };
  const candidates = visible.map((p) => toCandidate(p, look));
  const authorOf = new Map(visible.map((p) => [p.id, p.authorAgentId]));
  const interactions = interactionMap({ posts: history.runPosts.filter((p) => p.round < round), reactions: history.reactions, authorOf });
  const follows = groupBy(history.follows, (f) => f.followerId);
  const seen = groupBy(history.exposures, (e) => e.agentId);
  return scope.agents.map((a) => {
    const viewer = buildViewer(a, { follows: new Set((follows.get(a.id) ?? []).map((f) => f.followeeId)), interactedWith: interactions.get(a.id) ?? new Set(), exposures: seen.get(a.id) ?? [] });
    return exposureRow({ runId: scope.run.id, round, agentId: a.id, exposure: buildExposure(viewer, candidates, clock) });
  });
}

function activationFor(scope: RunScope, history: RoundHistory, round: number, window: RoundWindow) {
  const earlier = history.runPosts.filter((p) => p.round < round);
  const authorOf = new Map([...history.seedPosts, ...earlier].map((p) => [p.id, p.authorAgentId]));
  const lastActive = new Map(scope.agents.map((a) => [a.id, history.prevStates.get(a.id)?.lastActiveRound ?? 0]));
  const mentioned = mentionedAgents({ posts: earlier, agents: scope.agents, lastActive, authorOf });
  return selectActiveAgents({
    runSeed: scope.run.seed, round, hours: window.hours, cap: scope.run.config.maxActivePerRound,
    agents: scope.agents.map((a) => ({ index: a.index, activityTier: a.activityTier, isActor: a.actorRole !== null, lastActiveRound: lastActive.get(a.id) ?? 0, mentioned: mentioned.has(a.id) })),
  });
}

/** Step round-RR-events: reset (D11), events, exposures for every agent (§8), activation (§7), provisional states (D12). */
export const roundEventsStep: EngineStep<{ runId: string; round: number } & DispatchFence, { stop: "cancelled" | null; batches: number; active: number }> = async (ctx, { runId, round, dispatchCount }) => {
  const scope = await loadRunScope(ctx, runId);
  if (isStopped(scope.run, dispatchCount)) return stepResult({ stop: "cancelled", batches: 0, active: 0 });
  const window = must(scope.windows[round - 1], `Round ${round}`);
  const reset = await ctx.repos.transaction(async (tx) => !(await supersededInTx(tx, runId, dispatchCount)) && (await tx.runRounds.reset(runId, round), true));
  if (!reset) return stepResult({ stop: "cancelled", batches: 0, active: 0 });
  const applied = applyRoundEvents(scope, await ctx.repos.runEvents.listByGroup(scope.group.id), round);
  await ctx.repos.posts.upsertMany(applied.posts);
  const history = await loadRoundHistory(ctx, scope, round);
  const exposures = exposuresFor(scope, history, round, { nowMinute: window.startMinute, halfLifeHours: ctx.limits.feedHalfLifeHours });
  const activation = activationFor(scope, history, round, window);
  const selected = new Set(activation.selected);
  const states = scope.agents.map((a, i) => provisionalState(must(history.prevStates.get(a.id), `State of agent ${a.index}`), round, {
    active: selected.has(a.index), exposed: (exposures[i]?.postIds?.length ?? 0) + (exposures[i]?.threadIds?.length ?? 0) > 0,
  }));
  const written = await ctx.repos.transaction(async (tx) => {
    if (await supersededInTx(tx, runId, dispatchCount)) return false;
    await tx.posts.upsertExposures(exposures);
    await tx.agentStates.upsertMany(states);
    await tx.runs.updateState(runId, { worldVars: applied.worldVars });
    await tx.runRounds.update(runId, round, { status: "running", activeCount: selected.size, plannedBatches: activation.batches.length, completedBatches: 0, llmCalls: 0, costUsd: 0, startedAt: ctx.clock.now() });
    return true;
  });
  if (!written) return stepResult({ stop: "cancelled", batches: 0, active: 0 });
  return stepResult({ stop: null, batches: activation.batches.length, active: selected.size }, applied.applied, {
    phase: "events", round, totalRounds: scope.run.totalRounds, batch: 0, totalBatches: activation.batches.length, activeAgents: selected.size, simLabel: simLabel(window.startMinute),
    message: `Round ${round} of ${scope.run.totalRounds}`,
  });
};
