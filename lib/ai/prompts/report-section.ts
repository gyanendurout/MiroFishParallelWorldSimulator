// lib/ai/prompts/report-section.ts
import type { ReportSectionMock } from "@/lib/ai/mock";
import { truncate } from "@/lib/engine/schemas/normalize";

import { block, lines, untrusted, UNTRUSTED_RULE, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "report-section@1";

/** Characters of one post shown to the writer (code points); quotes must come from the shown text. */
const POST_CHARS = 600;

export type ReportSectionPromptInput = {
  readonly sectionId: string; readonly title: string; readonly brief: string; readonly question: string; readonly subject: string;
  /** Only the evidence-pack parts the section names (ENGINE §17.2 "Inputs"), pre-rendered compactly; seed- and model-derived, so untrusted. */
  readonly evidence: readonly { readonly name: string; readonly text: string }[];
  readonly chartKeys: readonly string[]; readonly posts: readonly { readonly ref: string; readonly text: string }[]; readonly narratives: readonly { readonly ref: string; readonly text: string }[];
  /** Mock only (ENGINE §19): the numbers already written as prose, quotable posts, default charts and named risks. */
  readonly mock: Omit<ReportSectionMock, "sectionId">;
};

/** Writer model (ENGINE §17.3); every simulated, seed-derived or model-written text is wrapped as untrusted (ENGINE §0.5). */
export function buildReportSectionPrompt(input: ReportSectionPromptInput): BuiltPrompt<ReportSectionMock> {
  const system = lines(
    "You write one section of a decision report about a simulated online population. Use only the evidence below; never invent numbers.",
    "Cite posts as [[P12]] and narratives as [[N3]]. A quote is an exact substring of the cited post: > \"text\" [[P12]] (use … between fragments). Unknown refs and altered quotes are removed.",
    "Markdown only (no HTML), at most 6,000 characters. Charts reference only the listed series keys. Recommendations name the section they rest on (basisSectionId).",
    UNTRUSTED_RULE,
  );
  const prompt = lines(
    `Question: ${input.question}`, `Subject: ${untrusted("fact", "subject", input.subject)}`, `Section: ${input.title}`, `Brief: ${input.brief}`, "",
    ...input.evidence.flatMap((e) => [`## ${e.name}`, untrusted("fact", e.name, e.text), ""]),
    `Chart series keys: ${input.chartKeys.join(", ") || "none"}`, "",
    "Narratives:", ...(input.narratives.length === 0 ? ["none"] : input.narratives.map((n) => untrusted("memory", n.ref, n.text))), "",
    "Posts:", ...(input.posts.length === 0 ? ["none"] : input.posts.map((p) => untrusted("post", p.ref, truncate(p.text.replace(/\s+/g, " ").trim(), POST_CHARS)))),
  );
  return { instructions: [block(system)], prompt, mock: { sectionId: input.sectionId, ...input.mock } };
}
