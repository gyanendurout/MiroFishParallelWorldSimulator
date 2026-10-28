import { formatUsd } from "@/lib/utils/format";

export type Tone = "ok" | "warning" | "destructive";
export type SettingRow = Readonly<{ label: string; value: string; env: string; tone?: Tone }>;
export type Banner = Readonly<{
  id: string;
  tone: "info" | "warning" | "destructive";
  text: string;
  href: string;
}>;
type ComponentStatus = "ok" | "degraded" | "down";
type HealthLike = Readonly<{
  status: ComponentStatus;
  db: Readonly<{ status: ComponentStatus; driver: string; latencyMs: number | null }>;
  jobs: Readonly<{ status: ComponentStatus; driver: string }>;
  ai: Readonly<{ status: ComponentStatus; provider: string; keyConfigured: boolean }>;
}>;
type BannerEnv = Readonly<{
  AI_PROVIDER: string;
  JOB_DRIVER: string;
  keys: Readonly<Record<string, string | undefined>>;
}>;

const PROVIDER_KEY: Readonly<Record<string, string>> = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
};
const STATUS_WORD: Readonly<Record<ComponentStatus, string>> = {
  ok: "OK",
  degraded: "Degraded",
  down: "Down",
};
const TONE: Readonly<Record<ComponentStatus, Tone>> = {
  ok: "ok",
  degraded: "warning",
  down: "destructive",
};
const SETTINGS_HREF = "/settings";

export function capRows(
  env: Readonly<{
    MAX_REPLICA_COST_USD: number;
    MAX_RUN_GROUP_COST_USD: number;
    MAX_CONCURRENT_RUNS: number;
  }>,
): SettingRow[] {
  return [
    { label: "Per replica", value: formatUsd(env.MAX_REPLICA_COST_USD), env: "MAX_REPLICA_COST_USD" },
    { label: "Per run group", value: formatUsd(env.MAX_RUN_GROUP_COST_USD), env: "MAX_RUN_GROUP_COST_USD" },
    { label: "Concurrent replicas", value: String(env.MAX_CONCURRENT_RUNS), env: "MAX_CONCURRENT_RUNS" },
  ];
}

/** Defaults of a new run: the Standard preset's size, replicas and rounds, plus the per-round activity cap. */
export function defaultsRow(
  preset: Readonly<{ size: number; replicas: number; rounds: number }>,
  maxActivePerRound: number,
): SettingRow[] {
  return [
    { label: "Agents", value: String(preset.size), env: "MAX_AGENTS" },
    { label: "Replicas", value: String(preset.replicas), env: "MAX_REPLICAS" },
    { label: "Rounds", value: String(preset.rounds), env: "MAX_ROUNDS" },
    { label: "Active per round", value: String(maxActivePerRound), env: "DEFAULT_MAX_ACTIVE_PER_ROUND" },
  ];
}

/** A secret is only ever "configured" or "missing"; its value never reaches a page. */
export function secretState(value: string | undefined): "configured" | "missing" {
  return value ? "configured" : "missing";
}

export function healthRows(health: HealthLike): SettingRow[] {
  const key = PROVIDER_KEY[health.ai.provider];
  const provider =
    key && !health.ai.keyConfigured
      ? `Provider key missing: set ${key}`
      : `${STATUS_WORD[health.ai.status]} · ${health.ai.provider}`;
  return [
    {
      label: "Database",
      value: `${STATUS_WORD[health.db.status]} · ${health.db.driver}`,
      tone: TONE[health.db.status],
      env: "DATABASE_DRIVER",
    },
    {
      label: "Jobs",
      value: `${STATUS_WORD[health.jobs.status]} · ${health.jobs.driver}`,
      tone: TONE[health.jobs.status],
      env: "JOB_DRIVER",
    },
    { label: "Provider", value: provider, tone: TONE[health.ai.status], env: "AI_PROVIDER" },
  ];
}

/** PD-14 / PD-39: computed from env in the root layout; live checks stay on /settings. */
export function bannersFor({ AI_PROVIDER, JOB_DRIVER, keys }: BannerEnv): Banner[] {
  const providerKey = PROVIDER_KEY[AI_PROVIDER];
  return [
    ...(AI_PROVIDER === "mock"
      ? [
          {
            id: "mock",
            tone: "info" as const,
            text: "Mock mode: answers come from a deterministic mock provider, not a language model.",
            href: SETTINGS_HREF,
          },
        ]
      : []),
    ...(providerKey && !keys[providerKey]
      ? [
          {
            id: "provider-key",
            tone: "destructive" as const,
            text: `Provider key missing: set ${providerKey}.`,
            href: SETTINGS_HREF,
          },
        ]
      : []),
    ...(JOB_DRIVER === "inngest" && !keys.INNGEST_EVENT_KEY
      ? [
          {
            id: "jobs-key",
            tone: "warning" as const,
            text: "Jobs can't start: set INNGEST_EVENT_KEY.",
            href: SETTINGS_HREF,
          },
        ]
      : []),
  ];
}
