"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useMemo, useRef } from "react";

import { chatErrorKind, lastUserText, toUiMessages, type ChatErrorKind } from "./chat-model";
import { isFixtureId } from "./contract-stub";

type ChatTarget = Readonly<{
  runGroupId: string;
  replicaIndex: number;
  agentId: string;
  interviewId: string | null;
  transcript: Parameters<typeof toUiMessages>[0];
  onInterview: (interviewId: string) => void;
  /** Called once per answer: `true` when it streamed to the end. */
  onSettled?: (completed: boolean) => void;
}>;

const INTERVIEW_HEADER = "x-pws-interview-id";
const REAL_ROUTE = "/api/interviews";
/** Contract stub: R26 is not built, so fixture agents stream from the stub route (removed with the fixtures). */
const FIXTURE_ROUTE = "/api/fixtures/interviews";

/** A failed request carries only a kind; the page chooses the words (provider details are never shown). */
export class ChatRequestError extends Error {
  readonly kind: ChatErrorKind;
  constructor(kind: ChatErrorKind) {
    super(kind);
    this.name = "ChatRequestError";
    this.kind = kind;
  }
}

export function errorKindOf(error: Error | undefined): ChatErrorKind | null {
  if (!error) return null;
  return error instanceof ChatRequestError ? error.kind : "generic";
}

type Live = { current: { interviewId: string | null; onInterview: (id: string) => void; onSettled?: (completed: boolean) => void } };
type TransportTarget = Readonly<{ runGroupId: string; replicaIndex: number; agentId: string }>;

function makeTransport({ runGroupId, replicaIndex, agentId }: TransportTarget, live: Live) {
  return new DefaultChatTransport({
    api: isFixtureId(agentId) ? FIXTURE_ROUTE : REAL_ROUTE,
    prepareSendMessagesRequest: ({ messages }) => ({
      body: {
        ...(live.current.interviewId ? { interviewId: live.current.interviewId } : {}),
        runGroupId,
        replicaIndex,
        agentId,
        message: lastUserText(messages),
      },
    }),
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        throw new ChatRequestError(chatErrorKind(body));
      }
      const id = response.headers.get(INTERVIEW_HEADER);
      if (id && id !== live.current.interviewId) {
        live.current = { ...live.current, interviewId: id };
        live.current.onInterview(id);
      }
      return response;
    },
  });
}

/** R26 (Phase 3 H4): sends only the newest text, keeps the interview id from the first response. */
export function useInterviewChat({ runGroupId, replicaIndex, agentId, interviewId, transcript, onInterview, onSettled }: ChatTarget) {
  // Late-bound values live in one mutable holder the transport callbacks read when they run, not during render.
  const live = useRef<Live["current"]>({ interviewId, onInterview, onSettled });
  useEffect(() => {
    live.current = { ...live.current, onInterview, onSettled };
  });
  const transport = useMemo(
    // eslint-disable-next-line react-hooks/refs -- the transport only reads the holder inside request callbacks, never during render
    () => makeTransport({ runGroupId, replicaIndex, agentId }, live),
    [runGroupId, replicaIndex, agentId],
  );
  return useChat({
    id: `${runGroupId}:${replicaIndex}:${agentId}`,
    messages: toUiMessages(transcript),
    transport,
    onFinish: ({ isAbort, isError, isDisconnect }) => live.current.onSettled?.(!(isAbort || isError || isDisconnect)),
  });
}
