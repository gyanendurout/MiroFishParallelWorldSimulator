import { AgentAvatar } from "@/components/shared/agent-avatar";
import { SegmentChip } from "@/components/shared/segment-chip";
import { formatPercent, formatSentiment } from "@/lib/utils/format";

import type { PickerAgentDto, SegmentInfoDto } from "../contract-stub";

const TIER_GLYPH: Readonly<Record<PickerAgentDto["influenceTier"], string>> = { nano: "·", micro: "··", macro: "···" };

type ChatHeaderProps = Readonly<{
  agent: PickerAgentDto;
  segment: SegmentInfoDto | undefined;
  replicaIndex: number;
}>;

/** UI §5.7 / PD-36: identity plus baseline chips (no per-replica final state is served yet, G11). */
export function ChatHeader({ agent, segment, replicaIndex }: ChatHeaderProps) {
  return (
    <header className="flex flex-col gap-3 border-b border-border pb-4">
      <p className="readout text-xs tracking-wide text-world-ink uppercase">Simulated agent</p>
      <div className="flex items-center gap-3">
        <AgentAvatar name={agent.name} slot={segment?.slot ?? null} size={40} />
        <div className="flex min-w-0 flex-col">
          <h2 className="font-serif text-display-sm">{agent.name}</h2>
          <p className="flex flex-wrap items-center gap-x-3 text-sm">
            <span className="readout text-muted-foreground">{agent.handle}</span>
            {segment ? <SegmentChip name={segment.name} slot={segment.slot} /> : null}
            <span aria-hidden className="text-muted-foreground">{TIER_GLYPH[agent.influenceTier]}</span>
            <span className="sr-only">{agent.influenceTier} influence</span>
          </p>
        </div>
      </div>
      <ul className="readout flex flex-wrap gap-2 text-xs text-muted-foreground">
        <li className="rounded-full border border-border px-2.5 py-1">Replica {replicaIndex + 1}</li>
        <li className="rounded-full border border-border px-2.5 py-1">Baseline sentiment {formatSentiment(agent.baseline.sentiment)}</li>
        <li className="rounded-full border border-border px-2.5 py-1">Baseline intent {formatPercent(agent.baseline.intent)}</li>
      </ul>
    </header>
  );
}
