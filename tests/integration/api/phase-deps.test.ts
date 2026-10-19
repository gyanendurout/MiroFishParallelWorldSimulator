import { describe, expect, it } from "vitest";

import { clearEnvCache, getEnv } from "@/lib/config/env";
import { ALLOWED_MODELS } from "@/lib/config/models";
import { getRepositories } from "@/lib/db/repositories";
import * as engine from "@/lib/engine";
import { getJobDriver } from "@/lib/jobs/driver";
import { InlineDriver } from "@/lib/jobs/drivers/inline";
import { REPORT_TEMPLATES, RUN_PRESETS, scenarioTemplateDefaults } from "@/lib/templates";
import { formatSimLabel } from "@/lib/utils/format";
import { newId } from "@/lib/utils/ids";
import { logger } from "@/lib/utils/logger";

import { setupApiDatabase } from "../helpers/api-db";

setupApiDatabase();

const T11_METHODS: Readonly<Record<string, readonly string[]>> = {
  scenarios: ["insert", "findById", "findByRequestId", "update", "remove"],
  seeds: ["insert", "findById", "listByScenario", "remove"],
  worlds: ["insert", "findById", "findByRequestId", "update", "listByScenario"],
  agents: ["findById"],
  communities: ["listByWorld"],
  runGroups: ["insert", "findById", "findByRequestId", "update", "listByScenario"],
  runs: ["insertMany", "findById", "listByGroup", "update"],
  runEvents: ["insertMany", "listByGroup"],
  narratives: ["listByRun"],
  jobEvents: ["append"],
  reports: ["insert", "findById", "findByRequestId", "update", "listByScenario"],
  interviews: ["insert", "findById", "findByRequestId", "update", "listByScenario"],
};

describe("Phase 1 interfaces used by T3.1–T3.2 (plan §1.2)", () => {
  it("exposes the canonical env names", () => {
    clearEnvCache();

    expect(getEnv()).toMatchObject({
      MAX_REPLICA_COST_USD: 2,
      MAX_RUN_GROUP_COST_USD: 10,
      MAX_CONCURRENT_RUNS: 3,
      JOB_DRIVER: "inline",
      AI_PROVIDER: "mock",
      LOG_LEVEL: "warn",
    });
    expect(typeof getEnv().AI_MODEL_AGENT).toBe("string");
  });

  it("returns one inline job driver per process", () => {
    expect(getJobDriver()).toBe(getJobDriver());
    expect(getJobDriver()).toBeInstanceOf(InlineDriver);
  });

  it("binds every T1.1 repository method this plan calls", async () => {
    const repos = (await getRepositories()) as unknown as Record<
      string,
      Record<string, unknown> | undefined
    >;

    const missing = Object.entries(T11_METHODS).flatMap(([aggregate, methods]) =>
      methods
        .filter((method) => typeof repos[aggregate]?.[method] !== "function")
        .map((method) => `${aggregate}.${method}`),
    );

    expect(missing).toEqual([]);
    expect(typeof repos.transaction).toBe("function");
  });

  it("exposes config, templates and utilities", () => {
    expect(ALLOWED_MODELS).toContain(getEnv().AI_MODEL_AGENT);
    expect(RUN_PRESETS.standard).toMatchObject({ size: 80, replicas: 3 });
    expect(scenarioTemplateDefaults("launch_pricing")).toMatchObject({
      defaultReportTemplate: "launch_pricing_memo",
    });
    expect(REPORT_TEMPLATES.launch_pricing_memo.sections).toHaveLength(12);
    expect(formatSimLabel(2 * 1440 + 9 * 60 + 40)).toBe("Day 3 · 09:40");
    expect(newId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
    expect(typeof logger.error).toBe("function");
  });

  it("exports prepareSeed from the engine facade (needed by T3.2)", () => {
    expect(typeof engine.prepareSeed).toBe("function");
  });
});
