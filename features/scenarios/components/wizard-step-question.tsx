"use client";

import { CircleAlertIcon } from "lucide-react";
import { useId, useState, type Dispatch, type Ref } from "react";

import { Textarea } from "@/components/ui/textarea";

import type { TemplateCardModel } from "../template-model";
import { QUESTION_MAX, questionError, type WizardAction, type WizardState } from "../wizard-model";
import { TemplateCard } from "./template-card";

type QuestionStepProps = Readonly<{
  headingRef: Ref<HTMLHeadingElement>;
  state: WizardState;
  dispatch: Dispatch<WizardAction>;
  templates: readonly TemplateCardModel[];
  examples: readonly string[];
  /** After a world exists the question and template can no longer change (R4 locked_after_world). */
  locked: boolean;
}>;

type QuestionFieldProps = Pick<QuestionStepProps, "state" | "dispatch" | "examples" | "locked">;

function QuestionField({ state, dispatch, examples, locked }: QuestionFieldProps) {
  const fieldId = useId();
  const helpId = useId();
  const errorId = useId();
  const [touched, setTouched] = useState(false);
  const error = touched ? questionError(state.question) : null;
  const length = state.question.trim().length;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={fieldId} className="text-md font-semibold">
        What do you want to find out?
      </label>
      <Textarea
        id={fieldId}
        value={state.question}
        rows={3}
        maxLength={QUESTION_MAX + 50}
        readOnly={locked}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${helpId} ${errorId}` : helpId}
        onBlur={() => setTouched(true)}
        onChange={(event) => dispatch({ type: "question", value: event.target.value })}
        className="min-h-28 font-serif text-lead"
        placeholder="How will … react to … ?"
      />
      <p id={helpId} className="readout text-xs text-muted-foreground">
        20–300 characters · {length}/{QUESTION_MAX}
        {locked ? " · locked: a world was built from this question" : ""}
      </p>
      {error ? (
        <p id={errorId} className="flex items-center gap-1.5 text-sm text-destructive">
          <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
          {error}
        </p>
      ) : null}
      {examples.length && !locked ? (
        <ExampleChips
          examples={examples}
          onPick={(value) => dispatch({ type: "question", value })}
        />
      ) : null}
    </div>
  );
}

type ChipsProps = Readonly<{ examples: readonly string[]; onPick: (example: string) => void }>;

/** "Try: …" chips that fill the question with one of the worked examples. */
function ExampleChips({ examples, onPick }: ChipsProps) {
  return (
    <ul aria-label="Example questions" className="flex flex-wrap gap-2 pt-1">
      {examples.map((example) => (
        <li key={example}>
          <button
            type="button"
            onClick={() => onPick(example)}
            className="min-h-8 rounded-full border border-border bg-card px-3 py-1 text-left text-sm text-ink-2 transition-colors duration-(--dur-2) hover:border-border-strong hover:text-foreground pointer-coarse:min-h-11"
          >
            <span className="text-muted-foreground">Try: </span>
            <span className="font-serif italic">“{example}”</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** UI §6.2 step 1: serif question field with live count and blur-time error, example chips, 7 template radio cards. */
export function WizardStepQuestion(props: QuestionStepProps) {
  const { headingRef, state, dispatch, templates, locked } = props;
  const templateLabelId = useId();
  return (
    <section aria-labelledby="wizard-step-title" className="flex flex-col gap-8">
      <h2
        id="wizard-step-title"
        ref={headingRef}
        tabIndex={-1}
        className="font-serif text-display-sm"
      >
        Question &amp; template
      </h2>
      <QuestionField state={state} dispatch={dispatch} examples={props.examples} locked={locked} />
      <div className="flex flex-col gap-3">
        <p id={templateLabelId} className="kicker">
          Template
        </p>
        <div
          role="radiogroup"
          aria-labelledby={templateLabelId}
          aria-disabled={locked || undefined}
          className="grid gap-4 md:grid-cols-2"
        >
          {templates.map((template) => (
            <TemplateCard
              key={template.id}
              model={template}
              mode="radio"
              checked={state.template === template.id}
              onSelect={(id) => dispatch({ type: "template", value: id })}
              disabled={locked}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
