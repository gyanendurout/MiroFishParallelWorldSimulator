import { confidenceLevel } from "@/lib/utils/format";

import type { OutlineEntry } from "../report-model";

type Recommendation = Readonly<{ rank: number; text: string; expectedEffect: string; confidence: number; basisSectionId: string }>;
type RecommendationListProps = Readonly<{ items: readonly Recommendation[]; outline: readonly OutlineEntry[] }>;

/** Numbered recommendations: text, expected effect, confidence word + value, and a link to the section they rest on. */
export function RecommendationList({ items, outline }: RecommendationListProps) {
  return (
    <ol className="my-6 flex max-w-measure list-decimal flex-col gap-5 pl-6 marker:font-semibold">
      {items.map((item) => {
        const basis = outline.find((entry) => entry.sectionId === item.basisSectionId && entry.part === "section");
        return (
          <li key={item.rank} className="pl-1">
            <p className="font-serif text-prose">{item.text}</p>
            <p className="mt-1 text-sm text-ink-2">Expected effect: {item.expectedEffect}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {confidenceLevel(item.confidence)} confidence · <span className="readout">{item.confidence.toFixed(2)}</span>
              {basis ? (
                <>
                  {" · "}
                  <a href={`#${basis.anchor}`} className="text-signal-ink underline underline-offset-2">
                    Based on §{basis.number}
                  </a>
                </>
              ) : null}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
