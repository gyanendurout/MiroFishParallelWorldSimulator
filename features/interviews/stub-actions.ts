"use server";

/**
 * TEMPORARY stand-ins for `features/interviews/actions.ts` (Lane B T3.3; API.md R27, R29, addendum G4). Contract stub:
 * the body is validated with the documented `CreatePanelBody` so VALIDATION issues reach the cards by path; only
 * `fx-` run groups under USE_FIXTURES "start" (they answer with the running fixture panel). Everything else answers
 * with the standard 503 envelope so the UI shows its normal error. Switching the imports to `./actions` is the removal.
 */
import { z } from "zod";

import { getEnv } from "@/lib/config/env";
import { PanelQuestionSchema } from "@/lib/engine/schemas/interview";
import { parseWith, runAction, type ApiResult } from "@/lib/utils/api";
import { InternalError } from "@/lib/utils/errors";

import type { CreatedPanel } from "./contract-stub";
import type { CreatePanelBody as CreatePanelFormBody } from "./panel-model";
import { FIXTURE_RUNNING_ID } from "./fixtures";

const MAX_SELECTED = 300;
const FIXTURE_AGENTS = 40;
const CALLS_PER_ANSWER = 1.4;
const USD_PER_CALL = 0.0011;
const CENTS = 100;
const NOT_READY = "Panels aren’t available yet.";

const CreatePanelBody = z.object({
  requestId: z.uuid().optional(),
  runGroupId: z.string().min(1),
  replicaIndex: z.int().min(0).max(6).default(0),
  title: z.string().max(120).optional(),
  dryRun: z.boolean().optional(),
  selection: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("all") }),
    z.object({
      mode: z.literal("quota"),
      perSegment: z.record(z.string(), z.int().min(0).max(MAX_SELECTED)),
    }),
    z.object({ mode: z.literal("random"), k: z.int().min(1).max(MAX_SELECTED) }),
  ]),
  questions: z.array(PanelQuestionSchema).min(1).max(20),
});
type CreatePanelInput = Omit<CreatePanelFormBody, "requestId"> & Readonly<{ requestId?: string }>;

function fixtureAgents(selection: z.output<typeof CreatePanelBody>["selection"]): number {
  if (selection.mode === "random") return Math.min(selection.k, FIXTURE_AGENTS);
  if (selection.mode === "quota") {
    return Object.values(selection.perSegment).reduce((sum, count) => sum + count, 0);
  }
  return FIXTURE_AGENTS;
}

/** R27. `dryRun: true` answers the estimate without creating anything. */
export async function createPanelAction(input: CreatePanelInput): Promise<ApiResult<CreatedPanel>> {
  return runAction(async () => {
    const body = parseWith(CreatePanelBody, input);
    if (!getEnv().USE_FIXTURES || !body.runGroupId.startsWith("fx-")) {
      throw new InternalError(NOT_READY, undefined, 503);
    }
    const calls = Math.ceil(fixtureAgents(body.selection) * body.questions.length * CALLS_PER_ANSWER);
    const usd = Math.round(calls * USD_PER_CALL * CENTS) / CENTS;
    return { interview: { id: FIXTURE_RUNNING_ID }, estimate: { calls, usd } };
  });
}

/** R29: a failed panel goes back to queued; answered agents are skipped. */
export async function retryPanelAction(interviewId: string): Promise<ApiResult<{ interview: { id: string } }>> {
  return runAction(async () => {
    if (!getEnv().USE_FIXTURES || !interviewId.startsWith("fx-")) {
      throw new InternalError(NOT_READY, undefined, 503);
    }
    return { interview: { id: FIXTURE_RUNNING_ID } };
  });
}
