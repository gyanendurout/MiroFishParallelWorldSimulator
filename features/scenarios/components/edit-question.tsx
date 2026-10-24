"use client";

import { PencilIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

import { updateScenarioAction } from "../actions";
import { QUESTION_MAX, QUESTION_MIN, questionError } from "../wizard-model";

type EditQuestionProps = Readonly<{ scenarioId: string; question: string; locked: boolean }>;

/** FR-SCN-07: the question is editable until a world exists, then fixed (the button says why). */
export function EditQuestion({ scenarioId, question, locked }: EditQuestionProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(question);
  const [pending, setPending] = useState(false);
  const fieldId = useId();
  const reasonId = useId();
  const problem = questionError(draft);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (problem) return;
    setPending(true);
    const result = await updateScenarioAction(scenarioId, { question: draft.trim() });
    setPending(false);
    if (!result.ok) return notify.error(result.error.message);
    notify.success("Question updated.");
    setOpen(false);
  };
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        disabled={locked}
        aria-describedby={locked ? `${reasonId}` : undefined}
        icon={<PencilIcon aria-hidden />}
        onClick={() => {
          setDraft(question);
          setOpen(true);
        }}
      >
        Edit question
      </Button>
      {locked ? (
        <span id={reasonId} className="sr-only">
          The question is fixed once a world exists.
        </span>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Edit the question</DialogTitle>
              <DialogDescription>
                {QUESTION_MIN}–{QUESTION_MAX} characters. Seeds and knowledge stay as they are.
              </DialogDescription>
            </DialogHeader>
            <label htmlFor={fieldId} className="sr-only">
              Question
            </label>
            <Textarea
              id={fieldId}
              value={draft}
              rows={4}
              maxLength={QUESTION_MAX}
              aria-invalid={problem ? true : undefined}
              onChange={(event) => setDraft(event.target.value)}
            />
            {problem ? <p className="text-sm text-destructive">{problem}</p> : null}
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Keep current question
              </Button>
              <Button type="submit" variant="outline" loading={pending} disabled={Boolean(problem)}>
                Save question
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
