import { readFileSync } from "node:fs";
import path from "node:path";

import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/health/route";
import type { HealthReport } from "@/features/settings/queries";
import { APP_VERSION } from "@/lib/config/version";
import { getDb } from "@/lib/db/client";
import { MIGRATIONS_FOLDER } from "@/lib/db/paths";
import { getRepositories } from "@/lib/db/repositories";
import { llmCalls } from "@/lib/db/schema";
import { scenarioTemplateDefaults } from "@/lib/templates";
import { signAccessToken } from "@/lib/utils/access-token";

import { setupApiDatabase, stubEnv } from "../helpers/api-db";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();
// Boot the in-memory PGlite (WASM start + migrations) before each test: the 2 s budget of the
// database check covers obtaining the handle, and a cold boot can take longer than that.
beforeEach(async () => {
  await getDb();
});

const CODE = "correct-horse-battery";
const JOURNAL_TAGS = (
  JSON.parse(readFileSync(path.join(MIGRATIONS_FOLDER, "meta", "_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  }
).entries.map((entry) => entry.tag);

async function seedLlmCalls(rows: readonly (readonly ["ok" | "failed", string])[]): Promise<void> {
  const repos = await getRepositories();
  const scenario = await repos.scenarios.insert({
    title: "Health",
    question: "How does the health check read model calls?",
    template: "custom",
    seed: 1,
    settings: scenarioTemplateDefaults("custom"),
  });
  const values = rows.map(([status, at]) => ({
    scenarioId: scenario.id,
    refType: "scenario" as const,
    refId: scenario.id,
    role: "analyst" as const,
    purpose: "kg_extract" as const,
    provider: "anthropic",
    model: "claude-sonnet-5-5",
    promptVersion: "kg-extract@1",
    status,
    createdAt: new Date(at),
  }));
  await (await getDb()).insert(llmCalls).values(values);
}

const health = async (headers?: Record<string, string>) =>
  call(GET, "/api/health", headers ? { headers } : {});

describe("GET /api/health (R30)", () => {
  it("reports ok for the zero-setup stack without leaking configuration values", async () => {
    const res = await health();
    const report = dataOf<HealthReport>(res);

    expect(report).toMatchObject({
      status: "ok",
      app: { name: "Parallel World Simulator", version: APP_VERSION, commit: null },
      db: {
        status: "ok",
        driver: "pglite",
        latencyMs: expect.any(Number),
        migrations: { applied: JOURNAL_TAGS.length, latest: JOURNAL_TAGS.at(-1), pending: 0 },
      },
      jobs: {
        status: "ok",
        driver: "inline",
        mode: null,
        eventKeyConfigured: false,
        signingKeyConfigured: false,
      },
      ai: {
        status: "ok",
        provider: "mock",
        keyConfigured: false,
        models: {
          agent: "claude-haiku-5-5",
          analyst: "claude-sonnet-5-5",
          writer: "claude-sonnet-5-5",
        },
        lastSuccessAt: null,
        lastErrorAt: null,
      },
      access: { gated: false },
      mock: true,
    });
    expect(new Date(report.time).toISOString()).toBe(report.time);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("reports the deployed commit", async () => {
    stubEnv({ VERCEL_GIT_COMMIT_SHA: "3f2a9c1" });

    expect(dataOf<HealthReport>(await health()).app.commit).toBe("3f2a9c1");
  });

  it("is degraded (still 200) while migrations are pending", async () => {
    await health();
    await (
      await getDb()
    ).execute(
      sql`delete from drizzle.__drizzle_migrations where id = (select max(id) from drizzle.__drizzle_migrations)`,
    );

    const report = dataOf<HealthReport>(await health());

    expect(report.status).toBe("degraded");
    expect(report.db).toMatchObject({
      status: "degraded",
      migrations: { applied: JOURNAL_TAGS.length - 1, latest: JOURNAL_TAGS.at(-2), pending: 1 },
    });
  });

  it("is down (503 INTERNAL) for Inngest cloud mode without keys, and ok in dev mode", async () => {
    stubEnv({ JOB_DRIVER: "inngest" });
    expect(errorOf(await health(), 503, "INTERNAL")).toMatchObject({
      message: "Background jobs are not configured.",
      details: {
        status: "down",
        jobs: { status: "down", mode: "cloud", eventKeyConfigured: false },
      },
    });

    stubEnv({ INNGEST_DEV: "1" });
    expect(dataOf<HealthReport>(await health()).jobs).toMatchObject({ status: "ok", mode: "dev" });

    stubEnv({ INNGEST_DEV: "0", INNGEST_EVENT_KEY: "evt-key", INNGEST_SIGNING_KEY: "sign-key" });
    const res = await health();
    expect(dataOf<HealthReport>(res).jobs).toEqual({
      status: "ok",
      driver: "inngest",
      mode: "cloud",
      eventKeyConfigured: true,
      signingKeyConfigured: true,
    });
    expect(res.text).not.toMatch(/evt-key|sign-key/);
  });

  it("reports Cloud mode on Vercel deployments even when INNGEST_DEV is set", async () => {
    stubEnv({ JOB_DRIVER: "inngest", INNGEST_DEV: "1", VERCEL_ENV: "preview" });

    expect(errorOf(await health(), 503, "INTERNAL").details).toMatchObject({
      jobs: { status: "down", mode: "cloud" },
    });
  });

  it("shows only the status to anonymous callers when the gate is on (PD-10)", async () => {
    stubEnv({ ACCESS_CODE: CODE });
    const cookie = `pws_access=${await signAccessToken(CODE)}`;

    const anonymous = dataOf<Record<string, unknown>>(await health());
    const signedIn = dataOf<HealthReport>(await health({ cookie }));

    expect(Object.keys(anonymous).sort()).toEqual(["access", "status", "time"]);
    expect(anonymous).toMatchObject({ status: "ok", access: { gated: true } });
    expect(signedIn).toMatchObject({ ai: { provider: "mock" }, access: { gated: true } });
  });

  it("keeps component details from anonymous callers when something is down", async () => {
    stubEnv({ ACCESS_CODE: CODE, JOB_DRIVER: "inngest" });

    const error = errorOf(await health(), 503, "INTERNAL");

    expect(Object.keys(error.details as object).sort()).toEqual(["access", "status", "time"]);
  });

  it("is degraded when the newest model call failed after the last success; keys appear only as booleans", async () => {
    stubEnv({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "test-key-not-real" });
    await seedLlmCalls([
      ["ok", "2026-10-18T10:00:00Z"],
      ["failed", "2026-10-18T11:00:00Z"],
    ]);

    const res = await health();

    expect(dataOf<HealthReport>(res)).toMatchObject({
      status: "degraded",
      mock: false,
      ai: {
        status: "degraded",
        provider: "anthropic",
        keyConfigured: true,
        lastSuccessAt: "2026-10-18T10:00:00.000Z",
        lastErrorAt: "2026-10-18T11:00:00.000Z",
      },
    });
    expect(res.text).not.toContain("test-key-not-real");
  });

  it("is ok again once a model call succeeds after the last failure", async () => {
    stubEnv({ AI_PROVIDER: "openai", OPENAI_API_KEY: "test-key-not-real" });
    await seedLlmCalls([
      ["failed", "2026-10-18T10:00:00Z"],
      ["ok", "2026-10-18T11:00:00Z"],
    ]);

    expect(dataOf<HealthReport>(await health()).ai).toMatchObject({
      status: "ok",
      provider: "openai",
      keyConfigured: true,
    });
  });

  it("answers 503 INTERNAL with a generic message when the configuration is invalid", async () => {
    stubEnv({ JOB_DRIVER: "celery" });
    const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await health();

    expect(errorOf(res, 503, "INTERNAL")).toEqual({
      code: "INTERNAL",
      message: "Server configuration is invalid; see the server log.",
    });
    expect(res.headers.get("cache-control")).toBe("no-store");
    const lines = stderr.mock.calls.map(
      ([line]) => JSON.parse(String(line)) as Record<string, unknown>,
    );
    expect(JSON.stringify(lines)).toContain("JOB_DRIVER");
    expect(JSON.stringify(lines)).not.toContain("celery");
  });

  it("adds the ledger spend summary only on request (addendum G1)", async () => {
    const day = new Date();
    const earlier = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - 2, 3, 12));
    await seedLlmCalls([["ok", earlier.toISOString()]]);
    await (await getDb()).execute(sql`update llm_calls set cost_usd = 2.5`);
    await seedLlmCalls([["ok", day.toISOString()]]);
    await (await getDb()).execute(sql`update llm_calls set cost_usd = 0.25 where cost_usd = 0`);

    const plain = dataOf<Record<string, unknown>>(await health());
    expect(plain).not.toHaveProperty("spend");
    const withSpend = dataOf<HealthReport & { spend: Record<string, number> }>(
      await call(GET, "/api/health", { query: { include: "spend" } }),
    );
    expect(withSpend.spend).toEqual({ todayUsd: 0.25, monthUsd: 0.25, totalUsd: 2.75 });
  });

  it("keeps the spend from callers without access when the gate is on", async () => {
    stubEnv({ ACCESS_CODE: CODE });
    const res = dataOf<Record<string, unknown>>(
      await call(GET, "/api/health", { query: { include: "spend" } }),
    );
    expect(res).not.toHaveProperty("spend");
    const cookie = `pws_access=${await signAccessToken(CODE)}`;
    const authed = dataOf<Record<string, unknown>>(
      await call(GET, "/api/health", { query: { include: "spend" }, headers: { cookie } }),
    );
    expect(authed["spend"]).toEqual({ todayUsd: 0, monthUsd: 0, totalUsd: 0 });
  });
});
