/**
 * A JSON value (ARCHITECTURE.md section 7.2): step summaries, job event data and progress patches.
 * The one definition shared by lib/engine (StepResult) and lib/jobs (StepContext), which may not import each other.
 */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
