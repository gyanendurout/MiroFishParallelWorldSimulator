import { cn } from "@/lib/utils";

import { NO_ANSWER_TEXT } from "../chat-model";

type ChatTurnProps = Readonly<{
  role: "user" | "assistant";
  /** Without the leading @. */
  handle: string;
  text: string;
  streaming?: boolean;
}>;

/**
 * UI §5.7: an editorial Q&A turn, not a bubble. Text is rendered as plain text nodes (React escapes it): agent
 * output is never interpreted as HTML or Markdown.
 */
export function ChatTurn({ role, handle, text, streaming = false }: ChatTurnProps) {
  if (role === "user") {
    return (
      <article className="flex flex-col gap-1">
        <p className="readout text-xs tracking-wide text-muted-foreground uppercase">You</p>
        <p className="text-md break-words whitespace-pre-wrap">{text}</p>
      </article>
    );
  }
  const empty = text === "" && !streaming;
  return (
    <article className="flex flex-col gap-1 border-l-2 border-world pl-4">
      <p className="readout text-xs tracking-wide text-world-ink uppercase">@{handle} · SIMULATED</p>
      <p className={cn("font-serif text-prose break-words whitespace-pre-wrap", empty && "text-muted-foreground")}>
        {empty ? NO_ANSWER_TEXT : text}
        {streaming ? (
          <span aria-hidden className="ml-0.5 inline-block h-[1em] w-2 bg-world align-text-bottom motion-safe:animate-breathe" />
        ) : null}
      </p>
    </article>
  );
}
