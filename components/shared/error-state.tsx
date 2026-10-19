"use client";

import { ChevronRightIcon, CircleXIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ErrorDetails = Readonly<{ requestId?: string; code?: string; message?: string }>;
type ErrorStateProps = Readonly<{
  title: string;
  body: string;
  onRetry?: () => void;
  retryLabel?: string;
  secondary?: ReactNode;
  details?: ErrorDetails;
  variant?: "inline" | "page";
  className?: string;
}>;
type CopyState = "idle" | "copied" | "failed";

const COPY_LABEL: Record<CopyState, string> = {
  idle: "Copy details",
  copied: "Copied",
  failed: "Copy failed: select the text above",
};

function TechnicalDetails({ details }: { readonly details: ErrorDetails }) {
  const [copyState, setCopyState] = useState<CopyState>("idle");
  const text = Object.entries(details)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopyState("copied");
    } catch {
      // Clipboard access can be refused (permissions, insecure context); the text stays selectable.
      setCopyState("failed");
    }
  };
  return (
    <details className="group text-sm">
      <summary className="inline-flex min-h-6 cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronRightIcon
          aria-hidden
          className="size-4 transition-transform duration-(--dur-2) group-open:rotate-90"
        />
        Technical details
      </summary>
      {/* Focusable so keyboard users can scroll long lines sideways (axe scrollable-region-focusable). */}
      <pre tabIndex={0} className="mt-2 overflow-x-auto rounded-md bg-muted p-3 readout text-xs">
        {text}
      </pre>
      <Button variant="ghost" size="sm" className="mt-1" onClick={() => void copy()}>
        {COPY_LABEL[copyState]}
      </Button>
      <span role="status" className="sr-only">
        {copyState === "idle" ? "" : COPY_LABEL[copyState]}
      </span>
    </details>
  );
}

/** UI §5.8: what happened + why + what to do; technical details are copyable, never a stack trace. */
export function ErrorState({
  title,
  body,
  onRetry,
  retryLabel = "Retry",
  secondary,
  details,
  variant = "inline",
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-3",
        variant === "page" ? "py-section" : "rounded-lg border border-border bg-card p-5",
        className,
      )}
    >
      <p className="flex items-center gap-2 font-semibold">
        <CircleXIcon aria-hidden className="size-5 shrink-0 text-destructive" />
        {title}
      </p>
      <p className="max-w-[60ch] text-ink-2">{body}</p>
      {onRetry || secondary ? (
        <div className="flex flex-wrap gap-2">
          {onRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              {retryLabel}
            </Button>
          ) : null}
          {secondary}
        </div>
      ) : null}
      {details ? <TechnicalDetails details={details} /> : null}
    </div>
  );
}
