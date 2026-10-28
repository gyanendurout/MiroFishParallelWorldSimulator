"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";
import type { ApiResult } from "@/lib/utils/api";
import { scenarioHref } from "@/lib/utils/routes";

import { exampleProgress, type ExampleStage } from "../example-progress";

export type ExampleCard = Readonly<{
  key: string;
  title: string;
  question: string;
  templateLabel: string;
  /** Static cost band for a live provider, e.g. "≈ $2.4" (PD-23). */
  costBand: string;
  /** The loaded scenario for this example, when one exists. */
  scenarioId: string | null;
}>;
export type ExampleHandlers = Readonly<{
  tryExample: (key: string, options: { confirmLiveCost?: boolean }) => Promise<ApiResult<{ scenarioId: string; stage: ExampleStage }>>;
  loadExamples: () => Promise<ApiResult<{ created: number }>>;
  resetExample: (key: string) => Promise<ApiResult<{ scenarioId: string }>>;
}>;
type StripProps = Readonly<{ examples: readonly ExampleCard[]; isLive: boolean; handlers: ExampleHandlers }>;

type CardProps = Readonly<{
  example: ExampleCard;
  isLive: boolean;
  busy: string | null;
  onTry: (key: string, confirmed: boolean) => void;
  onReset: (key: string) => void;
}>;

function ExampleItem({ example, isLive, busy, onTry, onReset }: CardProps) {
  const [confirming, setConfirming] = useState(false);
  const working = busy === example.key;
  return (
    <li className="flex flex-col gap-3 border-t border-border-strong pt-4">
      <p className="kicker">
        Example · {example.templateLabel}
      </p>
      <h3 className="font-serif text-display-sm">{example.title}</h3>
      <p className="text-muted-foreground">{example.question}</p>
      {confirming ? (
        <div role="group" aria-label={`Run ${example.title} with a live model`} className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-card px-3 py-2">
          <p className="text-sm">
            <span className="font-semibold">Run this example?</span> It uses your live model, about {example.costBand}.
          </p>
          <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>
            Not now
          </Button>
          <Button size="sm" variant="primary" loading={working} onClick={() => onTry(example.key, true)}>
            Run example
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            loading={working}
            onClick={() => (isLive ? setConfirming(true) : onTry(example.key, false))}
          >
            Try an example<span className="sr-only">: {example.title}</span>
          </Button>
          {example.scenarioId ? (
            <Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => onReset(example.key)}>
              Reset<span className="sr-only"> {example.title}</span>
            </Button>
          ) : null}
        </div>
      )}
    </li>
  );
}

/** FR-EX-01…05: three worked examples; Try starts one, Load puts all three on the dashboard (idempotent). */
export function ExampleStrip({ examples, isLive, handlers }: StripProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, call: () => Promise<ApiResult<{ scenarioId: string }>>, done: string) => {
    setBusy(id);
    const result = await call();
    setBusy(null);
    if (!result.ok) return notify.error(result.error.message);
    notify.success(done);
    router.push(scenarioHref(result.data.scenarioId));
  };
  const tryIt = async (key: string, confirmed: boolean) => {
    setBusy(key);
    const result = await handlers.tryExample(key, { confirmLiveCost: confirmed });
    setBusy(null);
    if (!result.ok) return notify.error(result.error.message);
    const progress = exampleProgress(result.data.scenarioId, result.data.stage);
    notify.success(progress.message);
    router.push(progress.href);
  };
  const load = async () => {
    setBusy("load");
    const result = await handlers.loadExamples();
    setBusy(null);
    if (!result.ok) return notify.error(result.error.message);
    notify.success(result.data.created ? "Examples loaded." : "Examples are already loaded.");
    router.refresh();
  };
  return (
    <section aria-labelledby="examples-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="examples-heading" className="kicker">
          Examples
        </h2>
        <Button variant="ghost" size="sm" loading={busy === "load"} onClick={() => void load()}>
          Load examples
        </Button>
      </div>
      <ul className="grid gap-8 md:grid-cols-3">
        {examples.map((example) => (
          <ExampleItem
            key={example.key}
            example={example}
            isLive={isLive}
            busy={busy}
            onTry={(key, confirmed) => void tryIt(key, confirmed)}
            onReset={(key) => void run(key, () => handlers.resetExample(key), "Example reset.")}
          />
        ))}
      </ul>
    </section>
  );
}
