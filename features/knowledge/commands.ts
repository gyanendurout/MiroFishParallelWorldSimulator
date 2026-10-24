import "server-only";

import { getRepositories, requireRow, type Repositories } from "@/lib/db/repositories";
import { enqueueFailure, enqueueOrFail } from "@/lib/jobs/enqueue";

export type StartExtractionResult = {
  readonly scenario: { readonly id: string; readonly status: "ingesting" };
  readonly alreadyRunning: boolean;
};

async function markExtractionFailed(repos: Repositories, scenarioId: string): Promise<void> {
  await repos.scenarios.transition(scenarioId, "failed", {
    error: enqueueFailure("The extraction could not be started."),
    progress: null,
  });
}

/**
 * Moves the scenario to `ingesting` (status event included) and returns the attempt number, or 0
 * when an extraction is already running.
 */
async function claimExtraction(repos: Repositories, scenarioId: string): Promise<number> {
  return repos.transaction(async (tx) => {
    const scenario = await requireRow(tx.scenarios.lockForUpdate(scenarioId), "Scenario");
    if (scenario.status === "ingesting") return 0;
    const previous = await tx.jobEvents.countStatus({
      refType: "scenario",
      refId: scenarioId,
      to: "ingesting",
    });
    await tx.scenarios.transition(scenarioId, "ingesting", {
      error: null,
      progress: { phase: "chunk", done: 0, total: 0, updatedAt: new Date().toISOString() },
    });
    return previous + 1;
  });
}

/** R8 — startExtraction (DM §8.1): zero seeds allowed; a repeat while ingesting is 202 alreadyRunning. */
export async function startExtraction(scenarioId: string): Promise<StartExtractionResult> {
  const repos = await getRepositories();
  const attempt = await claimExtraction(repos, scenarioId);
  if (attempt > 0) {
    await enqueueOrFail(
      {
        name: "scenario/extract.requested",
        id: `extract:${scenarioId}:${attempt}`,
        data: { scenarioId },
      },
      () => markExtractionFailed(repos, scenarioId),
    );
  }
  return { scenario: { id: scenarioId, status: "ingesting" }, alreadyRunning: attempt === 0 };
}
