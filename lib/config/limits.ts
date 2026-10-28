/**
 * Limits, defaults and derived budgets: the single source of the values `lib/config/env.ts` validates.
 * Read effective values through `getEnv()` / `env` (they may be overridden); this file holds defaults.
 */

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
/**
 * Ceiling on the planned steps of one replica (ENGINE.md section 16.5, API.md section 6.3), far below
 * Inngest's 1,000-step limit per function run; code-only, not environment-tunable.
 */
export const STEP_GUARD_LIMIT = 900;
/** Pause before the ledger sink retries a failed llm_calls write once (T2.11c, DATA_MODEL section 4.21). */
export const LEDGER_RETRY_DELAY_MS = 100;

/** Default and accepted range of one numeric environment tunable; no `max` means unbounded above. */
export type NumericTunable = {
  readonly default: number;
  readonly min: number;
  readonly max?: number;
  readonly integer: boolean;
};

/**
 * Every numeric name in the "Env" column of ENGINE.md section 20, keyed by its environment variable.
 * MAX_AGENTS, MAX_ROUNDS and MAX_REPLICAS are ceilings enforced by commands (FR-COST-05); their maxima
 * are the design envelope (ARCHITECTURE.md section 9.4). Money is USD; temperatures are model settings.
 */
export const ENV_TUNABLES = {
  MAX_AGENTS: { default: 300, min: 20, max: 300, integer: true },
  MAX_ROUNDS: { default: 30, min: 1, max: 30, integer: true },
  MAX_REPLICAS: { default: 7, min: 1, max: 7, integer: true },
  MAX_REPLICA_COST_USD: { default: 2, min: 0.01, max: 50, integer: false },
  MAX_RUN_GROUP_COST_USD: { default: 10, min: 0.01, max: 200, integer: false },
  MAX_CONCURRENT_RUNS: { default: 3, min: 1, max: 10, integer: true },
  MAX_QUEUED_RUNS: { default: 28, min: 7, max: 100, integer: true },
  AI_CONCURRENCY: { default: 12, min: 1, max: 16, integer: true },
  AI_MAX_RETRIES: { default: 3, min: 0, max: 5, integer: true },
  AI_CALL_TIMEOUT_MS: { default: 60_000, min: 10_000, max: 120_000, integer: true },
  AGENT_TEMPERATURE: { default: 0.9, min: 0, max: 1.5, integer: false },
  ANALYST_TEMPERATURE: { default: 0.4, min: 0, max: 1.5, integer: false },
  WRITER_TEMPERATURE: { default: 0.4, min: 0, max: 1.5, integer: false },
  MAX_SEED_CHARS: { default: 300_000, min: 1, integer: true },
  MAX_SEEDS: { default: 20, min: 1, integer: true },
  MAX_ENTITIES: { default: 2_000, min: 1, integer: true },
  CHUNK_TOKENS: { default: 3_000, min: 1_000, max: 6_000, integer: true },
  CHUNK_OVERLAP_TOKENS: { default: 200, min: 0, max: 500, integer: true },
  DEFAULT_MAX_ACTIVE_PER_ROUND: { default: 40, min: 5, max: 120, integer: true },
  FEED_HALF_LIFE_HOURS: { default: 12, min: 1, max: 72, integer: false },
} as const satisfies Readonly<Record<string, NumericTunable>>;

export type EnvTunableKey = keyof typeof ENV_TUNABLES;

/** Embedded PGlite data directory when PGLITE_DIR is unset. */
export const DEFAULT_PGLITE_DIR = "./.data/pglite";

/** Model per role when AI_MODEL_AGENT / AI_MODEL_ANALYST / AI_MODEL_WRITER are unset (ENGINE.md 0.4). */
export const DEFAULT_MODELS = {
  agent: "claude-haiku-5-5",
  analyst: "claude-sonnet-5-5",
  writer: "claude-sonnet-5-5",
} as const;

/** LOG_LEVEL when unset or invalid. */
export const DEFAULT_LOG_LEVEL = "info";

/**
 * Fixed API limits (API.md section 1.6), keyed by the `details.limit` name a LIMIT_EXCEEDED error
 * carries. Env-overridable limits (MAX_SEEDS, MAX_SEED_CHARS, MAX_QUEUED_RUNS, MAX_AGENTS, MAX_ROUNDS,
 * MAX_REPLICAS, the cost caps) are read through `getEnv()`; the per-file upload cap is
 * `INGEST_LIMITS.maxUploadBytes`. Values below a minimum are 400 through Zod; above a cap, 422 (PD-6).
 */
export const API_LIMITS = {
  /** One seeds request (several files), under Vercel's 4.5 MB body cap and above one 4 MiB file (PD-3). */
  MAX_UPLOAD_REQUEST_BYTES: 4_400_000,
  /** Every JSON body except seed uploads. */
  MAX_JSON_BODY_BYTES: 1_048_576,
  /** Events per run group. */
  MAX_EVENTS: 24,
  /** A run's `maxActivePerRound`: the same ceiling as the env default. */
  MAX_ACTIVE_PER_ROUND: ENV_TUNABLES.DEFAULT_MAX_ACTIVE_PER_ROUND.max,
  /** Simulated hours in one round of a custom schedule. */
  MAX_ROUND_HOURS: 48,
  /** User turns in one interview chat. */
  MAX_CHAT_TURNS: 40,
  MAX_PANEL_AGENTS: 300,
  MAX_PANEL_QUESTIONS: 20,
  /** Run groups compared in one report (the first is the baseline). */
  MAX_REPORT_GROUPS: 4,
  /** Entities returned by the knowledge-graph endpoint, and facts listed with them. */
  GRAPH_NODE_LIMIT: 2_000,
  GRAPH_FACT_LIMIT: 100,
  /** Job events per replica-status poll (`logLimit` default and maximum). */
  LOG_PAGE_DEFAULT: 100,
  LOG_PAGE_MAX: 200,
  /** Posts returned by one incremental (`afterSeq`) feed poll. */
  LIVE_POSTS_MAX: 100,
  /** How long the example pipeline waits for its stages inside one request (`after()` is bounded by the route's `maxDuration`, 300 s). */
  EXAMPLE_WAIT_MS: 240_000,
  /** In the single-process inline setup the world build is CPU-bound; a short pause lets the browser reach the hub first. */
  EXAMPLE_GRACE_MS: 4_000,
} as const satisfies Readonly<Record<string, number>>;

/** Job progress timing (ARCHITECTURE.md sections 9.3 and 11); fixed, not environment-tunable. */
export const JOB_LIMITS = {
  /** Clients poll job progress at this interval while it changes (API.md section 1.4). */
  pollIntervalMs: 2_500,
  /** A running subject whose progress has not moved for this long is reported as stalled. */
  stallThresholdMs: 300_000,
} as const;

/** Seed ingest bounds (API.md section 1.6, ARCHITECTURE.md sections 10.2-10.3); fixed, not env. */
export const INGEST_LIMITS = {
  /** Upload body cap, below Vercel's 4.5 MB request-body limit. */
  maxUploadBytes: 4_194_304,
  /** Sum of the uncompressed sizes of all DOCX entries, declared and really inflated (zip-bomb guard). */
  maxDocxUncompressedBytes: 10_485_760,
  /** ZIP entries a DOCX may hold (each is inflated once to measure it). */
  maxDocxEntries: 1_000,
  /** Pages a PDF may have. */
  maxPdfPages: 200,
  /** Inflated bytes of a PDF's FlateDecode streams other than declared images (one shared budget). */
  maxPdfInflatedBytes: 67_108_864,
  /** Inflated bytes of a PDF's FlateDecode streams declared as images (their own shared budget). */
  maxPdfImageInflatedBytes: 134_217_728,
  /** Streams a PDF may hold (each FlateDecode one is inflated once to measure it). */
  maxPdfStreams: 4_000,
  urlFetchTimeoutMs: 10_000,
  /** Least time one vetted address gets to answer before the next is tried (its slice of the rest). */
  urlFetchMinAttemptMs: 2_000,
  /** Cap on the decompressed response body. */
  urlFetchMaxBytes: 5_242_880,
  urlFetchMaxRedirects: 3,
  urlFetchPorts: [80, 443, 8080, 8443],
  urlFetchContentTypes: ["text/html", "application/xhtml+xml", "text/plain", "text/markdown"],
  /** Characters of HTML parsed, below the 5 MB download cap: parsing costs far more than reading. */
  htmlParseMaxChars: 3_145_728,
  /** Element nesting and element count accepted before linkedom parses a page (deep trees are quadratic). */
  maxHtmlDepth: 100,
  maxHtmlElements: 100_000,
  /** Elements above which Readability is skipped for the plain body text (its scoring is super-linear). */
  maxReadabilityElements: 12_000,
  /**
   * Sum of every element's depth above which Readability is skipped too: its cost grows with how deep
   * the elements sit (about 10 microseconds per unit), which a count of elements alone does not see.
   */
  maxReadabilityDepthSum: 15_000,
  /** Nodes (elements, text runs and comments) above which Readability is skipped: it walks them all, repeatedly. */
  maxReadabilityNodes: 4_000,
  /** Comments a page may hold before linkedom parses it (a flood of them is parse and Readability cost without text). */
  maxHtmlComments: 20_000,
  /** Token estimate used for chunking (ENGINE.md section 2.1). */
  charsPerToken: 4,
} as const satisfies Readonly<Record<string, number | readonly (number | string)[]>>;
