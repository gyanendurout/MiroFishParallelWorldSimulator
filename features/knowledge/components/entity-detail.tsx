"use client";

import { CopyIcon, LocateFixedIcon } from "lucide-react";
import { forwardRef } from "react";

import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";

import type { GraphFactDto, GraphLinkDto, GraphNodeDto } from "../queries";
import { factsFor, relationGroups } from "../list-model";

const MAX_FACTS = 6;
const SALIENCE_CELLS = 5;

type DetailProps = Readonly<{
  node: GraphNodeDto | null;
  nodes: readonly GraphNodeDto[];
  links: readonly GraphLinkDto[];
  facts: readonly GraphFactDto[];
  seedTitles: Readonly<Record<string, string>>;
  onSelect: (id: string) => void;
  onCenter: () => void;
}>;

function SalienceMeter({ value }: Readonly<{ value: number }>) {
  const filled = Math.max(1, Math.round(value * SALIENCE_CELLS));
  return (
    <span role="img" aria-label={`Salience ${filled} of ${SALIENCE_CELLS}`} className="flex gap-0.5">
      {Array.from({ length: SALIENCE_CELLS }, (_, i) => (
        <span key={i} className={i < filled ? "h-2 w-4 bg-world-glow" : "h-2 w-4 bg-muted"} />
      ))}
    </span>
  );
}

/** UI §6.3 side panel: what the world knows about the selected entity. */
export const EntityDetail = forwardRef<HTMLDivElement, DetailProps>(function EntityDetail(
  { node, nodes, links, facts, seedTitles, onSelect, onCenter },
  ref,
) {
  if (!node) {
    return (
      <div ref={ref} tabIndex={-1} className="p-5 text-muted-foreground">
        Select an entity to see what the world knows about it.
      </div>
    );
  }
  const relations = relationGroups(links, nodes, node.id);
  const nodeFacts = factsFor(facts, node.id).slice(0, MAX_FACTS);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(node.name);
      notify.success("Name copied.");
    } catch {
      notify.error("Couldn’t copy: the browser blocked the clipboard.");
    }
  };
  return (
    <div ref={ref} tabIndex={-1} className="flex flex-col gap-5 p-5 focus:outline-none">
      <header className="flex flex-col gap-2">
        <p className="kicker">{node.type}</p>
        <h3 className="font-serif text-display-sm">{node.name}</h3>
        {node.aliases.length ? (
          <p className="readout text-xs text-muted-foreground">also: {node.aliases.join(", ")}</p>
        ) : null}
        <div className="flex items-center gap-3">
          <SalienceMeter value={node.salience} />
          <span className="readout text-xs text-muted-foreground">{node.mentions} mentions</span>
        </div>
      </header>
      {node.description ? <p className="text-md">{node.description}</p> : null}
      <section className="flex flex-col gap-2" aria-label="Facts">
        <h4 className="kicker">Facts</h4>
        {nodeFacts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No facts recorded for this entity.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {nodeFacts.map((fact) => (
              <li key={fact.id} className="border-l-2 border-border-strong pl-3">
                <blockquote className="font-serif text-md italic">“{fact.quote}”</blockquote>
                <p className="text-xs text-muted-foreground">
                  {fact.seedDocumentId ? (seedTitles[fact.seedDocumentId] ?? "Seed") : "Derived"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="flex flex-col gap-2" aria-label="Relations">
        <h4 className="kicker">Relations</h4>
        {relations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No relations recorded.</p>
        ) : (
          relations.map((group) => (
            <div key={group.verb}>
              <p className="readout text-xs text-muted-foreground">{group.verb.replaceAll("_", " ")}</p>
              <ul className="flex flex-wrap gap-1.5 pt-1">
                {group.targets.map((target) => (
                  <li key={target.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(target.id)}
                      className="min-h-6 rounded-md border border-border px-2 text-sm hover:bg-accent pointer-coarse:min-h-11"
                    >
                      {target.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" icon={<LocateFixedIcon aria-hidden />} onClick={onCenter}>
          Center
        </Button>
        <Button variant="ghost" size="sm" icon={<CopyIcon aria-hidden />} onClick={() => void copy()}>
          Copy name
        </Button>
      </div>
    </div>
  );
});
