"use client";

import { ClipboardCopyIcon, DownloadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";

import { notify } from "./notify";
import { toCsv, toMarkdownTable, type TableColumn, type TableRow } from "./table-format";

// Some browsers cancel a download whose object URL is revoked in the same task as the click.
const REVOKE_AFTER_MS = 1_000;

/** Saves the rows as `<filename>` from the browser (used when no server export route exists, PD-37). */
export function downloadCsv(
  filename: string,
  columns: readonly TableColumn[],
  rows: readonly TableRow[],
): void {
  const blob = new Blob([toCsv(columns, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

type TableExportProps = Readonly<{
  filename: string;
  columns: readonly TableColumn[];
  rows: readonly TableRow[];
  csvHref?: string;
}>;

/** UI §11.4: caption-row toolbar [Markdown] (copy) and [CSV] (server export when csvHref is given, else client file). */
export function TableExport({ filename, columns, rows, csvHref }: TableExportProps) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toMarkdownTable(columns, rows));
      notify.success("Table copied as Markdown");
    } catch {
      notify.error("Couldn’t copy the table: the browser blocked the clipboard. Use CSV instead.");
    }
  };
  return (
    <div className="flex gap-1" data-print="hide">
      <Button
        variant="ghost"
        size="sm"
        icon={<ClipboardCopyIcon aria-hidden />}
        onClick={() => void copy()}
      >
        Markdown
      </Button>
      {csvHref ? (
        <a href={csvHref} download className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <DownloadIcon aria-hidden />
          CSV
        </a>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          icon={<DownloadIcon aria-hidden />}
          onClick={() => downloadCsv(filename, columns, rows)}
        >
          CSV
        </Button>
      )}
    </div>
  );
}
