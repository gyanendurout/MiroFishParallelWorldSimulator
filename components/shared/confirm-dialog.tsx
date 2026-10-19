"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const REVERT_AFTER_MS = 10_000;

type Phase = "idle" | "confirming" | "pending";
type ConfirmAction = () => Promise<void> | void;

type ConfirmInlineProps = Readonly<{
  triggerLabel: string;
  triggerIcon?: ReactNode;
  triggerVariant?: "destructive-outline" | "secondary" | "ghost";
  question: string;
  consequence?: string;
  safeLabel: string;
  confirmLabel: string;
  /** Must not throw: show failures with notify.error inside. */
  onConfirm: ConfirmAction;
}>;

/** Phase, focus and the 10 s revert of an inline confirmation; focus returns to the trigger when it reverts. */
function useInlineConfirm(onConfirm: ConfirmAction) {
  const [phase, setPhase] = useState<Phase>("idle");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const safeRef = useRef<HTMLButtonElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);

  const revert = useCallback(() => {
    restoreFocus.current = groupRef.current?.contains(document.activeElement) ?? false;
    setPhase("idle");
  }, []);

  useEffect(() => {
    if (phase === "idle" && restoreFocus.current) {
      restoreFocus.current = false;
      triggerRef.current?.focus();
    }
    if (phase !== "confirming") return;
    safeRef.current?.focus();
    const timer = setTimeout(revert, REVERT_AFTER_MS);
    return () => clearTimeout(timer);
  }, [phase, revert]);

  const confirm = async () => {
    setPhase("pending");
    try {
      await onConfirm();
    } finally {
      restoreFocus.current = true;
      setPhase("idle");
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape") return;
    // Esc is the safe choice here and must not also close an enclosing sheet or dialog.
    event.preventDefault();
    event.stopPropagation();
    revert();
  };

  return { phase, setPhase, triggerRef, safeRef, groupRef, revert, confirm, onKeyDown };
}

/** In-context, recoverable confirmations (cancel run, remove seed, discard draft). Esc = safe; reverts after 10 s. */
export function ConfirmInline({
  triggerLabel,
  triggerIcon,
  triggerVariant = "destructive-outline",
  question,
  consequence,
  safeLabel,
  confirmLabel,
  onConfirm,
}: ConfirmInlineProps) {
  const { phase, setPhase, triggerRef, safeRef, groupRef, revert, confirm, onKeyDown } =
    useInlineConfirm(onConfirm);
  if (phase === "idle") {
    return (
      <Button
        ref={triggerRef}
        variant={triggerVariant}
        size="sm"
        icon={triggerIcon}
        onClick={() => setPhase("confirming")}
      >
        {triggerLabel}
      </Button>
    );
  }
  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={question}
      onKeyDown={onKeyDown}
      className="flex animate-in flex-wrap items-center gap-3 rounded-md border border-border bg-card px-3 py-2 duration-(--dur-fade) fade-in"
    >
      <p className="text-sm">
        <span className="font-semibold">{question}</span>
        {consequence ? ` ${consequence}` : null}
      </p>
      <div className="flex gap-2">
        <Button
          ref={safeRef}
          size="sm"
          variant="secondary"
          disabled={phase === "pending"}
          onClick={revert}
        >
          {safeLabel}
        </Button>
        <Button
          size="sm"
          variant="destructive"
          icon={triggerIcon}
          loading={phase === "pending"}
          onClick={() => void confirm()}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}

type ConfirmDialogProps = Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  consequence: string;
  keepLabel: string;
  confirmLabel: string;
  onConfirm: ConfirmAction;
}>;

/** Irreversible deletes: consequence with numbers + "I understand" + destructive button named by outcome; Keep focused. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  consequence,
  keepLabel,
  confirmLabel,
  onConfirm,
}: ConfirmDialogProps) {
  const [understood, setUnderstood] = useState(false);
  const [pending, setPending] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  const close = (next: boolean) => {
    if (!next) setUnderstood(false);
    onOpenChange(next);
  };
  const confirm = async () => {
    setPending(true);
    try {
      await onConfirm();
    } finally {
      setPending(false);
      setUnderstood(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent showCloseButton={false} initialFocus={keepRef}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{consequence}</DialogDescription>
        </DialogHeader>
        <label className="inline-flex min-h-6 items-center gap-2 text-md">
          <input
            type="checkbox"
            className="size-4 accent-foreground"
            checked={understood}
            onChange={(event) => setUnderstood(event.target.checked)}
          />
          I understand
        </label>
        <DialogFooter>
          <Button ref={keepRef} variant="secondary" onClick={() => close(false)}>
            {keepLabel}
          </Button>
          <Button
            variant="destructive"
            disabled={!understood}
            loading={pending}
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
