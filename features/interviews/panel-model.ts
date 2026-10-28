export type QuestionType = "scale" | "yesno" | "choice" | "open" | "price_psm" | "price_gg";
export type QuestionDraft = Readonly<{
  id: string;
  block?: string;
  type: QuestionType;
  text: string;
  scale?: Readonly<{ min: number; max: number; anchors: readonly string[] }>;
  options?: readonly string[];
  choiceMode?: "single" | "best_worst";
  prices?: readonly number[];
  productLabel?: string;
}>;
export type PanelSelection =
  | Readonly<{ mode: "all" }>
  | Readonly<{ mode: "quota"; perSegment: Readonly<Record<string, number>> }>
  | Readonly<{ mode: "random"; k: number }>;
type SegmentSize = Readonly<{ id: string; agents: number }>;
type Ladder =
  | Readonly<{ ok: true; prices: readonly number[] }>
  | Readonly<{ ok: false; error: string }>;

const MIN_PRICES = 3;
const MAX_PRICES = 8;
const MAX_OPTIONS = 8;
const MIN_PROMPT = 5;
const MAX_PROMPT = 400;
const MAX_ID_CHARS = 32;
const CENTS = 100;
const STEP_EPSILON = 1e-9;

/** UI §5.7: price questions ask for floor, ceiling and step; EN §18.2 allows 3–8 ascending prices. */
export function priceLadder(floor: number, ceiling: number, step: number): Ladder {
  if (!(floor > 0 && ceiling > floor && step > 0)) {
    return { ok: false, error: "Set a floor, a higher ceiling and a step above $0." };
  }
  const count = Math.floor((ceiling - floor) / step + STEP_EPSILON) + 1;
  if (count < MIN_PRICES) return { ok: false, error: "Use at least 3 prices (lower the step)." };
  if (count > MAX_PRICES) return { ok: false, error: "Use at most 8 prices (raise the step)." };
  const prices = Array.from(
    { length: count },
    (_, index) => Math.round((floor + index * step) * CENTS) / CENTS,
  );
  if (!isLadder(prices)) return { ok: false, error: "Use a step of at least $0.01." };
  return { ok: true, prices };
}

export const isLadder = (prices: readonly number[] | undefined): boolean =>
  prices !== undefined &&
  prices.length >= MIN_PRICES &&
  prices.length <= MAX_PRICES &&
  prices.every((price, index) => price > 0 && (index === 0 || price > (prices[index - 1] ?? 0)));

/** Mirrors PanelQuestionSchema so problems show on the card before R27 rejects them. */
export function questionProblem(question: QuestionDraft): string | null {
  const length = question.text.trim().length;
  if (length < MIN_PROMPT || length > MAX_PROMPT) return "Write a prompt of 5–400 characters.";
  const optionCount = question.options?.length ?? 0;
  const scale = question.scale;
  if (question.type === "scale" && !(scale && scale.min < scale.max && scale.anchors.length >= 2)) {
    return "Give the scale a range and at least two labels.";
  }
  if (question.type === "choice" && optionCount < 2) return "Add at least two options.";
  if (question.type === "choice" && optionCount > MAX_OPTIONS) return "Use at most 8 options.";
  if (question.type === "choice" && question.options?.some((option) => option.trim() === "")) {
    return "Fill in or remove the empty options.";
  }
  if (question.type === "price_gg" && !isLadder(question.prices)) {
    return "Use 3–8 ascending prices.";
  }
  return null;
}

/** The first problem of the whole form (disables Run panel and says why). */
export function formProblem(
  questions: readonly QuestionDraft[],
  agents: number,
): string | null {
  if (questions.length === 0) return "Add at least one question.";
  if (questions.length > 20) return "Use at most 20 questions.";
  if (agents < 1) return "Choose at least one agent.";
  const index = questions.findIndex((question) => questionProblem(question) !== null);
  const problem = index < 0 ? null : questionProblem(questions[index] as QuestionDraft);
  return problem === null ? null : `Question ${index + 1}: ${problem}`;
}

/** G4: the builder states the size; the cost estimate comes from the dry run. */
export function panelAgents(selection: PanelSelection, segments: readonly SegmentSize[]): number {
  const total = segments.reduce((sum, segment) => sum + segment.agents, 0);
  switch (selection.mode) {
    case "all":
      return total;
    case "random":
      return Math.min(selection.k, total);
    case "quota":
      return segments.reduce(
        (sum, segment) => sum + Math.min(segment.agents, selection.perSegment[segment.id] ?? 0),
        0,
      );
  }
}

export function sizeLine(agents: number, questions: number): string {
  const agentWord = agents === 1 ? "agent" : "agents";
  const questionWord = questions === 1 ? "question" : "questions";
  return `${agents} ${agentWord} × ${questions} ${questionWord} = ${agents * questions} answers`;
}

export function moveQuestion<Q>(questions: readonly Q[], index: number, delta: -1 | 1): Q[] {
  const from = questions[index];
  const to = questions[index + delta];
  if (from === undefined || to === undefined) return [...questions];
  return questions.map((question, i) => {
    if (i === index) return to;
    return i === index + delta ? from : question;
  });
}

/** Question ids are unique inside a panel; a repeated bank module gets `-2`, `-3`, … (slug, ≤ 32 chars). */
export function uniqueQuestionId(wanted: string, taken: ReadonlySet<string>): string {
  if (!taken.has(wanted)) return wanted;
  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`;
    const candidate = `${wanted.slice(0, MAX_ID_CHARS - suffix.length)}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** Appends questions with fresh ids; existing questions are untouched. */
export function appendQuestions(
  existing: readonly QuestionDraft[],
  added: readonly QuestionDraft[],
): QuestionDraft[] {
  const taken = new Set(existing.map((question) => question.id));
  const next = added.map((question) => {
    const id = uniqueQuestionId(question.id, taken);
    taken.add(id);
    return { ...question, id };
  });
  return [...existing, ...next];
}

const DEFAULT_SCALE = { min: 1, max: 5, anchors: ["Not at all", "Completely"] } as const;

/** A blank custom question of the given type with the fields its type needs. */
export function blankQuestion(type: QuestionType, existing: readonly QuestionDraft[]): QuestionDraft {
  const id = uniqueQuestionId(`custom-${type.replace("_", "-")}`, new Set(existing.map((q) => q.id)));
  const base = { id, type, text: "" };
  switch (type) {
    case "scale":
      return { ...base, scale: DEFAULT_SCALE };
    case "choice":
      return { ...base, options: ["", ""], choiceMode: "single" };
    case "price_gg":
      return { ...base, prices: [] };
    case "price_psm":
      return { ...base, productLabel: "this product" };
    default:
      return base;
  }
}

type PanelForm = Readonly<{
  title: string;
  selection: PanelSelection;
  questions: readonly QuestionDraft[];
}>;
type PanelTarget = Readonly<{ runGroupId: string; replicaIndex: number; requestId: string }>;

function toWireSelection(selection: PanelSelection) {
  return selection.mode === "quota" ? { ...selection, perSegment: { ...selection.perSegment } } : selection;
}

/** A draft question as the wire shape: arrays copied, since the wire types are mutable. */
function toWireQuestion(question: QuestionDraft) {
  const { scale, options, prices, ...rest } = question;
  return {
    ...rest,
    ...(scale ? { scale: { ...scale, anchors: [...scale.anchors] } } : {}),
    ...(options ? { options: [...options] } : {}),
    ...(prices ? { prices: [...prices] } : {}),
  };
}

/** R27 body; `dryRun` asks for the estimate only (addendum G4). */
export function toCreatePanelBody(form: PanelForm, target: PanelTarget, dryRun = false) {
  return {
    requestId: target.requestId,
    runGroupId: target.runGroupId,
    replicaIndex: target.replicaIndex,
    title: form.title.trim() || undefined,
    selection: toWireSelection(form.selection),
    questions: form.questions.map(toWireQuestion),
    ...(dryRun ? { dryRun: true as const } : {}),
  };
}
export type CreatePanelBody = ReturnType<typeof toCreatePanelBody>;

type IssueLike = Readonly<{ path: string; message: string }>;

/** R27 VALIDATION issues (`questions.2.text`) grouped by question index; other paths land under -1. */
export function issuesByQuestion(issues: readonly IssueLike[]): Map<number, string[]> {
  const grouped = new Map<number, string[]>();
  for (const issue of issues) {
    const match = /^questions\.(\d+)(?:\.|$)/.exec(issue.path);
    const index = match ? Number(match[1]) : -1;
    grouped.set(index, [...(grouped.get(index) ?? []), issue.message]);
  }
  return grouped;
}

/** A question-bank question as an editable draft (the bank is frozen; arrays are copied). */
export function toDraft(question: {
  id: string;
  block?: string;
  type: QuestionType;
  text: string;
  scale?: { min: number; max: number; anchors: readonly string[] };
  options?: readonly string[];
  choiceMode?: "single" | "best_worst";
  prices?: readonly number[];
  productLabel?: string;
}): QuestionDraft {
  return {
    ...question,
    scale: question.scale && { ...question.scale, anchors: [...question.scale.anchors] },
    options: question.options && [...question.options],
    prices: question.prices && [...question.prices],
  };
}

/** `details.issues` of a VALIDATION envelope, or nothing for any other shape. */
export function issuesOf(details: unknown): { path: string; message: string }[] {
  const issues = (details as { issues?: unknown } | null | undefined)?.issues;
  if (!Array.isArray(issues)) return [];
  return issues.flatMap((issue: unknown) => {
    const { path, message } = (issue ?? {}) as { path?: unknown; message?: unknown };
    return typeof path === "string" && typeof message === "string" ? [{ path, message }] : [];
  });
}
