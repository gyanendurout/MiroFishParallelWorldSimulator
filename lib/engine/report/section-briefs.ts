// lib/engine/report/section-briefs.ts — the writer's brief per section id (ENGINE §17.2 tables)
import type { ReportSectionDef } from "@/lib/engine/schemas";

const BRIEFS: Readonly<Record<string, string>> = {
  timeline: "Describe how awareness, sentiment and intent moved round by round, which events and narratives drove the turns, and quote the posts that mark them.",
  segments: "Compare the segments' final intent and sentiment, name the segments that diverge from the population and why, with quotes from their members.",
  "price-value": "Summarise price and value perception from the panels (PSM, Gabor-Granger) when present; otherwise compare intent across price variants and state \"no panel run\".",
  narratives: "Name the main narratives, objections and misinformation risks, who drives them and whether they are rising or fading, with quotes.",
  competitive: "Describe share of voice against the competitors and any competitor events, and what they did to the subject's conversation.",
  risks: "List the top risks with probability, impact, proximity, recoverability, a leading indicator and a mitigation. Include a \"Compliance and certification gate\" subsection (approval status, rule limits, production-vs-certified checks named in the evidence; \"none identified\" otherwise) and return each such item as a compliance condition, open when unresolved.",
  recommendations: "Recommend 3 to 6 ranked actions grounded in the other sections and the lifts; each names the section it rests on.",
  comparison: "Compare the variants against the baseline with their lift bands and classifications; write \"single variant\" when only A exists.",
  psm: "Read the Van Westendorp curves and the PMC, OPP, IPP and PME points, and the acceptable range.",
  "gabor-granger": "Read the demand and revenue curves, the revenue-maximising price and the arc elasticities.",
  "intent-by-price": "Compare intent across the price variants with their lift bands.",
  "price-cliffs": "Identify price points where demand or intent drops sharply.",
  "segment-splits": "Compare price reactions across segments.",
  "test-prices": "Propose 2 to 3 prices inside the acceptable range to validate in market.",
  resonance: "Describe how sentiment and intent shifted by segment after exposure to the concept.",
  claims: "Rank the claims from the MaxDiff-lite panel when present; otherwise say no claims panel was run.",
  misreadings: "Name the objections and misunderstandings, with quotes.",
  verbatims: "Quote the most telling posts verbatim, grouped by theme.",
  "variant-comparison": "Compare the concept variants against the baseline with their lift bands.",
  diagnostics: "Diagnose what holds the concept back and propose fixes, grounded in the other sections.",
  "share-of-voice": "Describe share of voice for the subject and competitors over time.",
  sentiment: "Describe sentiment shares and their trajectory.",
  complaints: "Name the main complaint and objection topics, with quotes.",
  switching: "Identify switching-intent signals in posts and intent shifts by segment.",
  cascades: "Describe the viral threads: their roots, size and depth.",
  "narratives-and-risks": "Name the main narratives and the risks they carry.",
};

/** The section's brief, or a generic one naming its inputs (new template sections never break a call). */
export function sectionBrief(def: ReportSectionDef): string {
  return BRIEFS[def.id] ?? `Write the "${def.title}" section from: ${def.inputs.join(", ")}.`;
}
