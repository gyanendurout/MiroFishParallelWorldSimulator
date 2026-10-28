import { describe, expect, it } from "vitest";

import { bannersFor, capRows, defaultsRow, healthRows, secretState } from "./view-models";

describe("settings (FR-SET-01: every value names its variable; secrets only configured or missing)", () => {
  it("lists the cost caps with their variables", () => {
    expect(capRows({ MAX_REPLICA_COST_USD: 2, MAX_RUN_GROUP_COST_USD: 10, MAX_CONCURRENT_RUNS: 3 })).toEqual([
      { label: "Per replica", value: "$2.00", env: "MAX_REPLICA_COST_USD" },
      { label: "Per run group", value: "$10.00", env: "MAX_RUN_GROUP_COST_USD" },
      { label: "Concurrent replicas", value: "3", env: "MAX_CONCURRENT_RUNS" },
    ]);
  });

  it("never shows a secret", () => {
    expect(secretState("sk-ant-123")).toBe("configured");
    expect(secretState(undefined)).toBe("missing");
    expect(secretState("")).toBe("missing");
  });

  it("names the fix for each unhealthy part", () => {
    const rows = healthRows({
      status: "down",
      db: { status: "down", driver: "pglite", latencyMs: null },
      jobs: { status: "ok", driver: "inline" },
      ai: { status: "degraded", provider: "anthropic", keyConfigured: false },
    });

    expect(rows).toEqual([
      { label: "Database", value: "Down · pglite", tone: "destructive", env: "DATABASE_DRIVER" },
      { label: "Jobs", value: "OK · inline", tone: "ok", env: "JOB_DRIVER" },
      { label: "Provider", value: "Provider key missing: set ANTHROPIC_API_KEY", tone: "warning", env: "AI_PROVIDER" },
    ]);
  });

  it("shows the mock provider as healthy without a key", () => {
    const rows = healthRows({
      status: "ok",
      db: { status: "ok", driver: "pglite", latencyMs: 3 },
      jobs: { status: "ok", driver: "inline" },
      ai: { status: "ok", provider: "mock", keyConfigured: true },
    });

    expect(rows[2]).toEqual({ label: "Provider", value: "OK · mock", tone: "ok", env: "AI_PROVIDER" });
  });

  it("states the run defaults from the standard preset", () => {
    expect(defaultsRow({ size: 80, replicas: 3, rounds: 16 }, 40)).toEqual([
      { label: "Agents", value: "80", env: "MAX_AGENTS" },
      { label: "Replicas", value: "3", env: "MAX_REPLICAS" },
      { label: "Rounds", value: "16", env: "MAX_ROUNDS" },
      { label: "Active per round", value: "40", env: "DEFAULT_MAX_ACTIVE_PER_ROUND" },
    ]);
  });
});

describe("bannersFor (FR-SET-03, PD-14: env-derived, no I/O per render)", () => {
  it("shows the mock banner in mock mode", () => {
    expect(bannersFor({ AI_PROVIDER: "mock", JOB_DRIVER: "inline", keys: {} }).map((banner) => banner.id)).toEqual(["mock"]);
  });

  it("names a missing provider key and a missing Inngest key", () => {
    expect(bannersFor({ AI_PROVIDER: "anthropic", JOB_DRIVER: "inngest", keys: {} }).map((banner) => banner.text)).toEqual([
      "Provider key missing: set ANTHROPIC_API_KEY.",
      "Jobs can't start: set INNGEST_EVENT_KEY.",
    ]);
  });

  it("shows nothing when the provider and jobs are configured", () => {
    expect(
      bannersFor({
        AI_PROVIDER: "anthropic",
        JOB_DRIVER: "inngest",
        keys: { ANTHROPIC_API_KEY: "k", INNGEST_EVENT_KEY: "e" },
      }),
    ).toEqual([]);
  });
});
