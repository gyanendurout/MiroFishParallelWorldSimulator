import { formatUsd } from "@/lib/utils/format";

import type { SettingRow } from "../view-models";
import { SettingCard } from "./setting-card";

export type SpendFacts = Readonly<{ todayUsd: number; monthUsd: number; totalUsd: number }>;

type SettingsGridProps = Readonly<{
  provider: readonly SettingRow[];
  defaults: readonly SettingRow[];
  caps: readonly SettingRow[];
  spend: SpendFacts;
  access: readonly SettingRow[];
  health: readonly SettingRow[];
  /** Pre-formatted time of the health check ("14:32:05"). */
  checkedAt: string;
}>;

/** UI §6.7: Provider and models, Cost caps with spend so far, Defaults, Access, Health, in a two-column sheet grid. */
export function SettingsGrid({ provider, defaults, caps, spend, access, health, checkedAt }: SettingsGridProps) {
  const spendRows: SettingRow[] = [
    { label: "Today", value: formatUsd(spend.todayUsd), env: "llm_calls ledger" },
    { label: "This month", value: formatUsd(spend.monthUsd), env: "llm_calls ledger" },
    { label: "All time", value: formatUsd(spend.totalUsd), env: "llm_calls ledger" },
  ];
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <SettingCard title="Provider and models" rows={provider} note="Who writes the agents’ words and the report." />
      <SettingCard title="Cost caps" rows={[...caps]} note="Runs stop and keep their results when a cap is reached." />
      <SettingCard title="Spend" rows={spendRows} note="Summed from every model call this deployment has made." />
      <SettingCard title="Defaults" rows={defaults} note="What a new Standard run starts with." />
      <SettingCard title="Access" rows={access} />
      <SettingCard title="Health" rows={health} footer={`Checked ${checkedAt}`} />
    </div>
  );
}
