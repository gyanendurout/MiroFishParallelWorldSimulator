"use client";

import { DownloadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { shortId } from "@/lib/utils/format";

import type { ReportDto } from "../contract-stub";
import { reportToMarkdown } from "../export-model";

const REVOKE_AFTER_MS = 1_000;
const SLUG_LENGTH = 48;

const slugOf = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, SLUG_LENGTH);

/** Saves text from the browser (R24 is a Lane B route; the same Markdown is built here from the loaded report). */
function saveText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}

/** Export: Markdown file, Print or save as PDF. Disabled while the report is still being written. */
export function ExportMenu({ report, ready }: { readonly report: ReportDto; readonly ready: boolean }) {
  return (
    <span data-print="hide" title={ready ? undefined : "Available when the report is written"}>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="secondary" disabled={!ready} icon={<DownloadIcon aria-hidden />} />}>
          Export
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => saveText(`${slugOf(report.title)}-${shortId(report.id)}.md`, reportToMarkdown(report))}>
            Markdown file
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => window.print()}>Print or save as PDF</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}
