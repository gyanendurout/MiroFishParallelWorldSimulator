"use client";

import { useRef, useState } from "react";

import { Callout } from "@/components/shared/callout";
import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatUsd } from "@/lib/utils/format";

import type { SegmentInfoDto } from "../page-data";
import { usePanelEstimate } from "../hooks";
import {
  appendQuestions,
  formProblem,
  issuesByQuestion,
  issuesOf,
  moveQuestion,
  panelAgents,
  sizeLine,
  toCreatePanelBody,
  type PanelSelection,
  type QuestionDraft,
  type QuestionType,
} from "../panel-model";
import { createPanelAction } from "../actions";
import { AudienceField } from "./audience-field";
import { QuestionCard } from "./question-card";
import { StarterSets } from "./starter-sets";

const TITLE_MAX = 120;
const NO_CARD = -1;

type PanelBuilderProps = Readonly<{
  runGroupId: string;
  replicaIndex: number;
  started: boolean;
  segments: readonly SegmentInfoDto[];
  initialQuestions: readonly QuestionDraft[];
  onCreated: (interviewId: string) => void;
}>;

/** UI §5.7 / §6.6: starter sets, bank modules and custom cards; the size line and the dry-run estimate before Run panel. */
export function PanelBuilder({ runGroupId, replicaIndex, started, segments, initialQuestions, onCreated }: PanelBuilderProps) {
  const [title, setTitle] = useState("");
  const [selection, setSelection] = useState<PanelSelection>({ mode: "all" });
  const [questions, setQuestions] = useState<readonly QuestionDraft[]>(initialQuestions);
  const [customType, setCustomType] = useState<QuestionType>("open");
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [serverIssues, setServerIssues] = useState<ReadonlyMap<number, readonly string[]>>(new Map());
  const [submitting, setSubmitting] = useState(false);
  // One requestId per distinct form, so a retry or double click is idempotent (R27) while an edited form is a new request.
  const attempt = useRef<{ key: string; requestId: string } | null>(null);
  const agents = panelAgents(selection, segments);
  const problem = started ? formProblem(questions, agents) : `Replica ${replicaIndex + 1} has not started yet.`;
  const form = { title, selection, questions };
  const estimate = usePanelEstimate(problem === null ? toCreatePanelBody(form, { runGroupId, replicaIndex, requestId: "estimate" }) : null);

  const edit = (next: readonly QuestionDraft[]) => {
    setQuestions(next);
    setServerIssues(new Map());
  };
  const run = async () => {
    setSubmitting(true);
    const key = JSON.stringify(form);
    if (attempt.current?.key !== key) attempt.current = { key, requestId: crypto.randomUUID() };
    const result = await createPanelAction(toCreatePanelBody(form, { runGroupId, replicaIndex, requestId: attempt.current.requestId }));
    setSubmitting(false);
    if (result.ok) {
      if (!("interview" in result.data)) return; // a dry run never reaches here
      notify.success(`Panel started · ≈ ${formatUsd(result.data.estimate.usd)}`);
      onCreated(result.data.interview.id);
      return;
    }
    const issues = issuesOf(result.error.details);
    if (issues.length > 0) setServerIssues(issuesByQuestion(issues.map((issue) => ({ ...issue }))));
    notify.error(issues.length > 0 ? "Some questions need attention." : "The panel didn’t start. Try again in a moment.");
  };
  return (
    <section aria-label="Panel builder" className="flex min-w-0 flex-col gap-5">
      <header className="flex flex-col gap-1 border-b border-border pb-3">
        <p className="readout text-sm font-semibold" aria-live="polite">PANEL · {sizeLine(agents, questions.length)}</p>
        <p className="readout text-sm text-muted-foreground" aria-live="polite">
          {estimate.kind === "ready"
            ? `Estimate ≈ ${formatUsd(estimate.estimate.usd)} · ${estimate.estimate.calls} model calls`
            : estimate.kind === "loading"
              ? "Estimating cost…"
              : estimate.kind === "error"
                ? "Cost estimate unavailable."
                : "Add questions to see the cost estimate."}
        </p>
      </header>
      <label className="flex max-w-md flex-col gap-1 text-sm font-medium">
        Panel title (optional)
        <Input value={title} maxLength={TITLE_MAX} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <AudienceField selection={selection} segments={segments} totalAgents={segments.reduce((sum, segment) => sum + segment.agents, 0)} onChange={setSelection} />
      <StarterSets questions={questions} customType={customType} onCustomType={setCustomType} onAdd={(added) => edit(appendQuestions(questions, added))} />
      {questions.length === 0 ? (
        <Callout variant="method" title="No questions yet">
          Start from a set above. Agents answer in words first; each answer is then mapped to the scale.
        </Callout>
      ) : (
        <ol aria-label="Panel questions" className="flex flex-col gap-3">
          {questions.map((question, index) => (
            <QuestionCard
              key={question.id}
              number={index + 1}
              total={questions.length}
              question={question}
              serverIssues={serverIssues.get(index) ?? []}
              showProblem={touched.has(question.id)}
              onChange={(next) => edit(questions.map((current, i) => (i === index ? next : current)))}
              onTouch={() => setTouched((current) => new Set(current).add(question.id))}
              onMove={(delta) => edit(moveQuestion(questions, index, delta))}
              onRemove={() => edit(questions.filter((_, i) => i !== index))}
            />
          ))}
        </ol>
      )}
      {(serverIssues.get(NO_CARD) ?? []).length > 0 ? (
        <p role="alert" className="text-sm text-destructive">{serverIssues.get(NO_CARD)?.join(" ")}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={problem !== null} loading={submitting} onClick={() => void run()}>
          Run panel
        </Button>
        {problem ? <p className="text-sm text-muted-foreground">{problem}</p> : null}
      </div>
    </section>
  );
}
