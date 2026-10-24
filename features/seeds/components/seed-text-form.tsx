"use client";

import { CircleAlertIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatCount } from "@/lib/utils/format";

import type { SeedDto } from "../contract-stub";
import { countWords, pastedTextError } from "../seed-model";
// Contract stub: switch to "../actions" when Lane B T3.2 lands (T4.7.5 at the latest).
import { addTextSeedAction } from "../stub-actions";

const TITLE_MAX = 120;

type SeedTextFormProps = Readonly<{
  scenarioId: string;
  onAdded: (seeds: readonly SeedDto[]) => void;
}>;

/** Form state and submit: validate locally, then add through the action; the form clears on success. */
function useTextSeedForm({ scenarioId, onAdded }: SeedTextFormProps) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const tooShort = pastedTextError(text);
    if (tooShort) return setError(tooShort);
    setPending(true);
    const result = await addTextSeedAction(scenarioId, {
      text,
      ...(title.trim() ? { title } : {}),
    });
    setPending(false);
    if (!result.ok) return setError(result.error.message);
    setError(null);
    setTitle("");
    setText("");
    onAdded(result.data.seeds);
  };
  return { title, setTitle, text, setText, error, pending, submit };
}

/** Paste tab: title + text with a live word count; under 50 characters the reason shows instead of a request. */
export function SeedTextForm(props: SeedTextFormProps) {
  const titleId = useId();
  const textId = useId();
  const errorId = useId();
  const { title, setTitle, text, setText, error, pending, submit } = useTextSeedForm(props);
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={titleId} className="text-sm font-medium">
          Title <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Input
          id={titleId}
          value={title}
          maxLength={TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={textId} className="text-sm font-medium">
          Text
        </label>
        <Textarea
          id={textId}
          value={text}
          rows={6}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setText(event.target.value)}
          className="font-serif text-md"
        />
        <p className="readout text-xs text-muted-foreground">
          {formatCount(countWords(text))} words
        </p>
        {error ? (
          <p id={errorId} className="flex items-center gap-1.5 text-sm text-destructive">
            <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
            {error}
          </p>
        ) : null}
      </div>
      <Button type="submit" variant="outline" loading={pending} className="self-start">
        Add text
      </Button>
    </form>
  );
}
