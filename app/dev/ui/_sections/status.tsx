import { CostBadge } from "@/components/shared/cost-badge";
import { NativeSelect } from "@/components/shared/native-select";
import { PILL_STATUSES, StatusPill } from "@/components/shared/status-pill";

import { Specimen } from "./specimen";

const RUN_CAP_USD = 10;
const BREAKDOWN = [
  { label: "Agent turns", amountUsd: 0.62 },
  { label: "Analysis", amountUsd: 0.14 },
  { label: "Report", amountUsd: 0.08 },
] as const;

export function StatusSection() {
  return (
    <>
      <Specimen
        name="Status pill"
        note="Icon and label on a wash; running breathes a world-glow beacon."
      >
        {PILL_STATUSES.map((status) => (
          <StatusPill key={status} status={status} />
        ))}
      </Specimen>
      <Specimen
        name="Cost badge"
        note="Ink below 80% of the cap, warning from 80%, destructive at the cap."
      >
        <CostBadge variant="today" amountUsd={2.14} />
        <CostBadge variant="run" amountUsd={5} capUsd={RUN_CAP_USD} />
        <CostBadge variant="run" amountUsd={8.5} capUsd={RUN_CAP_USD} />
        <CostBadge variant="run" amountUsd={10} capUsd={RUN_CAP_USD} />
        <CostBadge variant="scenario" amountUsd={0.84} breakdown={BREAKDOWN} />
      </Specimen>
      <Specimen name="Native select" note="Single-value filters keep the platform picker (PD-11).">
        <NativeSelect label="Schedule" defaultValue="launch-week" className="w-72 max-w-full">
          <option value="launch-week">launch-week · 16 rounds · 192 h</option>
          <option value="uniform-12h">uniform-12h · 14 rounds · 7 days</option>
          <option value="launch-week-extended">launch-week-extended · 20 rounds</option>
        </NativeSelect>
      </Specimen>
    </>
  );
}
