"use client";

import { CircleXIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { accessOutcome, FAILED_MESSAGE } from "../access-model";

type AccessFormProps = Readonly<{ next: string | undefined }>;

/** H9: posts the code to R32; success replaces the URL with the server-checked `next`, failure shows one generic line. */
export function AccessForm({ next }: AccessFormProps) {
  const fieldId = useId();
  const errorId = useId();
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/access", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code, ...(next ? { next } : {}) }),
      });
      const outcome = accessOutcome(await response.json());
      // A full navigation, not router.replace: the client router cache holds the answers it prefetched for this
      // page's links before sign-in, and the cookie changes what every route answers.
      if (outcome.kind === "go") return window.location.replace(outcome.next);
      setError(outcome.message);
    } catch {
      setError(FAILED_MESSAGE);
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex max-w-measure flex-col gap-4" noValidate>
      <label htmlFor={fieldId} className="text-md font-semibold">
        Access code
      </label>
      <Input
        id={fieldId}
        name="code"
        type="password"
        autoComplete="current-password"
        autoFocus
        required
        value={code}
        onChange={(event) => setCode(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
      />
      {error ? (
        <p id={errorId} role="alert" className="flex items-center gap-2 text-sm text-negative-ink">
          <CircleXIcon aria-hidden className="size-4 shrink-0" />
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" variant="primary" loading={pending} disabled={code.length === 0}>
          Enter
        </Button>
      </div>
    </form>
  );
}
