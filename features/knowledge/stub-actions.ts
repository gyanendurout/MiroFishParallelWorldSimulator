"use server";

/**
 * TEMPORARY stand-in for `startExtractionAction` in `features/knowledge/actions.ts` (Lane B T3.2; API.md §7.2, R8).
 * It marks the scenario `ingesting` in the shared in-memory stub store and starts nothing: there is no job driver
 * behind it, so the status stays `ingesting` until the real action replaces this file (T4.7.5 at the latest).
 */
import { revalidatePath } from "next/cache";

import { NotFoundError, type AppErrorEnvelope } from "@/lib/utils/errors";

type ApiResult<T> = { readonly ok: true; readonly data: T } | AppErrorEnvelope;
/** The only fields this stub touches in the shared store (features/scenarios/stub-db.ts owns the full shape). */
type StoredScenario = { status: string; updatedAt: string };

const KEY = Symbol.for("pws.ui-stub-db");

function scenarios(): Map<string, StoredScenario> {
  const holder = globalThis as { [KEY]?: { scenarios?: Map<string, StoredScenario> } };
  const db = (holder[KEY] ??= {});
  db.scenarios ??= new Map();
  return db.scenarios;
}

export async function startExtractionAction(
  scenarioId: string,
): Promise<ApiResult<{ alreadyRunning: boolean }>> {
  const stored = scenarios().get(scenarioId);
  if (!stored) return new NotFoundError("Scenario").toEnvelope();
  const alreadyRunning = stored.status === "ingesting";
  scenarios().set(scenarioId, {
    ...stored,
    status: "ingesting",
    updatedAt: new Date().toISOString(),
  });
  revalidatePath("/");
  return { ok: true, data: { alreadyRunning } };
}
