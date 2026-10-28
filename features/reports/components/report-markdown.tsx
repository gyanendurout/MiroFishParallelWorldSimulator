import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { postHref, type SectionNote } from "../citations";

type ReportMarkdownProps = Readonly<{ markdown: string; notes: readonly SectionNote[]; groupId: string; replicas?: ReadonlyMap<string, number> }>;

const CITE_PREFIX = "#cite-";
const SAFE_EXTERNAL = /^https?:\/\//i;

/**
 * PD-21: GFM without raw HTML (no rehype-raw: a `<script>` renders as text); `#cite-P12` links become superscript
 * sidenote numbers that print as `[post ab12]` (globals §10). Only `#cite-…` and http(s) hrefs become links: anything
 * else (`javascript:`, `data:`, relative) renders as plain text, and images never load (alt text only).
 */
export function ReportMarkdown({ markdown, notes, groupId, replicas }: ReportMarkdownProps) {
  const byRef = new Map(notes.map((note) => [note.ref, note]));
  const components: Components = {
    a({ href = "", children }) {
      if (href.startsWith(CITE_PREFIX)) {
        const note = byRef.get(href.slice(CITE_PREFIX.length));
        if (!note?.postId) return <sup className="readout text-muted-foreground">{children}</sup>;
        return (
          <sup>
            <a
              href={postHref(groupId, note.postId, replicas?.get(note.postId))}
              data-cite={`post ${note.short}`}
              aria-label={`Source ${note.number}: post ${note.short}`}
              className="readout px-0.5 text-signal-ink no-underline hover:underline"
            >
              {children}
            </a>
          </sup>
        );
      }
      if (SAFE_EXTERNAL.test(href)) {
        return (
          <a href={href} rel="noopener noreferrer" target="_blank" className="underline underline-offset-2">
            {children}
          </a>
        );
      }
      return <span>{children}</span>;
    },
    img: ({ alt }) => <span className="text-muted-foreground">{alt}</span>,
    blockquote: ({ children }) => <blockquote className="my-6 border-l-2 border-border-strong pl-5 font-serif text-quote italic">{children}</blockquote>,
    table: ({ children }) => (
      <div className="relative my-6 overflow-x-auto">
        <table className="w-full text-sm">{children}</table>
      </div>
    ),
    code: ({ children }) => <code className="readout text-sm text-muted-foreground">{children}</code>,
  };
  return (
    <div className="max-w-measure font-serif text-prose text-pretty [&_h3]:mt-8 [&_h3]:font-sans [&_h3]:text-lg [&_h3]:font-semibold [&_li]:mb-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-5 [&_ul]:list-disc [&_ul]:pl-6">
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {markdown}
      </Markdown>
    </div>
  );
}
