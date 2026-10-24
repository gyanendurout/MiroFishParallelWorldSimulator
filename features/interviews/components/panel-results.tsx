"use client";

import { DownloadIcon, PencilIcon, TableIcon } from "lucide-react";
import { useId, useState } from "react";

import { EvidenceBadge } from "@/components/shared/evidence-badge";
import { notify } from "@/components/shared/notify";
import { SegmentedControl } from "@/components/shared/segmented-control";
import { StatusPill, pillForPanelStatus } from "@/components/shared/status-pill";
import { downloadCsv } from "@/components/shared/table-export";
import { Button } from "@/components/ui/button";
import { formatUsd } from "@/lib/utils/format";

import type { PanelAnswerRecord, PanelInterviewDto, PickerAgentDto, SegmentInfoDto } from "../contract-stub";
import {
  RESPONSE_COLUMNS,
  responseRows,
  SUMMARY_COLUMNS,
  summaryRows,
  type ResultScope,
} from "../results-model";
import { QuestionResultView } from "./question-result";
import { ResponsesTable } from "./responses-table";

const METHOD_NOTE = "Agents answer in words first; each answer is then mapped to the scale.";

type PanelResultsProps = Readonly<{
  panel: PanelInterviewDto;
  segments: readonly SegmentInfoDto[];
  agents: readonly PickerAgentDto[];
  testedPrice?: number;
  onEdit: () => void;
}>;

/** R28 `include=answers`; fixtures and the real route both put the records on the panel when asked. */
async function fetchAnswers(panelId: string): Promise<readonly PanelAnswerRecord[] | null> {
  try {
    const response = await fetch(`/api/interviews/${panelId}?include=answers`, { cache: "no-store" });
    const body = (await response.json()) as { ok?: boolean; data?: { interview?: { answers?: PanelAnswerRecord[] } } };
    return body.ok ? (body.data?.interview?.answers ?? null) : null;
  } catch {
    return null;
  }
}

function useAnswers(panel: PanelInterviewDto) {
  const [answers, setAnswers] = useState<readonly PanelAnswerRecord[] | null>(panel.answers ?? null);
  const [loading, setLoading] = useState(false);
  const load = async (): Promise<readonly PanelAnswerRecord[] | null> => {
    if (answers) return answers;
    setLoading(true);
    const fetched = await fetchAnswers(panel.id);
    setLoading(false);
    if (fetched) setAnswers(fetched);
    else notify.error("The responses couldn’t be loaded. Try again in a moment.");
    return fetched;
  };
  return { answers, loading, load };
}

/** UI §6.6 results: header, scope switch, one result per question, exports; "Edit and rerun" reopens the builder. */
export function PanelResults({ panel, segments, agents, testedPrice, onEdit }: PanelResultsProps) {
  const [scope, setScope] = useState<ResultScope>("all");
  const [showResponses, setShowResponses] = useState(false);
  const { answers, loading, load } = useAnswers(panel);
  const scopeName = useId();
  const results = panel.results;
  const questions = panel.panel.questions;
  const source = `Panel · Replica ${panel.replicaIndex + 1} · ${panel.title}`;
  const rowsOf = (records: readonly PanelAnswerRecord[]) =>
    responseRows(records, questions, segments, (index) => agents.find((agent) => agent.index === index)?.name ?? `Agent ${index + 1}`);
  const exportResponses = async () => {
    const records = await load();
    if (records) downloadCsv("panel-responses.csv", RESPONSE_COLUMNS, rowsOf(records));
  };
  const toggleResponses = async () => {
    if (showResponses) return setShowResponses(false);
    if (await load()) setShowResponses(true);
  };
  if (!results) return null;
  return (
    <section aria-label="Panel results" className="flex min-w-0 flex-col gap-6">
      <header className="flex flex-col gap-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-serif text-display-sm">{panel.title}</h2>
          <StatusPill status={pillForPanelStatus(panel.status)} />
          <EvidenceBadge compact />
        </div>
        <p className="readout text-sm text-muted-foreground">
          n = {panel.progress.total} · Replica {panel.replicaIndex + 1}
          {panel.estimateUsd === undefined ? "" : ` · ≈ ${formatUsd(panel.estimateUsd)}`}
        </p>
        <p className="max-w-[60ch] text-sm text-ink-2">{METHOD_NOTE}</p>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl<ResultScope>
            label="Group results by"
            name={scopeName}
            value={scope}
            onChange={setScope}
            options={[{ value: "all", label: "All agents" }, { value: "segment", label: "By segment" }]}
          />
          <Button variant="secondary" icon={<PencilIcon aria-hidden />} onClick={onEdit}>Edit and rerun</Button>
          <Button
            variant="ghost"
            icon={<DownloadIcon aria-hidden />}
            onClick={() => downloadCsv("panel-summary.csv", SUMMARY_COLUMNS, summaryRows(results.questions, questions, segments))}
          >
            Summary CSV
          </Button>
          <Button variant="ghost" icon={<DownloadIcon aria-hidden />} loading={loading} onClick={() => void exportResponses()}>
            Responses CSV
          </Button>
        </div>
      </header>
      <div className="flex flex-col gap-6">
        {questions.map((question, index) => (
          <QuestionResultView
            key={question.id}
            number={index + 1}
            question={question}
            results={results}
            scope={scope}
            segments={segments}
            source={source}
            testedPrice={testedPrice}
          />
        ))}
      </div>
      <div className="flex flex-col gap-3">
        <Button variant="secondary" className="self-start" icon={<TableIcon aria-hidden />} aria-expanded={showResponses} loading={loading} onClick={() => void toggleResponses()}>
          {showResponses ? "Hide responses" : "Show responses"}
        </Button>
        {showResponses && answers ? <ResponsesTable rows={rowsOf(answers)} /> : null}
      </div>
    </section>
  );
}
