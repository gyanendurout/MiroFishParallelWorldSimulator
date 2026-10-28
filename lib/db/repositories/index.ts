import { getDb, type Database, type Transaction } from "../client";

import * as agents from "./agents";
import * as health from "./health";
import * as interviews from "./interviews";
import * as jobEvents from "./job-events";
import * as knowledge from "./knowledge";
import * as llmCalls from "./llm-calls";
import * as narratives from "./narratives";
import * as posts from "./posts";
import * as reports from "./reports";
import * as rounds from "./rounds";
import * as runData from "./run-data";
import * as runGroups from "./run-groups";
import * as runs from "./runs";
import * as scenarioStats from "./scenario-stats";
import * as scenarios from "./scenarios";
import * as seeds from "./seed-documents";
import * as staging from "./staging";
import * as worlds from "./worlds";

/** A database handle or an open transaction; every repository function takes it first. */
export type DbOrTx = Database | Transaction;

/**
 * The repository registry (ARCHITECTURE.md section 7.3): aggregate -> method -> function. Functions
 * keep descriptive names in their files; the keys are the API used by commands and jobs. To add a
 * method, export the function from its aggregate's file and register it here.
 */
const REGISTRY = {
  scenarios: {
    insert: scenarios.createScenario,
    findById: scenarios.getScenario,
    findByRequestId: scenarios.findScenarioByRequestId,
    findByExampleKey: scenarios.findScenarioByExampleKey,
    list: scenarios.listScenarios,
    update: scenarios.updateScenario,
    transition: scenarios.transitionScenario,
    remove: scenarios.deleteScenario,
    lockForUpdate: scenarios.lockScenario,
    summaryOf: scenarioStats.scenarioSummary,
    listStats: scenarioStats.scenarioListStats,
    activeJobCount: scenarioStats.activeJobCount,
    rowCounts: scenarioStats.scenarioRowCounts,
  },
  seeds: {
    insert: seeds.insertSeed,
    insertChecked: seeds.insertSeedDocument,
    findById: seeds.getSeedDocument,
    listByScenario: seeds.listSeedDocuments,
    remove: seeds.deleteSeedDocument,
    markExtracted: seeds.markSeedsExtracted,
  },
  knowledge: {
    replace: knowledge.replaceKnowledge,
    listEntities: knowledge.listEntities,
    listRelations: knowledge.listRelations,
    listFacts: knowledge.listFacts,
    upsertStaging: staging.upsertStaging,
    listStaging: staging.listStaging,
    clearStaging: staging.clearStaging,
  },
  worlds: {
    insert: worlds.createWorld,
    findById: worlds.getWorld,
    findByRequestId: worlds.findWorldByRequestId,
    lockForUpdate: worlds.lockWorld,
    listByScenario: worlds.listWorlds,
    update: worlds.updateWorld,
    addCost: worlds.addWorldCost,
    transition: worlds.transitionWorld,
    clearPopulation: worlds.clearWorldPopulation,
  },
  agents: {
    upsertMany: agents.upsertAgents,
    listByWorld: agents.listAgents,
    findById: agents.getAgent,
    findByIds: agents.getAgentsByIds,
    page: agents.pageAgents,
    listActors: agents.listActorAgents,
    insertFollows: agents.insertFollows,
    listFollows: agents.listFollows,
  },
  communities: {
    upsertMany: agents.upsertCommunities,
    listByWorld: agents.listCommunities,
  },
  runGroups: {
    insert: runGroups.insertRunGroup,
    createWithReplicas: runGroups.createRunGroup,
    findById: runGroups.getRunGroup,
    findByRequestId: runGroups.findRunGroupByRequestId,
    countByWorld: runGroups.countRunGroupsByWorld,
    listByScenario: runGroups.listRunGroups,
    update: runGroups.updateRunGroup,
    recomputeStatus: runGroups.recomputeGroupStatus,
    addRunCost: runData.addGroupCostOfRun,
  },
  runs: {
    insertMany: runs.insertRuns,
    findById: runs.getRun,
    findHeader: runs.getRunHeader,
    lockForUpdate: runs.lockRun,
    listByGroup: runs.listRuns,
    update: runs.updateRun,
    transition: runs.transitionRun,
    mergeProgress: runs.mergeRunProgress,
    requestCancel: runs.requestCancel,
    isCancelRequested: runs.isCancelRequested,
    addCost: runs.addRunCost,
    countActive: runs.countActiveRuns,
    claimDispatchSlots: runs.claimDispatchSlots,
    listDispatchedQueued: runs.listDispatchedQueuedRuns,
    updateState: runData.updateRunState,
  },
  runEvents: {
    insertMany: runGroups.insertRunEvents,
    listByGroup: runGroups.listRunEvents,
  },
  runRounds: {
    insertPending: rounds.insertPendingRounds,
    update: rounds.updateRound,
    listRange: rounds.listRoundRange,
    latestSettled: rounds.latestSettledRound,
    reset: runData.resetRunRound,
    clearTurns: runData.clearRoundTurns,
  },
  agentStates: {
    upsertMany: rounds.upsertAgentStates,
    listByRound: rounds.listAgentStates,
    historyOf: rounds.listAgentStateHistory,
    pageByRound: rounds.pageAgentStates,
  },
  narratives: {
    replaceRound: narratives.replaceNarratives,
    listByRun: narratives.listNarratives,
  },
  posts: {
    upsertMany: posts.upsertPosts,
    findByIds: posts.getPostsByIds,
    list: posts.listPosts,
    withAuthors: posts.attachPostViews,
    listInRounds: posts.listRunPostsInRounds,
    upsertReactions: posts.upsertReactions,
    upsertExposures: posts.upsertExposures,
    listRecentExposures: posts.listRecentExposures,
    recountCounters: posts.recountPostCounters,
    listReactions: runData.listRunReactions,
    listExposures: runData.listRunExposures,
    setHotScores: posts.setHotScores,
    listTemplates: posts.listSeedTemplates,
    materializeSeeds: posts.materializeSeedPosts,
  },
  reports: {
    insert: reports.createReport,
    findById: reports.getReport,
    findHeader: reports.getReportHeader,
    findByRequestId: reports.findReportByRequestId,
    listByRunGroup: reports.listReportsByRunGroup,
    lockForUpdate: reports.lockReport,
    listByScenario: reports.listReports,
    update: reports.updateReport,
    setProgress: reports.setReportProgress,
    upsertSection: reports.upsertReportSection,
    transition: reports.transitionReport,
  },
  interviews: {
    insert: interviews.createInterview,
    findById: interviews.getInterview,
    findHeader: interviews.getInterviewHeader,
    findByRequestId: interviews.findInterviewByRequestId,
    lockForUpdate: interviews.lockInterview,
    hasCompletedPricePanel: interviews.hasCompletedPricePanel,
    listByScenario: interviews.listInterviewsByScenario,
    listByRunGroup: interviews.listInterviewsByRunGroup,
    appendTurns: interviews.appendChatTurns,
    appendUserTurn: interviews.appendUserTurn,
    nextPanelOrdinal: interviews.nextPanelOrdinal,
    update: interviews.updateInterview,
    setProgress: interviews.setInterviewProgress,
    transition: interviews.transitionInterview,
  },
  llmCalls: {
    insertMany: llmCalls.insertLlmCalls,
    insertOnce: llmCalls.insertLlmCallsOnce,
    sumByRun: llmCalls.sumRunCost,
    lastOutcomes: llmCalls.lastCallOutcomes,
    spendSummary: llmCalls.spendSummary,
    listByRun: runData.listRunLlmCalls,
    costsByRun: runData.listRunCallCosts,
    sumByRef: runData.sumLedger,
  },
  jobEvents: {
    append: jobEvents.appendJobEvent,
    appendStatus: jobEvents.appendStatusChange,
    countStatus: jobEvents.countStatusChanges,
    list: jobEvents.listJobEvents,
    listByRun: jobEvents.listJobEventsByRun,
    latestSeqByGroup: jobEvents.latestGroupJobSeq,
  },
  health: {
    check: health.checkDatabase,
  },
} as const;

type BoundMethods<M> = {
  readonly [K in keyof M]: M[K] extends (db: Database, ...args: infer A) => infer R
    ? (...args: A) => R
    : never;
};
export type Repositories = {
  readonly [K in keyof typeof REGISTRY]: BoundMethods<(typeof REGISTRY)[K]>;
} & {
  /** Runs `fn` in one database transaction with repositories bound to it. */
  readonly transaction: <T>(fn: (tx: Repositories) => Promise<T>) => Promise<T>;
};

type AnyDbFunction = (db: Database, ...args: unknown[]) => unknown;

function bindMethods(db: DbOrTx, methods: Readonly<Record<string, AnyDbFunction>>) {
  return Object.fromEntries(
    Object.entries(methods).map(([name, fn]) => [name, (...args: unknown[]) => fn(db, ...args)]),
  );
}

/** Repositories bound to `db` (a handle or a transaction). */
export function createRepositories(db: DbOrTx): Repositories {
  const registry = REGISTRY as unknown as Record<string, Record<string, AnyDbFunction>>;
  const bound = Object.fromEntries(
    Object.entries(registry).map(([aggregate, methods]) => [aggregate, bindMethods(db, methods)]),
  );
  const transaction = <T>(fn: (tx: Repositories) => Promise<T>): Promise<T> =>
    db.transaction((tx) => fn(createRepositories(tx)));
  return { ...bound, transaction } as unknown as Repositories;
}

/** Repositories on the process-wide database (`getDb()`). */
export async function getRepositories(): Promise<Repositories> {
  return createRepositories(await getDb());
}

export type * from "./agents";
export type * from "./health";
export type * from "./interviews";
export type * from "./job-events";
export type * from "./knowledge";
export type * from "./llm-calls";
export type * from "./narratives";
export type * from "./posts";
export type * from "./reports";
export type * from "./rounds";
export type * from "./run-data";
export type * from "./run-groups";
export type * from "./runs";
export type * from "./scenario-stats";
export type * from "./scenarios";
export type * from "./seed-documents";
export type * from "./staging";
export type * from "./worlds";
export { createOnce, isUniqueViolation, requireRow } from "./create-once";
