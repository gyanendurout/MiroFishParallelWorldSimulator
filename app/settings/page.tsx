import type { Metadata } from "next";

import { PageShell } from "@/app/_chrome/page-shell";
import { PageHeader } from "@/components/layout/page-header";
import { SettingsGrid } from "@/features/settings/components/settings-grid";
import { getHealthReport, getSpendSummary } from "@/features/settings/queries";
import {
  capRows,
  defaultsRow,
  healthRows,
  secretState,
  type SettingRow,
} from "@/features/settings/view-models";
import { getEnv } from "@/lib/config/env";
import { RUN_PRESETS } from "@/lib/templates";

export const metadata: Metadata = { title: "Settings" };

const CLOCK_SLICE = { start: 11, end: 19 } as const;

const providerKeyName = (provider: string): string | null =>
  ({ anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", openrouter: "OPENROUTER_API_KEY" })[provider] ?? null;

/** UI §6.7: read-only. Values come from the environment; the page never prints a secret, only whether it is set. */
export default async function SettingsPage() {
  const [health, spend] = await Promise.all([getHealthReport(), getSpendSummary()]);
  const env = getEnv();
  const keyName = providerKeyName(health.ai.provider);
  const provider: SettingRow[] = [
    { label: "Provider", value: health.ai.provider === "mock" ? "Mock (deterministic, no model)" : health.ai.provider, env: "AI_PROVIDER" },
    ...(keyName
      ? [{ label: "API key", value: secretState(health.ai.keyConfigured ? "set" : undefined), env: keyName, tone: health.ai.keyConfigured ? ("ok" as const) : ("warning" as const) }]
      : []),
    { label: "Agents", value: health.ai.models.agent, env: "AI_MODEL_AGENT" },
    { label: "Analysis", value: health.ai.models.analyst, env: "AI_MODEL_ANALYST" },
    { label: "Writing", value: health.ai.models.writer, env: "AI_MODEL_WRITER" },
  ];
  const access: SettingRow[] = [
    { label: "Access code", value: health.access.gated ? "Required" : "Off", env: "ACCESS_CODE" },
    { label: "Prompt logging", value: env.LOG_PROMPTS ? "On" : "Off", env: "LOG_PROMPTS" },
  ];
  return (
    <PageShell trail={[{ label: "Scenarios", href: "/" }, { label: "Settings" }]}>
      <div className="flex flex-col gap-stack">
        <PageHeader
          kicker={<span className="kicker">Settings · read-only</span>}
          title="How this deployment is set up"
          dek="Read-only. Change these in the deployment environment."
        />
        <SettingsGrid
          provider={provider}
          defaults={defaultsRow({ ...RUN_PRESETS.standard, rounds: RUN_PRESETS.standard.schedule.rounds }, env.DEFAULT_MAX_ACTIVE_PER_ROUND)}
          caps={capRows(env)}
          spend={spend}
          access={access}
          health={healthRows(health)}
          checkedAt={health.time.slice(CLOCK_SLICE.start, CLOCK_SLICE.end)}
        />
      </div>
    </PageShell>
  );
}
