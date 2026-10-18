import type { NarrativeSetLLM } from "@/lib/engine/schemas/narrative";
import {
  VERDICT_LABELS,
  type ReportSectionDraftLLM,
  type ReportSummaryLLM,
} from "@/lib/engine/schemas/report";

import type { NarrativesMock, ReportSectionMock, ReportSummaryMock } from "../contexts";

type Post = NarrativesMock["posts"][number];
type Tone = "positive" | "negative" | "neutral";
const toneOf = (sentiment: number): Tone =>
  sentiment > 0.1 ? "positive" : sentiment < -0.1 ? "negative" : "neutral";
/** Tie-breaker in UTF-16 code-unit order: unlike localeCompare it never depends on the runtime's ICU locale. */
const byCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Narrative groups are keyed `<tone>:<topic>`, the key the engine passes back as previousGroupSizes. */
export function narrativeGroups(
  posts: readonly Post[],
): Array<{ key: string; tone: Tone; topic: string; posts: Post[] }> {
  const groups = posts.reduce<Map<string, Post[]>>((map, post) => {
    const key = `${toneOf(post.sentiment)}:${post.topics[0] ?? "general"}`;
    return map.set(key, [...(map.get(key) ?? []), post]);
  }, new Map());
  return [...groups]
    .map(([key, members]) => {
      const [tone = "neutral", topic = "general"] = key.split(":");
      return { key, tone: tone as Tone, topic, posts: members };
    })
    .toSorted((a, b) => b.posts.length - a.posts.length || byCodeUnits(a.key, b.key));
}

function topSegments(posts: readonly Post[]): string[] {
  const counts = posts.reduce<Map<string, number>>(
    (map, p) => (p.segmentId ? map.set(p.segmentId, (map.get(p.segmentId) ?? 0) + 1) : map),
    new Map(),
  );
  return [...counts]
    .toSorted((a, b) => b[1] - a[1] || byCodeUnits(a[0], b[0]))
    .slice(0, 2)
    .map(([id]) => id);
}

const mostEngaged = (posts: readonly Post[]): string[] =>
  posts
    .toSorted((a, b) => b.engagement - a.engagement || byCodeUnits(a.ref, b.ref))
    .slice(0, 3)
    .map((p) => p.ref);

/** ENGINE.md section 19 `narratives`. */
export function mockNarratives(ctx: NarrativesMock): NarrativeSetLLM {
  const groups = narrativeGroups(ctx.posts).slice(0, 5);
  const narratives = groups.map((g) => {
    const previous = ctx.previousGroupSizes[g.key] ?? 0;
    const growth = previous === 0 ? Number.POSITIVE_INFINITY : g.posts.length / previous;
    return {
      title: `${g.topic} - ${g.tone}`,
      summary: `${g.posts.length} posts share a ${g.tone} view on ${g.topic}.`,
      stance: g.tone,
      segmentsDriving: topSegments(g.posts),
      representativePostRefs: mostEngaged(g.posts),
      momentum:
        growth > 1.2
          ? ("rising" as const)
          : growth < 0.8
            ? ("fading" as const)
            : ("steady" as const),
      shareOfPosts: ctx.posts.length === 0 ? 0 : g.posts.length / ctx.posts.length,
    };
  });
  const negative = ctx.posts.filter((p) => p.sentiment < -0.1);
  const durability = groups.slice(0, 3).some((g) => g.topic === "durability");
  const riskTitle = ctx.negShare > 0.3 ? "Price backlash" : durability ? "Durability doubts" : null;
  const risks =
    riskTitle && negative.length > 0
      ? [
          {
            title: riskTitle,
            summary: `${negative.length} negative posts in this window.`,
            stance: "negative" as const,
            segmentsDriving: topSegments(negative),
            representativePostRefs: mostEngaged(negative),
            momentum: "rising" as const,
            shareOfPosts: negative.length / ctx.posts.length,
            probability: "medium" as const,
            impact: "high" as const,
            proximity: "near" as const,
            recoverability: "moderate" as const,
            leadingIndicator: "Share of negative posts",
            mitigation: "Clarify pricing and value",
          },
        ]
      : [];
  return { narratives, risks };
}

/** A verbatim prefix of at most 160 characters cut at a word boundary, so citations always validate. */
export function quotable(content: string, max = 160): string {
  if (content.length <= max) return content;
  const cut = content.lastIndexOf(" ", max);
  return content.slice(0, cut > 0 ? cut : max);
}

/** ENGINE.md section 19 `report_section`: pack numbers in prose plus two verbatim quotes. */
export function mockReportSection(ctx: ReportSectionMock): ReportSectionDraftLLM {
  const quotes = ctx.quotes.slice(0, 2).map((q) => ({ ref: q.ref, quote: quotable(q.content) }));
  const quoted = quotes.map((q) => `> "${q.quote}" [[${q.ref}]]`);
  return {
    bodyMd: [...ctx.paragraphs, ...quoted].join("\n\n"),
    charts: [...ctx.charts],
    evidence: quotes,
    risks: [...ctx.risks],
    recommendations: ctx.recommendations.map((text) => ({
      text,
      expectedEffect: "Directional improvement in intent",
      confidence: 0.5,
      basisSectionId: ctx.sectionId,
    })),
    complianceConditions: ctx.complianceConditions.map((c) => ({ ...c })),
  };
}

export const HUMAN_VALIDATION_CONDITION =
  "Validate with a human panel (150-300 per key segment) and an in-market test of 2-3 prices inside the acceptable range before committing";

/** ENGINE.md section 19 `report_summary`: title "<subject>: <verdict or bottom line> (<baseline>)". */
export function mockReportSummary(ctx: ReportSummaryMock): ReportSummaryLLM {
  const headline = ctx.ruleVerdict
    ? VERDICT_LABELS[ctx.ruleVerdict]
    : (ctx.bottomLine ?? "Directional result");
  return {
    title: `${ctx.subjectName}: ${headline} (${ctx.baselineLabel})`,
    executiveSummaryMd: `Mock summary of ${ctx.sectionTitles.length} sections: ${ctx.sectionTitles.join(", ")}.`,
    bottomLine: ctx.ruleVerdict
      ? null
      : {
          text: ctx.bottomLine ?? "Directional result; validate with real buyers.",
          confidence: 0.5,
        },
    predictions: ctx.predictions.map((p) => ({
      ...p,
      basis: "Mock basis: median of the usable replicas.",
    })),
    verdict: ctx.ruleVerdict
      ? {
          value: ctx.ruleVerdict,
          overrideReason: null,
          conditions: [
            {
              text: HUMAN_VALIDATION_CONDITION,
              kind: "human_validation",
              owner: null,
              evidenceRefs: [],
            },
          ],
          whatWouldChangeOurMind: [
            "A human panel contradicting the simulated intent",
            "Competitor prices below the tested range",
          ],
        }
      : null,
  };
}
