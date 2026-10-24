"use client";

import { useState } from "react";

import type { TableRow } from "@/components/shared/table-format";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const PAGE_ROWS = 50;

type ResponsesTableProps = Readonly<{ rows: readonly TableRow[] }>;

/**
 * UI §11.6: one row per agent × question. The mapped value is a focusable tooltip trigger that shows the agent’s
 * words; the words are also in the last column, so the tooltip never gates the information. Long tables render
 * 50 rows at a time (no virtual scroller: keeps the table a real table for assistive tech).
 */
export function ResponsesTable({ rows }: ResponsesTableProps) {
  const [shown, setShown] = useState(PAGE_ROWS);
  return (
    <div className="flex flex-col gap-3">
      <div className="max-h-[32rem] overflow-auto rounded-md border border-border">
        <table className="w-full min-w-[40rem] border-collapse text-sm">
          <caption className="sr-only">Panel responses, one row per agent and question</caption>
          <thead className="sticky top-0 bg-muted text-left">
            <tr>
              {["Agent", "Segment", "Question", "Mapped value", "Answer in words"].map((heading) => (
                <th key={heading} scope="col" className="px-3 py-2 font-semibold">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((row, index) => (
              <tr key={index} className="border-t border-border align-top">
                <td className="px-3 py-2 whitespace-nowrap">{row.agent}</td>
                <td className="px-3 py-2">{row.segment}</td>
                <td className="max-w-[16rem] px-3 py-2">{row.question}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  <Tooltip>
                    <TooltipTrigger render={<span tabIndex={0} className="readout rounded-sm underline decoration-dotted underline-offset-4" />}>
                      {row.value === "" ? "—" : row.value}
                      {row.label ? ` · ${row.label}` : ""}
                    </TooltipTrigger>
                    <TooltipContent>{row.text}</TooltipContent>
                  </Tooltip>
                </td>
                <td className="max-w-[24rem] px-3 py-2 text-ink-2">{row.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="readout text-xs text-muted-foreground" role="status">
        Showing {Math.min(shown, rows.length)} of {rows.length} responses
      </p>
      {shown < rows.length ? (
        <Button variant="secondary" className="self-start" onClick={() => setShown((count) => count + PAGE_ROWS)}>
          Show more responses
        </Button>
      ) : null}
    </div>
  );
}
