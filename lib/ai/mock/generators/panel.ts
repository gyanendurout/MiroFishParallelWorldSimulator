import type { PanelAnswersLLM, PanelMappingLLM } from "@/lib/engine/schemas/interview";
import { clamp01 } from "@/lib/engine/schemas/normalize";
import { createRng, type Rng } from "@/lib/utils/rng";

import type {
  InterviewChatMock,
  PanelAnswerMock,
  PanelMapMock,
  PanelMockAgent,
  PanelMockQuestion,
} from "../contexts";
import { LIKELIHOOD_WORDS } from "../phrases";

/** One mapped value per answer id; Gabor-Granger rungs use `<questionId>@<price>`. */
export interface PanelValue {
  readonly questionId: string;
  readonly value: number | null;
  readonly values: readonly number[] | null;
}

const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));
const argmax = (xs: readonly number[]): number =>
  xs.reduce((best, x, i) => (x > (xs[best] ?? -Infinity) ? i : best), 0);
const argmin = (xs: readonly number[]): number =>
  xs.reduce((best, x, i) => (x < (xs[best] ?? Infinity) ? i : best), 0);

function questionValues(
  q: PanelMockQuestion,
  agent: PanelMockAgent,
  base: number,
  rng: Rng,
): PanelValue[] {
  const ps = agent.priceSensitivity;
  switch (q.type) {
    case "scale": {
      const { min = 1, max = 5 } = q.scale ?? {};
      return [
        {
          questionId: q.id,
          value: Math.round(
            min + (max - min) * clamp01(0.5 + 0.5 * agent.sentiment + rng.normal(0, 0.1)),
          ),
          values: null,
        },
      ];
    }
    case "yesno":
      return [{ questionId: q.id, value: agent.sentiment > 0 ? 1 : 0, values: null }];
    case "choice": {
      const affinity = agent.affinities[q.id] ?? [];
      const values = q.choiceMode === "best_worst" ? [argmax(affinity), argmin(affinity)] : null;
      return [{ questionId: q.id, value: values ? null : argmax(affinity), values }];
    }
    case "price_psm": {
      const factor = 1 + 0.06 * (3 - ps);
      const prices = [0.45, 0.75, 1.05, 1.35].map((m) =>
        Math.round(base * m * factor * (1 + rng.normal(0, 0.05))),
      );
      return [{ questionId: q.id, value: null, values: prices.toSorted((a, b) => a - b) }];
    }
    case "price_gg": {
      const wtp = base * (1 + 0.1 * (3 - ps) + 0.3 * agent.intent);
      return (q.prices ?? []).map((p) => ({
        questionId: `${q.id}@${p}`,
        value: 5 - Math.round(4 * sigmoid((p - wtp) / (0.15 * wtp))),
        values: null,
      }));
    }
    case "open":
      return [{ questionId: q.id, value: null, values: null }];
  }
}

/** Values first (ENGINE.md section 19); both panel purposes draw them from the same per-agent stream. */
export function panelValues(
  agent: PanelMockAgent,
  questions: readonly PanelMockQuestion[],
  basePrice: number,
  valueSeedKey: string,
): PanelValue[] {
  const rng = createRng(`${valueSeedKey}:${agent.ref}`);
  return questions.flatMap((q) => questionValues(q, agent, basePrice, rng));
}

function verbalise(q: PanelMockQuestion | undefined, v: PanelValue): string {
  if (!q) return "No answer.";
  const [tc, ch, ex, te] = v.values ?? [];
  switch (q.type) {
    case "scale":
      return `I'd say ${v.value ?? "?"} out of ${q.scale?.max ?? 5}.`;
    case "yesno":
      return v.value === 1 ? "Yes, I think so." : "No, not really.";
    case "choice":
      return v.values
        ? `Best: ${q.options?.[v.values[0] ?? 0] ?? "?"}. Worst: ${q.options?.[v.values[1] ?? 0] ?? "?"}.`
        : `I'd pick ${q.options?.[v.value ?? 0] ?? "the first option"}.`;
    case "price_psm":
      return `Too cheap below $${tc}, a bargain at $${ch}, getting expensive at $${ex}, too expensive at $${te}.`;
    case "price_gg":
      return `At $${v.questionId.split("@")[1]} I'm ${LIKELIHOOD_WORDS[v.value ?? 3]}.`;
    case "open":
      return "It depends on value for money and what other players say.";
  }
}

const baseId = (questionId: string): string => questionId.split("@")[0] ?? questionId;

/** ENGINE.md section 19 `panel_answer`: free text that verbalises the precomputed values. */
export function mockPanelAnswer(ctx: PanelAnswerMock): PanelAnswersLLM {
  const byId = new Map(ctx.questions.map((q) => [q.id, q]));
  const values = panelValues(ctx.agent, ctx.questions, ctx.basePrice, ctx.valueSeedKey);
  return {
    answers: values.map((v) => ({
      questionId: v.questionId,
      text: verbalise(byId.get(baseId(v.questionId)), v),
    })),
  };
}

/** ENGINE.md section 19 `panel_map`: recomputes the same values; it never parses the answer text. */
export function mockPanelMap(ctx: PanelMapMock): PanelMappingLLM {
  return {
    mappings: ctx.agents.flatMap((agent) =>
      panelValues(agent, ctx.questions, ctx.basePrice, ctx.valueSeedKey)
        .filter((v) => v.value !== null || v.values !== null)
        .map((v) => ({
          agentRef: agent.ref,
          questionId: v.questionId,
          value: v.value,
          values: v.values ? [...v.values] : null,
          label: v.value === null ? "mapped" : String(v.value),
          confidence: 0.9,
        })),
    ),
  };
}

/** ENGINE.md section 19 `interview_chat`: a templated answer; lib/ai/stream.ts (T2.10) streams it. */
export function mockChatAnswer(ctx: InterviewChatMock, rng: Rng): string {
  const vars = Object.entries(ctx.worldVariables)
    .map(([k, v]) => `${k} ${String(v)}`)
    .join(", ");
  const mood =
    ctx.sentiment > 0.15
      ? "I'm fairly positive."
      : ctx.sentiment < -0.15
        ? "Honestly, I'm not convinced."
        : "I'm still on the fence.";
  const opener = rng.pick(["Good question.", "Fair question.", "Let me think."]);
  return `${opener} ${mood} ${ctx.stanceText}${vars ? ` With ${vars}, ` : " "}${ctx.memorySummary ? `What stuck with me: ${ctx.memorySummary}` : "I haven't seen much yet."}`.trim();
}
