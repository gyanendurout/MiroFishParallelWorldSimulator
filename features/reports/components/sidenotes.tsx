import Link from "next/link";

import { cn } from "@/lib/utils";

import { postHref, type SectionNote } from "../citations";

const QUOTE_PREVIEW = 80;

type SidenotesProps = Readonly<{ notes: readonly SectionNote[]; groupId: string; asMargin: boolean; replicas?: ReadonlyMap<string, number> }>;

/**
 * From 1280 px with the margin column free: a list hung in the margin. Otherwise the same list prints as footnotes
 * under the section. G2: no author, segment or sim time is available, so a note never invents them.
 */
export function Sidenotes({ notes, groupId, asMargin, replicas }: SidenotesProps) {
  if (notes.length === 0) return null;
  return (
    <ol
      aria-label="Sources"
      className={cn(
        "mt-6 flex flex-col gap-2 border-t border-border pt-3 text-sm text-muted-foreground",
        asMargin && "xl:absolute xl:top-0 xl:left-full xl:mt-0 xl:ml-10 xl:w-60 xl:border-t-0 xl:pt-1",
      )}
    >
      {notes.map((note) => (
        <li key={note.ref} id={`cite-${note.ref}`} className="flex flex-col gap-0.5">
          <span>
            <sup className="readout text-signal-ink">{note.number}</sup>{" "}
            {note.postId ? (
              <>
                <span className="readout">post {note.short}</span> ·{" "}
                <Link href={postHref(groupId, note.postId, replicas?.get(note.postId))} className="text-signal-ink underline underline-offset-2">
                  View post →
                </Link>
              </>
            ) : (
              <span className="readout">{note.ref} · source unavailable</span>
            )}
          </span>
          {note.quote ? <span className="font-serif italic">“{note.quote.slice(0, QUOTE_PREVIEW)}{note.quote.length > QUOTE_PREVIEW ? "…" : ""}”</span> : null}
        </li>
      ))}
    </ol>
  );
}
