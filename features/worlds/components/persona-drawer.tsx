"use client";

import Link from "next/link";

import { AgentAvatar } from "@/components/shared/agent-avatar";
import { Callout } from "@/components/shared/callout";
import { notify } from "@/components/shared/notify";
import { SegmentChip } from "@/components/shared/segment-chip";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatPercent, formatSentiment } from "@/lib/utils/format";

import type { AgentSummaryDto } from "../contract-stub";
import { OceanBars } from "./ocean-bars";
import type { SegmentLookup } from "./agent-row";

type DrawerProps = Readonly<{
  agent: AgentSummaryDto | null;
  segments: SegmentLookup;
  /** Newest completed run group, or null: the interview link needs one (gap G11). */
  interviewGroupId: string | null;
  onClose: () => void;
}>;

function profileText(agent: AgentSummaryDto): string {
  return `${agent.name} (@${agent.handle}), ${agent.attributes.age}, ${agent.attributes.region}\n${agent.persona.bio}`;
}

/** UI §6.3 persona drawer: a simulated agent, never a real person. */
export function PersonaDrawer({ agent, segments, interviewGroupId, onClose }: DrawerProps) {
  const segment = agent?.segmentId ? segments.get(agent.segmentId) : undefined;
  const copy = async () => {
    if (!agent) return;
    try {
      await navigator.clipboard.writeText(profileText(agent));
      notify.success("Profile copied.");
    } catch {
      notify.error("Couldn’t copy: the browser blocked the clipboard.");
    }
  };
  return (
    <Sheet open={agent !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <SheetContent side="right" className="overflow-y-auto data-[side=right]:w-full md:data-[side=right]:max-w-[30rem]">
        {agent ? (
          <div className="flex flex-col gap-5 p-5">
            <SheetHeader className="p-0">
              <p className="kicker">Simulated agent</p>
              <div className="flex items-center gap-3">
                <AgentAvatar name={agent.name} slot={segment?.slot ?? null} size={56} />
                <div>
                  <SheetTitle className="font-serif text-display-sm">{agent.name}</SheetTitle>
                  <SheetDescription className="readout">
                    @{agent.handle} · {agent.influenceTier}
                  </SheetDescription>
                </div>
              </div>
              {segment ? <SegmentChip name={segment.name} slot={segment.slot} /> : null}
            </SheetHeader>
            <p className="font-serif text-prose">{agent.persona.bio}</p>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Age</dt>
              <dd className="readout">{agent.attributes.age}</dd>
              <dt className="text-muted-foreground">Region</dt>
              <dd>{agent.attributes.region}</dd>
              <dt className="text-muted-foreground">Income band</dt>
              <dd>{agent.attributes.incomeBand.replaceAll("_", " ")}</dd>
              <dt className="text-muted-foreground">Activity</dt>
              <dd className="capitalize">{agent.activityTier}</dd>
              <dt className="text-muted-foreground">Feed / forum</dt>
              <dd className="readout">
                {formatPercent(agent.attributes.platforms.feed)} / {formatPercent(agent.attributes.platforms.forum)}
              </dd>
            </dl>
            <OceanBars ocean={agent.attributes.ocean} />
            <p className="text-sm">
              Voice: {agent.persona.voice.tone}, {agent.persona.voice.verbosity}
            </p>
            <Callout variant="method" title="What would change my mind">
              <p>{agent.persona.changeMyMind}</p>
            </Callout>
            <p className="readout text-sm">
              Baseline stance: sentiment {formatSentiment(agent.baseline.sentiment)} · intent{" "}
              {formatPercent(agent.baseline.intent)}
            </p>
            <div className="flex flex-wrap gap-2">
              {interviewGroupId ? (
                <Link
                  href={`/runs/${interviewGroupId}/interview?agent=${agent.id}`}
                  className={buttonVariants({ variant: "primary" })}
                >
                  Interview this agent
                </Link>
              ) : (
                <Button variant="primary" disabled title="Complete a run first">
                  Interview this agent
                </Button>
              )}
              <Button variant="ghost" onClick={() => void copy()}>
                Copy profile
              </Button>
            </div>
            {interviewGroupId ? null : <p className="text-sm text-muted-foreground">Complete a run first.</p>}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
