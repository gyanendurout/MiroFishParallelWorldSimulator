import type { UIMessage } from "ai";

type TurnLike = Readonly<{ id: string; role: "user" | "agent"; text: string }>;
type MessageLike = Readonly<{
  role: string;
  parts: readonly Readonly<{ type: string; text?: string }>[];
}>;
type PickerAgent = Readonly<{
  name: string;
  handle: string;
  segmentId: string | null;
  baseline: Readonly<{ sentiment: number }>;
}>;
export type PickerFilters = Readonly<{
  query: string;
  segment: string | null;
  sort: "name" | "stance-asc" | "stance-desc";
}>;

/** R28 transcript → useChat messages; an empty agent turn is a failed answer (API §4.1) and keeps its place. */
export function toUiMessages(transcript: readonly TurnLike[]): UIMessage[] {
  return transcript.map((turn) => ({
    id: turn.id,
    role: turn.role === "agent" ? ("assistant" as const) : ("user" as const),
    parts: [{ type: "text" as const, text: turn.text }],
  }));
}

export function messageText(message: MessageLike): string {
  return message.parts.map((part) => (part.type === "text" ? (part.text ?? "") : "")).join("");
}

/** R26 takes only the newest user text (Phase 3 H4). */
export function lastUserText(messages: readonly MessageLike[]): string {
  const last = messages.findLast((message) => message.role === "user");
  return last ? messageText(last).trim() : "";
}

export function suggestionsFor(variables: Readonly<Record<string, unknown>>): string[] {
  const price = typeof variables.price === "number" ? `$${variables.price}` : null;
  return price
    ? [
        `What would make you buy at ${price}?`,
        `Is ${price} fair for you?`,
        "What would make you switch?",
      ]
    : [
        "What did you notice this week?",
        "What would change your mind?",
        "Whose opinion do you trust here?",
      ];
}

const bare = (handle: string): string => handle.toLowerCase().replace(/^@/, "");

/** FR-INT-01: search on name or handle, one segment chip, sort by baseline stance (PD-36, G11). */
export function pickAgents<A extends PickerAgent>(
  agents: readonly A[],
  { query, segment, sort }: PickerFilters,
): A[] {
  const needle = bare(query.trim());
  const matches = agents.filter(
    (agent) =>
      (segment === null || agent.segmentId === segment) &&
      (needle === "" ||
        agent.name.toLowerCase().includes(needle) ||
        bare(agent.handle).includes(needle)),
  );
  if (sort === "name") return matches.toSorted((a, b) => a.name.localeCompare(b.name));
  const sign = sort === "stance-asc" ? 1 : -1;
  return matches.toSorted((a, b) => sign * (a.baseline.sentiment - b.baseline.sentiment));
}

export type ChatErrorKind = "limit" | "generic";
export const NO_ANSWER_TEXT = "No answer this time.";

/**
 * R26 answers pre-stream failures with a JSON envelope (API §4.1). Only the code decides what the page says: a
 * reached limit gets its own callout, everything else the generic line (provider details are never shown).
 */
export function chatErrorKind(body: unknown): ChatErrorKind {
  const code = (body as { error?: { code?: unknown } } | null)?.error?.code;
  return code === "LIMIT_EXCEEDED" ? "limit" : "generic";
}
