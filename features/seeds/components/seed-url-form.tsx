"use client";

import { CircleAlertIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import type { SeedDto } from "../contract-stub";
import { urlErrorMessage } from "../seed-model";
// Contract stub: switch to "../actions" when Lane B T3.2 lands (T4.7.5 at the latest).
import { addUrlSeedAction } from "../stub-actions";

type SeedUrlFormProps = Readonly<{
  scenarioId: string;
  onAdded: (seeds: readonly SeedDto[]) => void;
}>;

/** Link tab: one address, fetched and read on the server (SSRF-guarded, API.md §1.6); failures say what to do. */
export function SeedUrlForm({ scenarioId, onAdded }: SeedUrlFormProps) {
  const fieldId = useId();
  const helpId = useId();
  const errorId = useId();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!url.trim()) return setError("Enter a web address.");
    setPending(true);
    const result = await addUrlSeedAction(scenarioId, { url: url.trim() });
    setPending(false);
    if (!result.ok) return setError(urlErrorMessage(result.error));
    setError(null);
    setUrl("");
    onAdded(result.data.seeds);
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-1.5" noValidate>
      <label htmlFor={fieldId} className="text-sm font-medium">
        Web address
      </label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={fieldId}
          type="url"
          inputMode="url"
          placeholder="https://"
          value={url}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${helpId} ${errorId}` : helpId}
          onChange={(event) => setUrl(event.target.value)}
          className="min-w-0 flex-1 basis-60"
        />
        <Button type="submit" variant="outline" loading={pending}>
          Fetch page
        </Button>
      </div>
      <p id={helpId} className="text-xs text-muted-foreground">
        A public web page or text file, up to 5 MB. Its readable text becomes the seed.
      </p>
      {error ? (
        <p id={errorId} className="flex items-center gap-1.5 text-sm text-destructive">
          <CircleAlertIcon aria-hidden className="size-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </form>
  );
}
