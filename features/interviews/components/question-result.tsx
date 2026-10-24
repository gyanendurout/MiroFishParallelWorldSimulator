"use client";

import { ChartFigure } from "@/components/charts/chart-figure";
import { DistributionFigure } from "@/components/charts/distribution-figure";
import { rankedBarsHeight, RankedBarChart } from "@/components/charts/ranked-bar-chart";
import type { RankedBar } from "@/components/charts/bars-model";
import type { TableColumn, TableRow } from "@/components/shared/table-format";
import { formatPercent } from "@/lib/utils/format";

import type { PanelQuestion, PanelResults, SegmentInfoDto } from "../contract-stub";
import {
  choiceBars,
  npsScore,
  scaleRows,
  summaryLine,
  yesNoRows,
  type ResultScope,
} from "../results-model";
import { GaborGrangerResult, PsmResult } from "./price-results";
import { YesNoBars } from "./yes-no-bars";

const FIVE_POINT = 5;
const NPS_MAX = 10;
const YES_NO_ROW_PX = 52;
const YES_NO_PAD_PX = 12;

type QuestionResultProps = Readonly<{
  number: number;
  question: PanelQuestion;
  results: PanelResults;
  scope: ResultScope;
  segments: readonly SegmentInfoDto[];
  source: string;
  testedPrice?: number;
}>;

const SHARE_COLUMNS: readonly TableColumn[] = [
  { key: "label", label: "Group" },
  { key: "share", label: "Share", numeric: true, sortKey: "share__sort" },
];

function shareTable(caption: string, bars: readonly RankedBar[]) {
  const rows: TableRow[] = bars.map((bar) => ({ label: bar.label, share: formatPercent(bar.value), share__sort: bar.value }));
  return { caption, columns: SHARE_COLUMNS, rows };
}

function ScaleResult({ question, results, scope, segments, source, number }: QuestionResultProps) {
  const result = results.questions[question.id];
  const scale = question.scale;
  if (!result || !scale) return <NoAnswers number={number} question={question} />;
  // Only the 5-point diverging chart can show one row per segment; the other charts always read All agents.
  const rows = scaleRows(result, scale, segments, scope);
  const points = scale.max - scale.min + 1;
  const base = summaryLine(result.overall);
  if (points === FIVE_POINT) {
    return (
      <DistributionFigure
        id={`fig-q-${question.id}`}
        figureLabel={`Question ${number}`}
        title={question.text}
        subtitle={base}
        source={source}
        rows={rows}
        binLabels={scale.anchors.length === FIVE_POINT ? scale.anchors : undefined}
      />
    );
  }
  const overall = scaleRows(result, scale, segments, "all")[0];
  const bars: RankedBar[] = (overall?.hist ?? []).map((value, index) => ({ id: String(scale.min + index), label: String(scale.min + index), value, tone: "single" }));
  const nps = scale.min === 0 && scale.max === NPS_MAX ? ` · NPS ${npsScore(result.overall.distribution) > 0 ? "+" : ""}${npsScore(result.overall.distribution)}` : "";
  return (
    <ChartFigure
      id={`fig-q-${question.id}`}
      figureLabel={`Question ${number}`}
      title={question.text}
      subtitle={`All agents · ${base}${nps}`}
      source={source}
      summary={`${question.text} ${base}${nps}.`}
      table={shareTable(question.text, bars)}
      csvFilename={`${question.id}.csv`}
      height={rankedBarsHeight(bars.length)}
    >
      <RankedBarChart bars={bars} unit="share" />
    </ChartFigure>
  );
}

function YesNoResult({ question, results, scope, segments, source, number }: QuestionResultProps) {
  const result = results.questions[question.id];
  if (!result) return <NoAnswers number={number} question={question} />;
  const rows = yesNoRows(result, segments, scope);
  const table = {
    caption: question.text,
    columns: [
      { key: "label", label: "Group" },
      { key: "yes", label: "Yes", numeric: true, sortKey: "yes__sort" },
      { key: "no", label: "No", numeric: true, sortKey: "no__sort" },
      { key: "n", label: "n", numeric: true },
    ] satisfies TableColumn[],
    rows: rows.map((row) => ({ label: row.label, yes: formatPercent(row.yes), yes__sort: row.yes, no: formatPercent(row.no), no__sort: row.no, n: row.n })),
  };
  const first = rows[0];
  return (
    <ChartFigure
      id={`fig-q-${question.id}`}
      figureLabel={`Question ${number}`}
      title={question.text}
      subtitle={summaryLine(result.overall)}
      source={source}
      summary={first ? `${first.label}: ${formatPercent(first.yes)} yes, ${formatPercent(first.no)} no.` : question.text}
      table={table}
      csvFilename={`${question.id}.csv`}
      height={rows.length * YES_NO_ROW_PX + YES_NO_PAD_PX}
    >
      <YesNoBars rows={rows} />
    </ChartFigure>
  );
}

function ChoiceResult({ question, results, source, number }: QuestionResultProps) {
  const result = results.questions[question.id];
  const bestWorst = question.choiceMode === "best_worst";
  const bars: RankedBar[] = bestWorst
    ? (results.maxdiff?.items ?? []).map((item) => ({ id: item.label, label: item.label, value: item.score, tone: "single" as const })).toSorted((a, b) => b.value - a.value)
    : result
      ? choiceBars(result.overall, question.options ?? [])
      : [];
  if (bars.length === 0) return <NoAnswers number={number} question={question} />;
  const top = bars[0];
  const subtitle = bestWorst ? "All agents · MaxDiff score, 0–100" : result ? `All agents · ${summaryLine(result.overall)}` : "";
  const unit = bestWorst ? "score" : "share";
  return (
    <ChartFigure
      id={`fig-q-${question.id}`}
      figureLabel={`Question ${number}`}
      title={question.text}
      subtitle={subtitle}
      source={source}
      summary={`${top?.label ?? "No option"} ranks first.`}
      table={{
        caption: question.text,
        columns: [{ key: "label", label: "Option" }, { key: "value", label: bestWorst ? "Score" : "Share", numeric: true, sortKey: "value__sort" }],
        rows: bars.map((bar) => ({ label: bar.label, value: bestWorst ? String(Math.round(bar.value)) : formatPercent(bar.value), value__sort: bar.value })),
      }}
      csvFilename={`${question.id}.csv`}
      height={rankedBarsHeight(bars.length)}
    >
      <RankedBarChart bars={bars} unit={unit} />
    </ChartFigure>
  );
}

/** Representative answers per segment, quoted in the agents’ words (PD-22: no theme bars). Text is escaped by React. */
function OpenResult({ question, results, segments, number }: QuestionResultProps) {
  const representatives = results.questions[question.id]?.representatives ?? {};
  const groups = segments.flatMap((segment) => {
    const quotes = representatives[segment.id];
    return quotes && quotes.length > 0 ? [{ segment, quotes }] : [];
  });
  return (
    <section aria-label={`Question ${number}`} className="flex flex-col gap-3 rounded-lg border border-border bg-card px-6 pt-5 pb-6 shadow-sheet">
      <p className="readout text-xs text-muted-foreground">Question {number}</p>
      <h3 className="text-lg font-semibold">{question.text}</h3>
      {groups.length === 0 ? <p className="text-muted-foreground">No representative answers yet.</p> : null}
      {groups.map(({ segment, quotes }) => (
        <div key={segment.id} className="flex flex-col gap-2">
          <p className="text-sm font-medium">{segment.name}</p>
          {quotes.map((quote) => (
            <blockquote key={`${quote.agentId}-${quote.text}`} className="border-l-2 border-world pl-4 font-serif text-prose">
              {quote.text}
              <footer className="readout mt-1 text-xs tracking-wide text-world-ink uppercase">Simulated agent</footer>
            </blockquote>
          ))}
        </div>
      ))}
    </section>
  );
}

function NoAnswers({ number, question }: Pick<QuestionResultProps, "number" | "question">) {
  return (
    <section aria-label={`Question ${number}`} className="rounded-lg border border-border bg-card p-5">
      <h3 className="text-lg font-semibold">{question.text}</h3>
      <p className="text-muted-foreground">No mapped answers for this question.</p>
    </section>
  );
}

/** One question’s result by answer type (UI §5.7); every figure has its table twin and a base line. */
export function QuestionResultView(props: QuestionResultProps) {
  switch (props.question.type) {
    case "scale":
      return <ScaleResult {...props} />;
    case "yesno":
      return <YesNoResult {...props} />;
    case "choice":
      return <ChoiceResult {...props} />;
    case "open":
      return <OpenResult {...props} />;
    case "price_psm":
      return props.results.psm ? <PsmResult psm={props.results.psm} number={props.number} question={props.question} source={props.source} testedPrice={props.testedPrice} /> : <NoAnswers number={props.number} question={props.question} />;
    case "price_gg":
      return props.results.gaborGranger ? <GaborGrangerResult gg={props.results.gaborGranger} number={props.number} question={props.question} source={props.source} testedPrice={props.testedPrice} /> : <NoAnswers number={props.number} question={props.question} />;
  }
}
