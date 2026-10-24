import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { ObservatoryWindow } from "@/components/shared/observatory-window";

import type { KnowledgeGraphDto } from "../queries";
import { ExtractButton } from "./extract-button";
import { KnowledgeWorkbench } from "./knowledge-workbench";

export type KnowledgeTabState =
  | Readonly<{ kind: "empty" }>
  | Readonly<{ kind: "ingesting"; done: number; total: number }>
  | Readonly<{ kind: "error"; message: string }>
  | Readonly<{ kind: "ready"; graph: KnowledgeGraphDto }>;

type KnowledgeTabProps = Readonly<{
  scenarioId: string;
  state: KnowledgeTabState;
  seedTitles: Readonly<Record<string, string>>;
}>;

/** UI §6.3 Knowledge: never extracted, mapping, failed, stale or ready. */
export function KnowledgeTab({ scenarioId, state, seedTitles }: KnowledgeTabProps) {
  if (state.kind === "empty") {
    return (
      <EmptyState
        title="Nothing mapped yet."
        body="Extract knowledge from your seeds to see who and what this world knows."
        action={<ExtractButton scenarioId={scenarioId} label="Extract knowledge" />}
      />
    );
  }
  if (state.kind === "ingesting") {
    return (
      <ObservatoryWindow label="Mapping knowledge">
        <div className="grid min-h-72 place-items-center p-8 text-center">
          <p role="status" className="readout text-md text-foreground">
            Mapping entities… {state.total > 0 ? `${state.done} of ${state.total}` : ""}
          </p>
        </div>
      </ObservatoryWindow>
    );
  }
  if (state.kind === "error") {
    return (
      <EmptyState
        title="Couldn’t read the graph."
        body={state.message}
        action={<ExtractButton scenarioId={scenarioId} label="Retry extraction" />}
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      {state.graph.stale ? (
        <Callout variant="limitation" title="Seeds changed since the last extraction.">
          <p>The map below is from the earlier seeds.</p>
          <div className="pt-2">
            <ExtractButton scenarioId={scenarioId} label="Re-extract" />
          </div>
        </Callout>
      ) : null}
      <KnowledgeWorkbench graph={state.graph} seedTitles={seedTitles} />
    </div>
  );
}
