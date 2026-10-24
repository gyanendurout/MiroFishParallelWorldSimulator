// lib/engine/report/section-inputs.ts — the evidence-pack parts one section names (ENGINE §17.2 "Inputs"), rendered compactly
import type { EvidencePack, ReportSection, ReportSectionDef } from "@/lib/engine/schemas";

const fmt = (v: number | null | undefined): string => (v === null || v === undefined ? "n/a" : v.toFixed(3));
type Renderer = (pack: EvidencePack, drafts: readonly ReportSection[]) => string;
/** Characters of one draft shown to a section that reads the others (D22). */
const DRAFT_CHARS = 400;

const finals: Renderer = (pack) => pack.groups.map((g) => `${g.letter} (${g.label}): intent ${fmt(pack.finals[g.letter]?.intentMean.median)}, sentiment ${fmt(pack.finals[g.letter]?.sentimentMean.median)}, negative share ${fmt(pack.finals[g.letter]?.negShare.median)}, awareness ${fmt(pack.finals[g.letter]?.awarenessRate.median)}`).join("\n");
const lifts: Renderer = (pack) => pack.lifts.filter((l) => l.metric === "intentMean" || l.metric === "sentimentMean").map((l) => `${l.variant} ${l.metric}: ${fmt(l.median)} [${fmt(l.p10)}, ${fmt(l.p90)}] ${l.classification}`).join("\n") || "single variant";
const segmentFinals: Renderer = (pack) => Object.entries(pack.segmentFinals).flatMap(([letter, segs]) => Object.entries(segs ?? {}).map(([id, b]) => `${letter} ${id}: intent ${fmt(b.intentMean.median)}, sentiment ${fmt(b.sentimentMean.median)}, negative ${fmt(b.negShare.median)}`)).join("\n") || "no segment data";
const seriesWhere = (pattern: RegExp): Renderer => (pack) => Object.entries(pack.series).filter(([k]) => pattern.test(k)).map(([k, s]) => `${k}: ${s.points.map((p) => fmt(p.median)).join(" → ")}`).join("\n") || "no series";
const events: Renderer = (pack) => pack.groups.flatMap((g) => g.events.map((e) => `${g.letter} ${e.simLabel}: ${e.title} (${e.authorKind})`)).join("\n") || "no events";
const narratives: Renderer = (pack) => pack.narratives.map((n) => `${n.ref} ${n.kind} ${n.letter} round ${n.round}: ${n.title} (${n.stance}, ${n.momentum}, share ${fmt(n.share)})`).join("\n") || "no narratives";
const panels: Renderer = (pack) => pack.panels.map((p) => `${p.ref} ${p.title}: n = ${p.n}, questions ${p.questions.map((q) => `${q.id} (${q.type})`).join(", ") || "none"}`).join("\n") || "no panel run";
const drafts: Renderer = (_pack, ds) => ds.filter((d) => d.status === "ok" && d.bodyMd !== "").map((d) => `${d.id}: ${d.bodyMd.slice(0, DRAFT_CHARS)}`).join("\n") || "no drafts";
const facts: Renderer = (pack) => pack.facts.map((f) => `${f.ref}: ${f.statement}`).join("\n") || "no facts";
const cascades: Renderer = (pack) => pack.cascades.map((c) => `${c.letter} ${c.rootRef}: size ${c.size}, depth ${c.depth}, breadth ${c.breadth}`).join("\n") || "no cascades";
const verdictInputs: Renderer = (pack) => {
  const v = pack.verdictInputs;
  return v ? `evaluated ${v.evaluatedLetter}, replicas ${v.replicas}, red segments ${v.redSegments.join(", ") || "none"}, good segments ${v.goodSegments.join(", ") || "none"}, rising negative ${v.risingNegative ? "yes" : "no"}` : "no verdict";
};

const RENDERERS: Readonly<Record<string, Renderer>> = {
  finals, lifts, segmentFinals, segmentSeries: seriesWhere(/^[A-D]:(intentMean|sentimentMean):[^:]+$/), series: seriesWhere(/^[A-D]:(intentMean|sentimentMean|negShare|awarenessRate)$/),
  negShareSeries: seriesWhere(/^[A-D]:negShare$/), shareOfVoice: seriesWhere(/^[A-D]:sov:/), events, narratives, panels, sectionDrafts: drafts, facts, cascades, verdictInputs,
};

/** Names without a renderer (posts, topPosts …: posts travel separately) contribute nothing, so new template inputs never break a call. */
export function sectionEvidence(def: ReportSectionDef, pack: EvidencePack, drafts: readonly ReportSection[]): { name: string; text: string }[] {
  return def.inputs.flatMap((name) => {
    const render = RENDERERS[name];
    return render ? [{ name, text: render(pack, drafts) }] : [];
  });
}

/** Input names that ask for many posts (otherwise the 12 most engaged are enough context). */
export const POST_HEAVY_INPUTS: ReadonlySet<string> = new Set(["posts", "topPosts", "postsBySegment"]);
