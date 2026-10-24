"use server";

/**
 * TEMPORARY stand-ins for `features/worlds/actions.ts` (Lane B T3.3; API.md R10/R13, §7.2). They answer with the
 * standard error envelope so the UI shows its normal error toast. Switching the imports to `./actions` is the removal.
 */
import type { ApiResult } from "@/lib/utils/api";
import { InternalError } from "@/lib/utils/errors";

import type { WorldAction } from "./contract-stub";

const NOT_READY = "Building worlds isn’t available yet.";

function unavailable<T>(): ApiResult<T> {
  return new InternalError(NOT_READY, undefined, 503).toEnvelope();
}

export async function createWorldAction(
  scenarioId: string,
  input: Readonly<{ requestId?: string; preset?: string }>,
): Promise<ApiResult<WorldAction>> {
  void scenarioId;
  void input;
  return unavailable();
}

export async function rebuildWorldAction(worldId: string): Promise<ApiResult<WorldAction>> {
  void worldId;
  return unavailable();
}
