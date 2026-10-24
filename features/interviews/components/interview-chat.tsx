"use client";

import Link from "next/link";
import { ChevronLeftIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Callout } from "@/components/shared/callout";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";

import { messageText, suggestionsFor } from "../chat-model";
import type { ChatTurn as ChatTurnDto, PickerAgentDto, SegmentInfoDto } from "../contract-stub";
import { errorKindOf, useInterviewChat } from "../use-interview-chat";
import { ChatComposer } from "./chat-composer";
import { ChatHeader } from "./chat-header";
import { ChatTurn } from "./chat-turn";

const GENERIC_ERROR = "The agent could not answer. Try again.";
const LIMIT_ERROR = "This interview reached its limit. Start a new one with this agent.";
const EMPTY_HINT =
  "Answers come from this agent’s simulated memory and persona. Treat them as hypotheses, not quotes from real people.";

type InterviewChatProps = Readonly<{
  runGroupId: string;
  replicaIndex: number;
  started: boolean;
  agent: PickerAgentDto;
  segment: SegmentInfoDto | undefined;
  interviewId: string | null;
  transcript: readonly ChatTurnDto[];
  variables: Readonly<Record<string, unknown>>;
  /** Below 1024 px the picker is the first screen; this link returns to it. */
  backHref: string;
  onInterview: (interviewId: string) => void;
  onRestart: () => void;
}>;

/** UI §5.7: editorial transcript, suggestion chips, composer. Stream text is never read out token by token. */
export function InterviewChat(props: InterviewChatProps) {
  const { agent, segment, replicaIndex, started, variables } = props;
  const [announcement, setAnnouncement] = useState("");
  const firstName = agent.name.split(" ")[0] ?? agent.name;
  const chat = useInterviewChat({
    runGroupId: props.runGroupId,
    replicaIndex,
    agentId: agent.id,
    interviewId: props.interviewId,
    transcript: props.transcript,
    onInterview: props.onInterview,
    onSettled: (completed) => {
      if (completed) setAnnouncement((previous) => (previous === "Answer complete." ? "Answer complete. " : "Answer complete."));
    },
  });
  const { messages, status, error, sendMessage, stop, regenerate } = chat;
  const busy = status === "submitted" || status === "streaming";
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, status]);
  const errorKind = errorKindOf(error);
  const send = (text: string) => {
    setAnnouncement(`${firstName} is answering.`);
    void sendMessage({ text });
  };
  const last = messages.at(-1);
  const showSuggestions = !busy && (messages.length === 0 || last?.role === "assistant") && errorKind === null;
  return (
    <section aria-label={`Interview with ${agent.name}`} className="flex min-w-0 flex-col gap-5">
      <Link href={props.backHref} className={`${buttonVariants({ variant: "ghost", size: "sm" })} self-start lg:hidden`}>
        <ChevronLeftIcon aria-hidden />
        Agents
      </Link>
      <ChatHeader agent={agent} segment={segment} replicaIndex={replicaIndex} />
      <p role="status" className="sr-only">{announcement}</p>
      <div role="log" aria-label="Interview transcript" aria-live="off" className="flex flex-col gap-5">
        {messages.length === 0 ? <p className="max-w-[60ch] text-muted-foreground">{EMPTY_HINT}</p> : null}
        {messages.map((message, index) => (
          <ChatTurn
            key={message.id}
            role={message.role === "user" ? "user" : "assistant"}
            handle={agent.handle.replace(/^@/, "")}
            text={messageText(message)}
            streaming={status === "streaming" && index === messages.length - 1 && message.role === "assistant"}
          />
        ))}
        {status === "submitted" ? <ChatTurn role="assistant" handle={agent.handle.replace(/^@/, "")} text="" streaming /> : null}
        <div ref={endRef} />
      </div>
      {errorKind === "limit" ? (
        <Callout variant="risk" title="Interview limit reached">
          <p>{LIMIT_ERROR}</p>
          <Button variant="secondary" className="mt-2" onClick={props.onRestart}>New interview</Button>
        </Callout>
      ) : errorKind === "generic" ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-ink-2">{GENERIC_ERROR}</p>
          <Button variant="secondary" size="sm" onClick={() => void regenerate()}>Retry</Button>
        </div>
      ) : null}
      {showSuggestions && started ? (
        <ul aria-label="Suggested questions" className="flex flex-wrap gap-2">
          {suggestionsFor(variables).map((suggestion) => (
            <li key={suggestion}>
              <Button variant="secondary" size="sm" onClick={() => send(suggestion)}>{suggestion}</Button>
            </li>
          ))}
        </ul>
      ) : null}
      <ChatComposer firstName={firstName} busy={busy} disabled={!started} onSend={send} onStop={() => void stop()} />
    </section>
  );
}
