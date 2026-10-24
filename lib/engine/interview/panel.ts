import { priceFor } from "@/lib/ai/cost";
import { getEnv, type Env } from "@/lib/config/env";
import { modelForRole } from "@/lib/config/models";
import type { PanelAnswerRecord, PanelQuestion, PanelResults, QuestionStats } from "@/lib/engine/schemas";

import { ACTIVATION } from "../constants";
import { mean, quantile } from "../math";

/** D43 token assumptions per panel call (agent answers, analyst mapping per batch of 20). */
const PANEL_TOKENS = { answerCached: 850, answerIn: 400, answerInPerQuestion: 60, answerOutPerQuestion: 160, mapIn: 1_000, mapInPerAnswer: 200, mapOutPerAnswer: 40 } as const;
const REPRESENTATIVES = 3;
type QuestionResult = PanelResults["questions"][string];

/** Answers per agent: one per question, one per Gabor-Granger rung. */
export const questionCount = (questions: readonly PanelQuestion[]): number => questions.reduce((n, q) => n + (q.type === "price_gg" ? (q.prices?.length ?? 1) : 1), 0);

/** Facade (addendum G4): calls and USD for a panel before it is created, priced at the configured models (price table even in mock mode). */
export function estimatePanelCost(questions: readonly PanelQuestion[], agentCount: number, env: Env = getEnv()): { calls: number; usd: number } {
  const q = questionCount(questions);
  const batches = Math.ceil(agentCount / ACTIVATION.batchSize);
  const agent = priceFor(modelForRole(env, "agent"), env.AI_MODEL_PRICES_JSON).price;
  const analyst = priceFor(modelForRole(env, "analyst"), env.AI_MODEL_PRICES_JSON).price;
  const answer = (PANEL_TOKENS.answerCached * agent.cacheRead + (PANEL_TOKENS.answerIn + q * PANEL_TOKENS.answerInPerQuestion) * agent.input + q * PANEL_TOKENS.answerOutPerQuestion * agent.output) / 1e6;
  const perBatch = Math.min(agentCount, ACTIVATION.batchSize) * q;
  const map = ((PANEL_TOKENS.mapIn + perBatch * PANEL_TOKENS.mapInPerAnswer) * analyst.input + perBatch * PANEL_TOKENS.mapOutPerAnswer * analyst.output) / 1e6;
  return { calls: agentCount + batches, usd: Number((agentCount * answer + batches * map).toFixed(6)) };
}

function stats(q: PanelQuestion, rows: readonly PanelAnswerRecord[]): QuestionStats {
  const values = rows.map((r) => r.value).filter((v): v is number => v !== null);
  const label = (v: number): string => (q.type === "choice" ? (q.options?.[v] ?? String(v)) : String(v));
  const counts = values.reduce((m, v) => m.set(label(v), (m.get(label(v)) ?? 0) + 1), new Map<string, number>());
  const fivePoint = q.type === "scale" && q.scale !== undefined && q.scale.max - q.scale.min === 4;
  return {
    n: q.type === "open" ? rows.filter((r) => r.text.trim() !== "").length : values.length, mean: q.type === "scale" || q.type === "yesno" ? mean(values) : null,
    top2Box: fivePoint && values.length > 0 ? values.filter((v) => v >= (q.scale?.max ?? 5) - 1).length / values.length : null,
    distribution: Object.fromEntries([...counts.entries()].toSorted((a, b) => a[0].localeCompare(b[0], "en", { numeric: true })).map(([k, c]) => [k, c / values.length])),
  };
}

/** Three answers closest to the segment median (ties: agent index); the first three by index when nothing is numeric. */
function representatives(rows: readonly PanelAnswerRecord[]): { agentId: string; text: string }[] {
  const values = rows.map((r) => r.value).filter((v): v is number => v !== null);
  const median = quantile(values, 0.5);
  return rows.toSorted((a, b) => (median === null ? 0 : Math.abs((a.value ?? Infinity) - median) - Math.abs((b.value ?? Infinity) - median)) || a.agentIndex - b.agentIndex)
    .slice(0, REPRESENTATIVES).map((r) => ({ agentId: r.agentId, text: r.text }));
}

/** ENGINE §18.3 step 4: overall and per segment n, distribution, mean, top-2-box, representatives (Phase 1 QuestionResultSchema). */
export function questionStats(q: PanelQuestion, rows: readonly PanelAnswerRecord[]): QuestionResult {
  const segments = [...new Set(rows.map((r) => r.segmentId ?? "unknown"))].sort();
  const of = (seg: string): PanelAnswerRecord[] => rows.filter((r) => (r.segmentId ?? "unknown") === seg);
  return {
    overall: stats(q, rows), bySegment: Object.fromEntries(segments.map((seg) => [seg, stats(q, of(seg))])),
    representatives: Object.fromEntries(segments.map((seg) => [seg, representatives(of(seg))])),
  };
}
