import type { LlmCallRecord, LlmCallRow, OnLlmCall } from "./types";

/** Prompt and completion text are stored only with LOG_PROMPTS=true, and then truncated (ARCHITECTURE.md 10.8). */
export const PROMPT_LOG_MAX_CHARS = 32_000;

const clip = (text: string | null): string | null =>
  text === null ? null : text.slice(0, PROMPT_LOG_MAX_CHARS);

export function toLlmCallRow(record: LlmCallRecord, logPrompts: boolean): LlmCallRow {
  const { ref, promptText, completionText, ...call } = record;
  return {
    ...call,
    scenarioId: ref.scenarioId,
    refType: ref.refType,
    refId: ref.refId,
    worldId: ref.worldId ?? null,
    runId: ref.runId ?? null,
    reportId: ref.reportId ?? null,
    interviewId: ref.interviewId ?? null,
    promptText: logPrompts ? clip(promptText) : null,
    completionText: logPrompts ? clip(completionText) : null,
  };
}

export interface LlmCallSink {
  /** Bound to the llm_calls repository by the engine context (lib/ai has no database access). */
  insert(rows: readonly LlmCallRow[]): Promise<unknown>;
}

/** The `onCall` callback of the AI client: one llm_calls row per attempt, written as it happens. */
export function createLlmCallRecorder(
  sink: LlmCallSink,
  options: { readonly logPrompts: boolean },
): OnLlmCall {
  return async (record) => {
    await sink.insert([toLlmCallRow(record, options.logPrompts)]);
  };
}
