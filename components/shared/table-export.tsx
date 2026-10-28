"use client";

import { ClipboardCopyIcon, DownloadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";

import { notify } from "./notify";
import { saveTextFile } from "./save-file";
import { toCsv, toMarkdownTable, type TableColumn, type TableRow } from "./table-format";

/** Saves the rows as `<filename>` from the browser (used when no server export route exists, PD-37). */
export function downloadCsv(
  filename: string,
  columns: readonly TableColumn[],
  rows: readonly TableRow[],
): void {
  saveTextFile(filename, toCsv(columns, rows), "text/csv");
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
