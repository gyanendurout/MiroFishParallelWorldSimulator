"use client";

import { DownloadIcon } from "lucide-react";

import { saveTextFile } from "@/components/shared/save-file";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { shortId } from "@/lib/utils/format";

import type { ReportDto } from "../page-data";
import { reportToMarkdown } from "../export-model";

const SLUG_LENGTH = 48;

const slugOf = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, SLUG_LENGTH);

/** Export: Markdown file, Print or save as PDF. Disabled while the report is still being written. */
export function ExportMenu({ report, ready }: { readonly report: ReportDto; readonly ready: boolean }) {
  return (
    <span data-print="hide" title={ready ? undefined : "Available when the report is written"}>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="secondary" disabled={!ready} icon={<DownloadIcon aria-hidden />} />}>
          Export
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => saveTextFile(`${slugOf(report.title)}-${shortId(report.id)}.md`, reportToMarkdown(report), "text/markdown")}>
            Markdown file
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => window.print()}>Print or save as PDF</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}
