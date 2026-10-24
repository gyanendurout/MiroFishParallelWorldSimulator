// lib/ai/prompts/persona-batch.ts
import type { PersonaBatchMock } from "@/lib/ai/mock";

import { block, lines, UNTRUSTED_RULE, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "persona@1";

/** Everything the writer learns about one agent, in words (ENGINE §4.3), plus the numbers only the mock reads. */
export type PersonaAgentDescription = {
  readonly index: number;
  readonly age: number;
  readonly segmentId: string;
  readonly segmentName: string;
  readonly segmentDescription: string;
  readonly region: string;
  readonly incomeBand: string;
  readonly experience: string;
  readonly activity: string;
  readonly influence: string;
  readonly openness: "low" | "mid" | "high";
  readonly conscientiousness: "low" | "mid" | "high";
  readonly extraversion: "low" | "mid" | "high";
  readonly agreeableness: "low" | "mid" | "high";
  readonly neuroticism: "low" | "mid" | "high";
  readonly persuadability: string;
  readonly priceWords: string;
  readonly platforms: string;
  readonly communities: readonly string[];
  readonly interests: readonly string[];
  readonly stance: string;
  readonly aware: boolean;
  /** Never printed in the prompt; PersonaBatchMock reads them (lib/ai/mock/contexts.ts). */
  readonly numbers: {
    readonly extraversion: number;
    readonly agreeableness: number;
    readonly baselineSentiment: number;
  };
};

const describe = (a: PersonaAgentDescription): string =>
  `- Agent ${a.index}: ${a.age}, ${a.region}, income ${a.incomeBand.replace("_", " ")}, ${a.experience} player; segment ${a.segmentId} "${a.segmentName}" (${a.segmentDescription}). ` +
  `Activity: ${a.activity}; ${a.influence}. Openness ${a.openness}, conscientiousness ${a.conscientiousness}, extraversion ${a.extraversion}, agreeableness ${a.agreeableness}, neuroticism ${a.neuroticism}; ${a.persuadability}; ${a.priceWords}. ` +
  `Uses ${a.platforms}; communities ${a.communities.join(", ")}; interests ${a.interests.join(", ")}. Starting stance: ${a.stance}.`;

const mockAgent = (a: PersonaAgentDescription): PersonaBatchMock["agents"][number] => ({
  index: a.index,
  age: a.age,
  segmentId: a.segmentId,
  segmentName: a.segmentName,
  segmentDescription: a.segmentDescription,
  region: a.region,
  interests: a.interests,
  extraversion: a.numbers.extraversion,
  agreeableness: a.numbers.agreeableness,
  aware: a.aware,
  baselineSentiment: a.numbers.baselineSentiment,
});

export function buildPersonaPrompt(input: {
  readonly worldBrief: string;
  readonly subject: string;
  readonly competitors: readonly string[];
  readonly agents: readonly PersonaAgentDescription[];
}): BuiltPrompt<PersonaBatchMock> {
  const system = lines(
    "You write short persona profiles for members of a simulated online community. The facts about each person are fixed; you write only names and words.",
    "Rules:",
    "- Names are plausible for the region and diverse across the batch; no real public figures unless the world brief names them.",
    "- bio: 40 to 90 words, third person. voice: tone (a few words), verbosity (terse, medium or chatty), emoji (none, rare or frequent), up to 5 slang words.",
    "- interests: 3 to 6 short phrases. changeMyMind: what would change this person's mind, at most 30 words.",
    "- stanceText: at most 40 words, consistent with the starting stance; never state numbers.",
    "- echo the agent's age and segment id exactly as given; handle is a short username without spaces.",
    `- ${UNTRUSTED_RULE}`,
    "Output: JSON { personas: [...] } with one persona per agent index listed.",
  );
  const prompt = lines(
    `World brief: ${input.worldBrief}`,
    `Subject: ${input.subject}`,
    `Competitors: ${input.competitors.join(", ") || "none named"}`,
    "",
    "Agents:",
    ...input.agents.map(describe),
  );
  return {
    instructions: [block(system)],
    prompt,
    mock: { subjectName: input.subject, agents: input.agents.map(mockAgent) },
  };
}
