/**
 * Orchestration time budget (DESIGN.md section 3), in seconds.
 *
 * Inngest's checkpointing.maxRuntime only stops *new* steps from starting inside the current request;
 * a step that is already running continues to completion. A step that starts just before the deadline
 * must therefore still finish inside the route cap:
 *   CHECKPOINT_MAX_RUNTIME_S + STEP_BUDGET_S + SAFETY_MARGIN_S <= ROUTE_MAX_DURATION_S
 * ROUTE_MAX_DURATION_S must equal the literal `maxDuration` in app/api/inngest/route.ts (Next.js reads
 * route segment config statically, so the route cannot import it); limits.test.ts enforces this.
 */
export const ROUTE_MAX_DURATION_S = 300;
/** Longest planned work in one step (DESIGN.md section 3: no step may exceed ~120 s). */
export const STEP_BUDGET_S = 120;
export const SAFETY_MARGIN_S = 30;
export const CHECKPOINT_MAX_RUNTIME_S = ROUTE_MAX_DURATION_S - STEP_BUDGET_S - SAFETY_MARGIN_S;
