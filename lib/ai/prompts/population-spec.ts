// lib/ai/prompts/population-spec.ts
import type { PopulationSpecMock } from "@/lib/ai/mock";
import type { Community, EntityType, FixedSegment } from "@/lib/engine/schemas";

import { block, lines, untrusted, UNTRUSTED_RULE, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "population-spec@1";

export type PopulationPromptInput = {
  readonly question: string;
  readonly template: string;
  readonly templateGuidance: string;
  readonly subjectHint: string | null;
  readonly isPublic: boolean;
  readonly targetSize: number;
  readonly fixedSegments: readonly FixedSegment[] | null;
  readonly topEntities: readonly { name: string; type: EntityType; salience: number }[];
  readonly topFacts: readonly string[];
  /** Template default communities and the actor overlay (ENGINE §3.3–3.4): the prompt names them, the mock copies them. */
  readonly communities: readonly Community[];
  readonly actors: PopulationSpecMock["actors"];
};

const FIELD_GUIDE = [
  "Field guide (numbers in words, the schema has no bounds):",
  "- worldBrief: 150 to 300 words of public facts everyone in the world knows before the scenario starts.",
  "- subject: what stances are measured toward; isPublic is true only if it is already released and widely known.",
  "- segments: 4 to 8; id is 2-12 uppercase letters, digits or underscores; shares are fractions that sum to 1, each between 0.02 and 0.6.",
  "- ageRange: min and max ages from 16 to 90; regions: 1 to 6; incomeBand: low, lower_middle, middle, upper_middle or high.",
  "- platforms: feed and forum usage from 0 to 1; baseline: awareness 0 to 1, sentiment -1 to 1, intent 0 to 1, before any scenario event.",
  "- influencerShare 0 to 0.4; priceSensitivity 1 (indifferent) to 5 (very sensitive); interestTags: 2 to 8 lowercase slugs.",
  "- namedActors: at most 12 accounts (brand, competitor, media, reviewer, retailer, customer_service, governing_body, forum_regular, athlete); stance -1 to 1; followerShare 0 to 0.8.",
  "- communities: 3 to 6 forum spaces with lowercase slug, topicTags and segmentAffinity weights 0 to 1 per segment id.",
  "- worldVariables: key/value pairs such as price = 219.",
];

export function buildPopulationSpecPrompt(
  input: PopulationPromptInput,
): BuiltPrompt<PopulationSpecMock> {
  const system = lines(
    "You are a market-research analyst designing a synthetic population for a social simulation.",
    "Rules:",
    "- Use realistic proportions for the market described; include at least one skeptical or contrarian segment.",
    "- Baselines describe people before the scenario's events; awareness stays below 1 unless the subject is already public.",
    "- Named actors use generic names unless the seeds name them; never include private individuals.",
    `- ${UNTRUSTED_RULE}`,
    "",
    `Template guidance: ${input.templateGuidance}`,
    "",
    ...FIELD_GUIDE,
  );
  const fixed = input.fixedSegments
    ? [
        "Fixed segments (keep ids, names and shares; write communities and actors around them):",
        ...input.fixedSegments.map(
          (s) => `- ${s.id ?? "?"} · ${s.name} · ${s.share.toFixed(3)} · ${s.description}`,
        ),
      ]
    : ["Segments: design them from the seeds."];
  const prompt = lines(
    `Question: ${input.question}`,
    `Template: ${input.template}`,
    `Subject hint: ${input.subjectHint ?? "none"}`,
    `Target population size: ${input.targetSize}`,
    "",
    ...fixed,
    "",
    `Communities to start from: ${input.communities.map((c) => c.slug).join(", ")}`,
    `Named actors to include: ${input.actors.map((a) => `${a.name} (${a.role})`).join("; ")}`,
    "",
    "Top entities (name · type · salience):",
    ...input.topEntities.map((e) => `- ${e.name} · ${e.type} · ${e.salience.toFixed(2)}`),
    "",
    "Top facts:",
    ...input.topFacts.map((f, i) => untrusted("fact", `F${i + 1}`, f)),
  );
  const mock: PopulationSpecMock = {
    subjectHint: input.subjectHint,
    isPublic: input.isPublic,
    entities: input.topEntities,
    facts: input.topFacts,
    fixedSegments: input.fixedSegments,
    communities: input.communities,
    actors: input.actors,
    worldVariables: {},
  };
  return { instructions: [block(system)], prompt, mock };
}
