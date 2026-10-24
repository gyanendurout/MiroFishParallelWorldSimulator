"use client";

import { CircleXIcon, ListIcon, LoaderCircleIcon } from "lucide-react";
import { useState } from "react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

import type { OutlineEntry } from "../report-model";
import { useScrollspy } from "./use-scrollspy";

type ReportTocProps = Readonly<{ outline: readonly OutlineEntry[]; generating: boolean; live?: boolean }>;

function TocList({ outline, generating, live = false, onNavigate }: ReportTocProps & { readonly onNavigate?: () => void }) {
  const current = useScrollspy(outline.map((entry) => entry.anchor));
  const writing = outline.find((entry) => entry.status === "writing") ?? outline.find((entry) => entry.status === "pending");
  return (
    <nav aria-label="Report contents">
      <ol className="flex flex-col text-sm">
        {outline.map((entry) => (
          <li key={entry.anchor}>
            <a
              href={`#${entry.anchor}`}
              onClick={onNavigate}
              aria-current={current === entry.anchor ? "location" : undefined}
              className={cn(
                "flex min-h-8 items-center gap-2 border-l-2 py-1.5 pl-3 transition-colors duration-(--dur-2) hover:text-foreground pointer-coarse:min-h-11",
                current === entry.anchor ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground",
              )}
            >
              <span className="readout text-xs">§{entry.number}</span>
              <span className="min-w-0 flex-1">{entry.title}</span>
              {entry.status === "pending" || entry.status === "writing" ? (
                <span className="inline-flex items-center gap-1 text-xs">
                  <LoaderCircleIcon aria-hidden className="size-3.5 motion-safe:animate-spin" />
                  Writing
                </span>
              ) : null}
              {entry.status === "failed" ? (
                <span className="inline-flex items-center gap-1 text-xs text-negative-ink">
                  <CircleXIcon aria-hidden className="size-3.5" />
                  Failed
                </span>
              ) : null}
            </a>
          </li>
        ))}
      </ol>
      <p aria-live={live ? "polite" : undefined} className="mt-3 pl-3 text-xs text-muted-foreground">
        {generating && writing ? `Writing §${writing.number} ${writing.title}…` : ""}
      </p>
    </nav>
  );
}

/** Sticky TOC from 1024 px; below it a "Contents" button opens a bottom Sheet (< 768 px) or a Popover. */
export function ReportToc(props: ReportTocProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div data-print="hide" className="hidden lg:block lg:sticky lg:top-20 lg:self-start print:hidden">
        <TocList {...props} live />
      </div>
      <div data-print="hide" className="lg:hidden print:hidden">
        <div className="md:hidden">
          <Button variant="secondary" icon={<ListIcon aria-hidden />} onClick={() => setOpen(true)}>
            Contents
          </Button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto">
              <SheetHeader>
                <SheetTitle className="font-heading text-display-sm">Contents</SheetTitle>
              </SheetHeader>
              <div className="px-4 pb-6">{open ? <TocList {...props} onNavigate={() => setOpen(false)} /> : null}</div>
            </SheetContent>
          </Sheet>
        </div>
        <div className="hidden md:block">
          <Popover>
            <PopoverTrigger render={<Button variant="secondary" icon={<ListIcon aria-hidden />} />}>Contents</PopoverTrigger>
            <PopoverContent align="start" className="w-80 max-h-[70dvh] overflow-y-auto">
              <TocList {...props} />
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </>
  );
}
