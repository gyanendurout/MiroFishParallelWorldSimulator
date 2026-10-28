import "server-only";

import { APP_NAME } from "@/lib/config/app";
import { getEnv, type AiProvider, type Env } from "@/lib/config/env";
import { vercelEnv } from "@/lib/config/runtime";
import { APP_VERSION } from "@/lib/config/version";
import { getRepositories } from "@/lib/db/repositories";
import { InternalError } from "@/lib/utils/errors";
import { toIsoOrNull } from "@/lib/utils/iso";
import { createLogger } from "@/lib/utils/logger";

export type ComponentStatus = "ok" | "degraded" | "down";
/** API.md section 4.2. Secrets appear only as booleans. */
export type HealthReport = {
  readonly status: ComponentStatus;
  readonly app: { readonly name: string; readonly version: string; readonly commit: string | null };
  readonly db: {
    readonly status: ComponentStatus;
    readonly driver: Env["DATABASE_DRIVER"];
    readonly latencyMs: number | null;
    readonly migrations: {
      readonly applied: number;
      readonly latest: string | null;
      readonly pending: number;
    };
  };
  readonly jobs: {
    readonly status: ComponentStatus;
    readonly driver: Env["JOB_DRIVER"];
    readonly mode: "cloud" | "dev" | null;
    readonly eventKeyConfigured: boolean;
    readonly signingKeyConfigured: boolean;
  };
  readonly ai: {
    readonly status: ComponentStatus;
    readonly provider: AiProvider;
    readonly keyConfigured: boolean;
    readonly models: { readonly agent: string; readonly analyst: string; readonly writer: string };
    readonly lastSuccessAt: string | null;
    readonly lastErrorAt: string | null;
  };
  readonly access: { readonly gated: boolean };
  readonly mock: boolean;
  readonly time: string;
};
export type PublicHealth = Pick<HealthReport, "status" | "access" | "time">;
export type HealthFailure = {
  readonly code: "UPSTREAM_DB" | "UPSTREAM_AI" | "INTERNAL";
  readonly message: string;
};
type CallOutcomes = { readonly lastSuccessAt: Date | null; readonly lastErrorAt: Date | null };

const CHECK_TIMEOUT_MS = 2_000;
const RANK: Readonly<Record<ComponentStatus, number>> = { ok: 0, degraded: 1, down: 2 };
const PROVIDER_KEY = {
  anthropic: "ANTHROPIC_API_KEY",
  openai: "OPENAI_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
} as const;
const CONFIG_INVALID_MESSAGE = "Server configuration is invalid; see the server log.";
/** INNGEST_DEV values the Inngest SDK reads as Cloud mode; any other value selects the Dev Server. */
const INNGEST_CLOUD_FLAGS: ReadonlySet<string> = new Set(["0", "false"]);
/** Vercel environments where lib/jobs/inngest.ts forces Cloud mode whatever INNGEST_DEV says. */
const VERCEL_DEPLOYMENTS: ReadonlySet<string> = new Set(["production", "preview"]);

const log = createLogger("health");

/** The environment, or 503 INTERNAL with a safe message: an invalid configuration is an outage. */
function healthEnv(): Env {
  try {
    return getEnv();
  } catch (error) {
    throw new InternalError(CONFIG_INVALID_MESSAGE, { cause: error }, 503);
  }
}

async function withTimeout<T>(work: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`health check exceeded ${CHECK_TIMEOUT_MS} ms`)),
      CHECK_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([work(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function dbPart(env: Env): Promise<HealthReport["db"]> {
  try {
    const health = await withTimeout(async () => (await getRepositories()).health.check());
    const { applied, latest, pending } = health;
    return {
      status: pending > 0 ? "degraded" : "ok",
      driver: env.DATABASE_DRIVER,
      latencyMs: health.latencyMs,
      migrations: { applied, latest, pending },
    };
  } catch (error) {
    log.warn("health.db_down", { err: error });
    const migrations = { applied: 0, latest: null, pending: 0 };
    return { status: "down", driver: env.DATABASE_DRIVER, latencyMs: null, migrations };
  }
}

/** The Inngest client's mode (lib/jobs/inngest.ts), or null for the inline driver. */
function inngestMode(env: Env): HealthReport["jobs"]["mode"] {
  if (env.JOB_DRIVER !== "inngest") return null;
  if (VERCEL_DEPLOYMENTS.has(vercelEnv() ?? "")) return "cloud";
  const flag = env.INNGEST_DEV?.toLowerCase();
  return flag === undefined || INNGEST_CLOUD_FLAGS.has(flag) ? "cloud" : "dev";
}

function jobsPart(env: Env): HealthReport["jobs"] {
  const mode = inngestMode(env);
  const eventKeyConfigured = env.INNGEST_EVENT_KEY !== undefined;
  const signingKeyConfigured = env.INNGEST_SIGNING_KEY !== undefined;
  const isMissingKeys = mode === "cloud" && !(eventKeyConfigured && signingKeyConfigured);
  return {
    status: isMissingKeys ? "down" : "ok",
    driver: env.JOB_DRIVER,
    mode,
    eventKeyConfigured,
    signingKeyConfigured,
  };
}

async function callOutcomes(): Promise<CallOutcomes> {
  try {
    return await withTimeout(async () => (await getRepositories()).llmCalls.lastOutcomes());
  } catch (error) {
    // The db component reports the outage itself; this only leaves the timestamps empty.
    log.debug("health.llm_calls_unavailable", { err: error });
    return { lastSuccessAt: null, lastErrorAt: null };
  }
}

/** Mock needs no key (PD-28); a live provider without its key is down; a newer failure degrades. */
function aiStatus(
  provider: AiProvider,
  keyConfigured: boolean,
  calls: CallOutcomes,
): ComponentStatus {
  if (provider === "mock") return "ok";
  if (!keyConfigured) return "down";
  const { lastErrorAt, lastSuccessAt } = calls;
  return lastErrorAt && (!lastSuccessAt || lastErrorAt > lastSuccessAt) ? "degraded" : "ok";
}

async function aiPart(env: Env): Promise<HealthReport["ai"]> {
  const provider = env.AI_PROVIDER;
  const keyConfigured = provider !== "mock" && env[PROVIDER_KEY[provider]] !== undefined;
  const calls = await callOutcomes();
  return {
    status: aiStatus(provider, keyConfigured, calls),
    provider,
    keyConfigured,
    models: {
      agent: env.AI_MODEL_AGENT,
      analyst: env.AI_MODEL_ANALYST,
      writer: env.AI_MODEL_WRITER,
    },
    lastSuccessAt: toIsoOrNull(calls.lastSuccessAt),
    lastErrorAt: toIsoOrNull(calls.lastErrorAt),
  };
}

function worstOf(statuses: readonly ComponentStatus[]): ComponentStatus {
  return statuses.reduce<ComponentStatus>(
    (worst, next) => (RANK[next] > RANK[worst] ? next : worst),
    "ok",
  );
}

/**
 * API.md section 4.2: checks in parallel with 2 s timeouts, no paid model call, secrets reported as
 * booleans only. Also read by /settings (T4.7).
 */
export async function getHealthReport(now: Date = new Date()): Promise<HealthReport> {
  const env = healthEnv();
  const [db, ai] = await Promise.all([dbPart(env), aiPart(env)]);
  const jobs = jobsPart(env);
  return {
    status: worstOf([db.status, ai.status, jobs.status]),
    app: { name: APP_NAME, version: APP_VERSION, commit: env.VERCEL_GIT_COMMIT_SHA ?? null },
    db,
    jobs,
    ai,
    access: { gated: env.ACCESS_CODE !== undefined },
    mock: env.AI_PROVIDER === "mock",
    time: now.toISOString(),
  };
}

/** Anonymous callers of a gated deployment see the status only (ADR-0009, REQUIREMENTS Q9; PD-10). */
export function publicHealth(report: HealthReport): PublicHealth {
  return { status: report.status, access: report.access, time: report.time };
}

/** The error for a report with a down component: the first of db, ai, jobs (API.md section 4.2). */
export function healthFailure(report: HealthReport): HealthFailure | null {
  if (report.db.status === "down") {
    return { code: "UPSTREAM_DB", message: "The database is unreachable." };
  }
  if (report.ai.status === "down") {
    return { code: "UPSTREAM_AI", message: "The AI provider is not configured." };
  }
  if (report.jobs.status === "down") {
    return { code: "INTERNAL", message: "Background jobs are not configured." };
  }
  return null;
}

export type SpendSummary = {
  readonly todayUsd: number;
  readonly monthUsd: number;
  readonly totalUsd: number;
};

/** Addendum G1: the masthead cost badge, summed from the ledger (`llm_calls`). */
export async function getSpendSummary(now: Date = new Date()): Promise<SpendSummary> {
  return (await getRepositories()).llmCalls.spendSummary(now);
}
