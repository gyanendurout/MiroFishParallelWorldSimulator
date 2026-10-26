import { afterEach, describe, expect, it, vi } from "vitest";

import { CHECKPOINT_MAX_RUNTIME_S } from "@/lib/config/limits";

import { functions } from "./functions";
import { CHECKPOINTING, INNGEST_APP_ID, inngest } from "./inngest";

async function loadClient() {
  vi.resetModules();
  return (await import("./inngest")).inngest;
}

describe("inngest client", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is registered under the stable app id", () => {
    expect(INNGEST_APP_ID).toBe("parallel-world-simulator");
    expect(inngest.id).toBe(INNGEST_APP_ID);
  });

  it("checkpoints within the orchestration time budget", () => {
    expect(CHECKPOINTING).toEqual({ maxRuntime: `${CHECKPOINT_MAX_RUNTIME_S}s` });
  });

  it("checkpoints for 150 s: the 300 s route cap minus a 120 s step and a 30 s margin", () => {
    expect(CHECKPOINTING).toEqual({ maxRuntime: "150s" });
  });

  it("serves the six job functions (API §6.2)", () => {
    expect(functions).toHaveLength(6);
  });

  it("follows INNGEST_DEV locally", async () => {
    vi.stubEnv("VERCEL_ENV", undefined);
    vi.stubEnv("INNGEST_DEV", "1");

    expect((await loadClient()).mode).toBe("dev");
  });

  it.each(["production", "preview"])(
    "forces cloud mode (signed requests) on Vercel %s even if INNGEST_DEV is set",
    async (vercelEnv) => {
      vi.stubEnv("VERCEL_ENV", vercelEnv);
      vi.stubEnv("INNGEST_DEV", "1");

      expect((await loadClient()).mode).toBe("cloud");
    },
  );
});
