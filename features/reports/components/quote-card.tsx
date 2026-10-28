import Link from "next/link";

import { EvidenceBadge } from "@/components/shared/evidence-badge";
import { cn } from "@/lib/utils";
import { shortId } from "@/lib/utils/format";

import { postHref } from "../citations";

type QuoteCardProps = Readonly<{
  quote: string | null;
  postId: string;
  groupId: string;
  replica?: number;
  variant?: "inline" | "pull";
}>;

/** A verbatim simulated post. A quote without text shows "Post unavailable" (UI §5.6); never an invented author or segment (G2). */
export function QuoteCard({ quote, postId, groupId, replica, variant = "inline" }: QuoteCardProps) {
  return (
    <figure
      className={cn(
        "flex flex-col gap-3 py-4",
        variant === "pull" ? "border-y border-border-strong" : "max-w-measure border-l-2 border-world pl-5",
      )}
    >
      <figcaption className="flex items-center gap-2">
        <span className="kicker text-world-ink">Simulated agent</span>
        <EvidenceBadge compact />
      </figcaption>
      {quote ? (
        <blockquote className="relative font-serif text-quote text-pretty italic">
          <span aria-hidden className="mr-1 text-muted-foreground">“</span>
          {quote}
          <span aria-hidden className="ml-0.5 text-muted-foreground">”</span>
        </blockquote>
      ) : (
        <p className="text-sm text-muted-foreground">Post unavailable</p>
      )}
      <p className="readout flex items-center gap-3 text-xs text-muted-foreground">
        <span>post {shortId(postId)}</span>
        <Link href={postHref(groupId, postId, replica)} className="text-signal-ink underline underline-offset-2">
          View post →
        </Link>
      </p>
    </figure>
  );
}
