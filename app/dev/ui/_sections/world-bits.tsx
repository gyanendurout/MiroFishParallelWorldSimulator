"use client";

import { useState } from "react";

import { AgentAvatar } from "@/components/shared/agent-avatar";
import { EvidenceBadge } from "@/components/shared/evidence-badge";
import { ObservatoryWindow } from "@/components/shared/observatory-window";
import { ReplicaSwitcher, type ReplicaDot } from "@/components/shared/replica-switcher";
import { SegmentChip } from "@/components/shared/segment-chip";
import { Stepper } from "@/components/shared/stepper";

import { Specimen } from "./specimen";

const SEGMENTS = [
  ["Club players", 0.34],
  ["Recreational", 0.22],
  ["Coaches", 0.14],
  ["Juniors", 0.1],
  ["Seniors", 0.08],
  ["Tournament", 0.06],
  ["Lapsed", 0.04],
  ["Retail staff", 0.02],
] as const;
const AGENTS = [
  ["Dana Ruiz", 1, 24],
  ["Lee Park", 2, 32],
  ["rallyqueen", 3, 56],
] as const;
const REPLICA_DOTS: readonly ReplicaDot[] = ["done", "running", "failed"];
const STEPS = ["Question & template", "Seeds", "Population"];

function WorldWindow() {
  const [replica, setReplica] = useState(0);
  return (
    <ObservatoryWindow label="Simulated world specimen">
      <div className="flex flex-col gap-5 p-5">
        <p className="kicker text-world-ink">Simulated · inside the observatory</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {SEGMENTS.map(([name, share], index) => (
            <SegmentChip key={name} name={name} slot={index + 1} share={share} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-5">
          {AGENTS.map(([name, slot, size]) => (
            <span key={name} className="inline-flex items-center gap-2 text-sm">
              <AgentAvatar name={name} slot={slot} size={size} />
              {name}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <EvidenceBadge />
          <EvidenceBadge compact />
          <ReplicaSwitcher
            count={3}
            value={replica}
            onChange={setReplica}
            dotFor={(index) => REPLICA_DOTS[index] ?? "waiting"}
          />
          <span className="readout text-xs text-muted-foreground">Replica {replica + 1} of 3</span>
        </div>
      </div>
    </ObservatoryWindow>
  );
}

export function WorldBitsSection() {
  return (
    <>
      <Specimen
        name="Observatory window"
        note="Dark glass in both themes, bezel and graticule; bleeds edge to edge below 768 px."
        className="block"
      >
        <WorldWindow />
      </Specimen>
      <Specimen
        name="Segments on paper"
        note="Rect swatches sit next to bars, circles next to agents."
      >
        {SEGMENTS.slice(0, 4).map(([name, share], index) => (
          <SegmentChip key={name} name={name} slot={index + 1} share={share} shape="rect" />
        ))}
        <EvidenceBadge />
      </Specimen>
      <Specimen
        name="Stepper"
        note="Completed steps link back; the current one has the signal ring."
        className="flex-col items-start gap-6"
      >
        <Stepper steps={STEPS} current={0} />
        <Stepper
          steps={STEPS}
          current={1}
          errors={[0]}
          hrefFor={(index) => `/dev/ui?step=${index + 1}#world`}
        />
        <Stepper steps={STEPS} current={2} hrefFor={(index) => `/dev/ui?step=${index + 1}#world`} />
      </Specimen>
    </>
  );
}
