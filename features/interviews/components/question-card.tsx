"use client";

import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { questionProblem, type QuestionDraft } from "../panel-model";
import { PriceLadderField } from "./price-ladder-field";
import { TYPE_LABEL } from "./starter-sets";

const MAX_OPTIONS = 8;
const MIN_OPTIONS = 2;
const MIN_ANCHORS = 2;
const MAX_ANCHORS = 7;
const MAX_LABEL_CHARS = 80;

type QuestionCardProps = Readonly<{
  number: number;
  total: number;
  question: QuestionDraft;
  /** Server-side issues for this card (R27 VALIDATION by path). */
  serverIssues: readonly string[];
  showProblem: boolean;
  onChange: (question: QuestionDraft) => void;
  onTouch: () => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
}>;

type ListFieldProps = Readonly<{
  legend: string;
  itemLabel: string;
  values: readonly string[];
  min: number;
  max: number;
  onChange: (values: readonly string[]) => void;
}>;

/** A list of short text inputs with add and remove (choice options, scale labels). */
function ListField({ legend, itemLabel, values, min, max, onChange }: ListFieldProps) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {values.map((value, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            aria-label={`${itemLabel} ${index + 1}`}
            value={value}
            maxLength={MAX_LABEL_CHARS}
            onChange={(event) => onChange(values.map((current, i) => (i === index ? event.target.value : current)))}
          />
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Remove ${itemLabel.toLowerCase()} ${index + 1}`}
            disabled={values.length <= min}
            onClick={() => onChange(values.filter((_, i) => i !== index))}
          >
            <Trash2Icon aria-hidden />
          </Button>
        </div>
      ))}
      <Button variant="ghost" size="sm" className="self-start" icon={<PlusIcon aria-hidden />} disabled={values.length >= max} onClick={() => onChange([...values, ""])}>
        Add {itemLabel.toLowerCase()}
      </Button>
    </fieldset>
  );
}

function ScaleFields({ question, onChange }: Readonly<{ question: QuestionDraft; onChange: (q: QuestionDraft) => void }>) {
  const scale = question.scale ?? { min: 1, max: 5, anchors: ["", ""] };
  const set = (patch: Partial<typeof scale>) => onChange({ ...question, scale: { ...scale, ...patch } });
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Lowest value
          <Input type="number" value={scale.min} onChange={(event) => set({ min: Number(event.target.value) })} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Highest value
          <Input type="number" value={scale.max} onChange={(event) => set({ max: Number(event.target.value) })} />
        </label>
      </div>
      <ListField legend="Scale labels, low to high" itemLabel="Label" values={scale.anchors} min={MIN_ANCHORS} max={MAX_ANCHORS} onChange={(anchors) => set({ anchors })} />
    </div>
  );
}

function TypeFields({ question, onChange }: Readonly<{ question: QuestionDraft; onChange: (q: QuestionDraft) => void }>) {
  switch (question.type) {
    case "scale":
      return <ScaleFields question={question} onChange={onChange} />;
    case "choice":
      return (
        <div className="flex flex-col gap-3">
          <ListField legend="Options" itemLabel="Option" values={question.options ?? ["", ""]} min={MIN_OPTIONS} max={MAX_OPTIONS} onChange={(options) => onChange({ ...question, options })} />
          <label className="flex min-h-8 items-center gap-2 text-sm pointer-coarse:min-h-11">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={question.choiceMode === "best_worst"}
              onChange={(event) => onChange({ ...question, choiceMode: event.target.checked ? "best_worst" : "single" })}
            />
            Ask for best and worst (MaxDiff)
          </label>
        </div>
      );
    case "price_gg":
      return <PriceLadderField prices={question.prices ?? []} onChange={(prices) => onChange({ ...question, prices })} />;
    case "price_psm":
      return (
        <label className="flex flex-col gap-1 text-sm font-medium">
          Product label
          <Input value={question.productLabel ?? ""} maxLength={MAX_LABEL_CHARS} onChange={(event) => onChange({ ...question, productLabel: event.target.value })} />
        </label>
      );
    default:
      return null;
  }
}

/** One question of the panel: prompt, the fields its type needs, Move up / Move down (no drag-only path), Remove. */
export function QuestionCard({ number, total, question, serverIssues, showProblem, onChange, onTouch, onMove, onRemove }: QuestionCardProps) {
  const promptId = useId();
  const problemId = useId();
  const local = showProblem ? questionProblem(question) : null;
  const problems = [...(local ? [local] : []), ...serverIssues];
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4" onBlur={onTouch}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="readout text-sm font-semibold">{number}</span>
        <span className="readout text-xs tracking-wide text-muted-foreground uppercase">{TYPE_LABEL[question.type]}</span>
        <span className="flex-1" />
        <Button variant="ghost" size="sm" aria-label={`Move question ${number} up`} disabled={number === 1} onClick={() => onMove(-1)}>
          <ArrowUpIcon aria-hidden />
        </Button>
        <Button variant="ghost" size="sm" aria-label={`Move question ${number} down`} disabled={number === total} onClick={() => onMove(1)}>
          <ArrowDownIcon aria-hidden />
        </Button>
        <Button variant="ghost" size="sm" aria-label={`Remove question ${number}`} onClick={onRemove}>
          <Trash2Icon aria-hidden />
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={promptId} className="text-sm font-medium">Question {number} prompt</label>
        <Textarea
          id={promptId}
          rows={2}
          value={question.text}
          aria-invalid={problems.length > 0 || undefined}
          aria-describedby={problems.length > 0 ? problemId : undefined}
          onChange={(event) => onChange({ ...question, text: event.target.value })}
        />
      </div>
      <TypeFields question={question} onChange={onChange} />
      {problems.length > 0 ? (
        <p id={problemId} role="alert" className="text-sm text-destructive">{problems.join(" ")}</p>
      ) : null}
    </li>
  );
}
