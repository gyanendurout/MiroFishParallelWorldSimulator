"use client";

import { ChevronDownIcon, PlusIcon } from "lucide-react";

import { NativeSelect } from "@/components/shared/native-select";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { QUESTION_BANK } from "@/lib/templates";

import { blankQuestion, toDraft, type QuestionDraft, type QuestionType } from "../panel-model";

/** UI §5.7 starter sets, by question-bank module id (ENGINE §18.8). */
const STARTER_SETS: readonly Readonly<{ label: string; modules: readonly string[] }>[] = [
  { label: "Price check", modules: ["reference-price", "van-westendorp", "gabor-granger"] },
  { label: "Message reaction", modules: ["value-backlash", "nps"] },
  { label: "Purchase intent", modules: ["switching-timing", "choice-task"] },
];
const TYPE_LABEL: Readonly<Record<QuestionType, string>> = {
  scale: "Scale",
  yesno: "Yes/No",
  choice: "Choice",
  open: "Open",
  price_psm: "Van Westendorp",
  price_gg: "Gabor-Granger",
};

export function modulesToDrafts(moduleIds: readonly string[]): QuestionDraft[] {
  return moduleIds.flatMap((id) => QUESTION_BANK.find((module) => module.id === id)?.questions.map(toDraft) ?? []);
}

type StarterSetsProps = Readonly<{
  questions: readonly QuestionDraft[];
  customType: QuestionType;
  onCustomType: (type: QuestionType) => void;
  onAdd: (questions: readonly QuestionDraft[]) => void;
}>;

/** Starter sets, the 14-module bank and custom questions; each adds cards, none replaces. */
export function StarterSets({ questions, customType, onCustomType, onAdd }: StarterSetsProps) {
  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Starter sets" className="flex flex-wrap gap-2">
        {STARTER_SETS.map((set) => (
          <Button key={set.label} variant="secondary" onClick={() => onAdd(modulesToDrafts(set.modules))}>
            {set.label}
          </Button>
        ))}
        <Popover>
          <PopoverTrigger render={<Button variant="outline" icon={<ChevronDownIcon aria-hidden />} />}>
            Add from the question bank
          </PopoverTrigger>
          <PopoverContent align="start" className="max-h-96 w-96 max-w-[calc(100vw-2rem)] overflow-y-auto">
            <ul className="flex flex-col gap-1">
              {QUESTION_BANK.map((module) => (
                <li key={module.id}>
                  <button
                    type="button"
                    onClick={() => onAdd(modulesToDrafts([module.id]))}
                    className="flex min-h-11 w-full flex-col items-start rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <span className="font-semibold">{module.order}. {module.title}</span>
                    <span className="text-xs text-muted-foreground">{module.description}</span>
                  </button>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <NativeSelect label="Custom question type" value={customType} onChange={(event) => onCustomType(event.target.value as QuestionType)}>
          {(Object.keys(TYPE_LABEL) as QuestionType[]).map((type) => (
            <option key={type} value={type}>{TYPE_LABEL[type]}</option>
          ))}
        </NativeSelect>
        <Button variant="outline" icon={<PlusIcon aria-hidden />} onClick={() => onAdd([blankQuestion(customType, questions)])}>
          Add custom question
        </Button>
      </div>
    </div>
  );
}

export { TYPE_LABEL };
