// lib/engine/agents/build.ts
import { mockSeedKey } from "@/lib/ai/mock";
import {
  buildPersonaPrompt,
  PROMPT_VERSION as PERSONA_VERSION,
  type PersonaAgentDescription,
} from "@/lib/ai/prompts/persona-batch";
import type { StructuredCallResult } from "@/lib/ai/types";
import type { NewAgentRecord, WorldRecord } from "@/lib/db/repositories";
import {
  normalizeHandle,
  normalizePersonaBatch,
  PersonaBatchLLMSchema,
  PersonaBatchSchema,
  type NamedActor,
  type PersonaBatch,
  type PersonaProfile,
  type PopulationSpec,
} from "@/lib/engine/schemas";
import { truncate } from "@/lib/engine/schemas/normalize";
import { newId } from "@/lib/utils/ids";

import { callSettings, modelLabel, stepNames } from "../calls";
import { PERSONA } from "../constants";
import { domainEvent, stepResult, type EngineContext, type EngineStep } from "../context";
import { must } from "../guards";
import {
  describeAgent,
  fallbackPersona,
  MAX_PERSONA_INTERESTS,
  MAX_STANCE_CHARS,
  mergeInterestTags,
  personaMismatches,
  stanceWords,
} from "./persona";
import { renderAgentPrefix } from "./prefix";
import { sampleWorldAgents, type SampledAgent } from "./sample";

type Written = {
  readonly name: string;
  readonly handle: string;
  readonly persona: PersonaProfile;
  readonly model: string;
};
type PersonaRun = {
  readonly written: ReadonlyMap<number, Written>;
  readonly calls: number;
  readonly fallbacks: number;
  readonly mismatches: readonly number[];
};
type Persona = PersonaBatch["personas"][number];
/** Neutral intent for actor stance wording (only the sentiment half is kept). */
const ACTOR_STANCE_INTENT = 0.5;

function chunk<T>(xs: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(xs.length / size) }, (_, i) =>
    xs.slice(i * size, (i + 1) * size),
  );
}

async function personaCall(
  ctx: EngineContext,
  world: WorldRecord,
  spec: PopulationSpec,
  group: readonly PersonaAgentDescription[],
  key: { readonly round: number; readonly index: number },
): Promise<StructuredCallResult<PersonaBatch>> {
  const prompt = buildPersonaPrompt({
    worldBrief: spec.worldBrief,
    subject: spec.subject.name,
    competitors: spec.competitors,
    agents: group,
  });
  return ctx.ai.structured({
    ...callSettings(ctx.env, "persona_batch"),
    signal: ctx.signal,
    purpose: "persona_batch",
    promptVersion: PERSONA_VERSION,
    llmSchema: PersonaBatchLLMSchema,
    schema: PersonaBatchSchema,
    normalize: (raw) =>
      normalizePersonaBatch(raw, {
        agents: group.map((d) => ({ index: d.index, fallbackInterests: d.interests })),
      }),
    fallback: () => ({ personas: [] }),
    instructions: prompt.instructions,
    prompt: prompt.prompt,
    ref: { scenarioId: world.scenarioId, refType: "world", refId: world.id, worldId: world.id },
    stepId: stepNames.agentsBatch(key.round),
    mockContext: prompt.mock,
    mockSeedKey: mockSeedKey(world.seed, "persona_batch", key.round, key.index),
  });
}

/** Model output becomes text only: name, handle and the persona profile; every number stays sampled. */
function toWritten(d: PersonaAgentDescription, p: Persona | undefined, model: string): Written {
  if (!p) return { ...fallbackPersona(d), model: "fallback" };
  const persona: PersonaProfile = {
    bio: p.bio,
    voice: p.voice,
    interests: p.interests,
    changeMyMind: p.changeMyMind,
    stanceText: p.stanceText,
  };
  return { name: p.name, handle: p.handle, persona, model };
}

/** ≤ 5 calls of 10 agents; missing indices re-requested once; still missing → fallback (ENGINE §4.3). */
async function writePersonas(
  ctx: EngineContext,
  world: WorldRecord,
  spec: PopulationSpec,
  described: readonly PersonaAgentDescription[],
  batch: number,
): Promise<PersonaRun> {
  const groups = chunk(described, PERSONA.batchSize);
  const first = await Promise.all(
    groups.map((g, i) => personaCall(ctx, world, spec, g, { round: batch, index: i })),
  );
  const firstPersonas = first.flatMap((b) => b.value.personas);
  const gotFirst = new Set(firstPersonas.map((p) => p.index));
  const missing = groups
    .map((g) => g.filter((d) => !gotFirst.has(d.index)))
    .filter((g) => g.length > 0);
  const retry = await Promise.all(
    missing.map((g, i) =>
      personaCall(ctx, world, spec, g, { round: batch, index: PERSONA.batchSize + i }),
    ),
  );
  const got = new Map<number, Persona>();
  for (const p of [...firstPersonas, ...retry.flatMap((b) => b.value.personas)])
    if (!got.has(p.index)) got.set(p.index, p);
  const model = modelLabel(ctx, "agent");
  const written = new Map(
    described.map((d): [number, Written] => [d.index, toWritten(d, got.get(d.index), model)]),
  );
  return {
    written,
    calls: groups.length + missing.length,
    fallbacks: described.filter((d) => !got.has(d.index)).length,
    mismatches: personaMismatches({ personas: [...got.values()] }, described),
  };
}

const ACTOR_TONE: Readonly<Record<string, string>> = {
  brand: "official and upbeat",
  reviewer: "detailed and candid",
};

function actorWritten(actor: NamedActor, sampled: SampledAgent, spec: PopulationSpec): Written {
  const bio = [
    `${actor.name} is the ${actor.role.replace("_", " ")} account in this community.`,
    actor.description,
    `It shares updates, reacts to news about ${spec.subject.name} and its competitors, and answers questions from players in ${spec.communities.map((c) => c.name).join(", ")}.`,
    "Its followers read it for timely information, and many of them treat its claims with healthy caution until reviewers and other players weigh in.",
  ].join(" ");
  const stance = stanceWords(
    { aware: true, sentiment: actor.stance, intent: ACTOR_STANCE_INTENT },
    spec.subject.name,
  ).replace(/ and is .*$/, "");
  return {
    name: actor.name,
    handle: normalizeHandle(actor.key, actor.name, "actor"),
    model: "spec",
    persona: {
      bio,
      voice: {
        tone: ACTOR_TONE[actor.role] ?? "measured and factual",
        verbosity: "medium",
        emoji: "rare",
        slang: [],
      },
      interests: sampled.attributes.interestTags.slice(0, MAX_PERSONA_INTERESTS),
      changeMyMind: "Clear evidence from customers, reviewers or the governing body.",
      stanceText: truncate(`Publicly ${stance}.`, MAX_STANCE_CHARS),
    },
  };
}

function agentRow(
  world: WorldRecord,
  spec: PopulationSpec,
  a: SampledAgent,
  w: Written,
): NewAgentRecord {
  const actor = a.actorRole ? spec.namedActors[a.index - world.targetSize] : undefined;
  const attributes = {
    ...a.attributes,
    interestTags: a.actorRole
      ? a.attributes.interestTags
      : mergeInterestTags(a.attributes.interestTags, w.persona.interests),
  };
  const prefix = renderAgentPrefix({
    spec,
    name: w.name,
    handle: w.handle,
    sampled: { ...a, attributes },
    persona: w.persona,
    ...(actor ? { actor } : {}),
  });
  return {
    id: newId(),
    worldId: world.id,
    index: a.index,
    segmentId: a.segmentId,
    actorRole: a.actorRole,
    name: w.name,
    handle: `${w.handle}~${a.index}`,
    activityTier: a.activityTier,
    influenceTier: a.influenceTier,
    attributes,
    persona: w.persona,
    baseline: { ...a.baseline, stanceText: w.persona.stanceText },
    systemPrompt: prefix.systemPrompt,
    systemPromptHash: prefix.systemPromptHash,
    promptTokens: prefix.promptTokens,
    seed: world.seed,
    model: w.model,
    promptVersion: PERSONA_VERSION,
  };
}

/** Indices [50(b−1), 50b) of population ∪ actors. */
function batchIndices(total: number, batch: number): number[] {
  const start = (batch - 1) * PERSONA.agentsPerStep;
  const end = Math.min(total, batch * PERSONA.agentsPerStep);
  return Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i);
}

/** Step agents-batch-NN: provisional handles `@base~index` (plan decision D8). */
export const agentsBatchStep: EngineStep<
  { worldId: string; batch: number },
  { agents: number; personaCalls: number; fallbacks: number }
> = async (ctx, { worldId, batch }) => {
  const world = must(await ctx.repos.worlds.findById(worldId), "World");
  const spec = must(world.spec, "World spec");
  const total = world.targetSize + spec.namedActors.length;
  const sampled = sampleWorldAgents({
    spec,
    n: world.targetSize,
    worldSeed: world.seed,
    indices: batchIndices(total, batch),
  });
  const population = sampled.filter((a) => a.actorRole === null).map((a) => describeAgent(a, spec));
  const run = await writePersonas(ctx, world, spec, population, batch);
  const rows = sampled.map((a) => {
    const actor = a.actorRole
      ? must(spec.namedActors[a.index - world.targetSize], `Actor ${a.index}`)
      : null;
    const written = actor
      ? actorWritten(actor, a, spec)
      : must(run.written.get(a.index), `Persona ${a.index}`);
    return agentRow(world, spec, a, written);
  });
  await ctx.repos.agents.upsertMany(rows);
  const events =
    run.mismatches.length > 0
      ? [
          domainEvent(
            "warn",
            "persona.attribute_mismatch",
            `${run.mismatches.length} personas echoed different attributes`,
            { agentIndexes: [...run.mismatches] },
          ),
        ]
      : [];
  return stepResult(
    { agents: rows.length, personaCalls: run.calls, fallbacks: run.fallbacks },
    events,
    { phase: "agents", done: batch, total: Math.ceil(total / PERSONA.agentsPerStep) },
  );
};
