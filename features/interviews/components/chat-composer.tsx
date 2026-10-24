"use client";

import { SendIcon, SquareIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const MAX_MESSAGE_CHARS = 2000;

type ChatComposerProps = Readonly<{
  firstName: string;
  busy: boolean;
  disabled: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}>;

/** UI §5.7 composer: Enter sends, Shift+Enter breaks a line, Stop while an answer streams. Focus lands here on mount. */
export function ChatComposer({ firstName, busy, disabled, onSend, onStop }: ChatComposerProps) {
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!disabled) field.current?.focus();
  }, [disabled]);
  const trimmed = text.trim();
  const canSend = !busy && !disabled && trimmed.length > 0;
  const submit = () => {
    if (!canSend) return;
    onSend(trimmed);
    setText("");
    field.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter while an IME composition is open confirms the composition, not the message.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };
  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Textarea
        ref={field}
        rows={1}
        aria-label={`Ask ${firstName}`}
        placeholder={`Ask ${firstName}…`}
        value={text}
        maxLength={MAX_MESSAGE_CHARS}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
        className="max-h-40 min-h-11 flex-1 resize-none"
      />
      {busy ? (
        <Button type="button" variant="secondary" icon={<SquareIcon aria-hidden />} onClick={onStop}>
          Stop
        </Button>
      ) : (
        <Button type="submit" variant="primary" disabled={!canSend} icon={<SendIcon aria-hidden />}>
          Send
        </Button>
      )}
    </form>
  );
}
