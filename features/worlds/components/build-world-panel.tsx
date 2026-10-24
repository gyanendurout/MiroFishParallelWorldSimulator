"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { ErrorState } from "@/components/shared/error-state";
import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";
import type { ApiResult } from "@/lib/utils/api";

const PHASES = ["population spec", "agents", "social graph", "seed posts", "finalize"] as const;

export type BuildHandlers = Readonly<{
  build: (scenarioId: string, input: { requestId: string }) => Promise<ApiResult<unknown>>;
  rebuild: (worldId: string) => Promise<ApiResult<unknown>>;
}>;

type PanelProps = Readonly<{
  scenarioId: string;
  world: Readonly<{ id: string; status: string; progress: { phase: string; done: number; total: number } | null; error: { message: string } | null }> | null;
  handlers: BuildHandlers;
}>;

/** No world → Build world; building → the 5-phase bar; failed → error + Retry build. */
export function BuildWorldPanel({ scenarioId, world, handlers }: PanelProps) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const run = async () => {
    setPending(true);
    const result = world ? await handlers.rebuild(world.id) : await handlers.build(scenarioId, { requestId: crypto.randomUUID() });
    setPending(false);
    if (!result.ok) return notify.error(result.error.message);
    router.refresh();
  };
  if (!world) {
    return (
      <EmptyState
        title="No world yet."
        body="Build one from your seeds: about 80 agents in 4–8 segments, ready in about 2 minutes."
        action={
          <Button variant="primary" loading={pending} onClick={() => void run()}>
            Build world
          </Button>
        }
      />
    );
  }
  if (world.status === "failed") {
    return (
      <ErrorState
        title="The world didn’t finish building."
        body={world.error?.message ?? "Something went wrong while building the population."}
        onRetry={() => void run()}
        retryLabel="Retry build"
      />
    );
  }
  const active = Math.max(0, PHASES.findIndex((phase) => world.progress?.phase.includes(phase.split(" ")[0] ?? "")));
  return (
    <div role="status" className="flex flex-col gap-3 py-6">
      <p className="font-serif text-display-sm">Building world…</p>
      <ol className="grid grid-cols-5 gap-1">
        {PHASES.map((phase, index) => (
          <li key={phase} className="flex flex-col gap-1">
            <span className={index <= active ? "h-1.5 rounded-full bg-world-glow" : "h-1.5 rounded-full bg-muted"} />
            <span className="readout text-xs text-muted-foreground">{phase}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
