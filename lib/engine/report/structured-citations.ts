// lib/engine/report/structured-citations.ts — ENGINE §17.6 rules 2–3 for a section's short writer fields (risks, recommendations, compliance, charts)
import type { EvidencePack, ReportSection } from "@/lib/engine/schemas";

import { validateCitations, type CitablePost, type DroppedCitation } from "./citations";
import { MARKER } from "./citation-units";

type Checker = (text: string, fallback: string) => string;

/** A field keeps its validated text; when validation removes all of it, the field keeps its text without markers (unattributed). */
function fieldChecker(posts: readonly CitablePost[], pack: EvidencePack, dropped: DroppedCitation[]): Checker {
  return (text, fallback) => {
    if (!text.includes("[[") && !/["“”«»]/.test(text)) return text;
    const v = validateCitations(text, posts, pack.narratives);
    dropped.push(...v.dropped);
    if (v.bodyMd !== "") return v.bodyMd;
    const bare = text.replace(MARKER, "").replace(/\s+/g, " ").trim();
    return bare === "" ? fallback : bare;
  };
}

/** Risks, recommendations, compliance conditions and chart titles / captions go through the same citation check as the body. */
export function checkStructuredFields(s: ReportSection, posts: readonly CitablePost[], pack: EvidencePack): { readonly section: ReportSection; readonly dropped: readonly DroppedCitation[] } {
  const dropped: DroppedCitation[] = [];
  const check = fieldChecker(posts, pack, dropped);
  const section: ReportSection = {
    ...s,
    charts: s.charts.map((c) => ({ ...c, title: check(c.title, c.id), caption: check(c.caption, "") })),
    ...(s.risks ? { risks: s.risks.map((r) => ({ ...r, title: check(r.title, "Risk"), description: check(r.description, ""), leadingIndicator: check(r.leadingIndicator, ""), mitigation: check(r.mitigation, "") })) } : {}),
    ...(s.recommendations ? { recommendations: s.recommendations.map((r) => ({ ...r, text: check(r.text, "See the section text"), expectedEffect: check(r.expectedEffect, "") })) } : {}),
    ...(s.complianceConditions ? { complianceConditions: s.complianceConditions.map((c) => ({ ...c, text: check(c.text, "Compliance condition") })) } : {}),
  };
  return { section, dropped };
}
