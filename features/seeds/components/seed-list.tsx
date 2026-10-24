"use client";

import {
  CheckIcon,
  FileTextIcon,
  LinkIcon,
  LoaderCircleIcon,
  StickyNoteIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { ConfirmInline } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { formatCount } from "@/lib/utils/format";

import type { SeedDto } from "@/lib/engine/schemas/dto";
import { seedSourceLabel, type RejectedFile } from "../seed-model";

const KIND_ICONS: Readonly<Record<SeedDto["kind"], LucideIcon>> = {
  file: FileTextIcon,
  url: LinkIcon,
  text: StickyNoteIcon,
};

/** A rejected file with its own id, so the same name failing twice gives two rows and Dismiss removes one. */
export type SeedFailure = RejectedFile & Readonly<{ id: string }>;

export type SeedListProps = Readonly<{
  seeds: readonly SeedDto[];
  reading: readonly string[];
  failures: readonly SeedFailure[];
  onRemove: (seedId: string) => Promise<void>;
  onDismissFailure: (id: string) => void;
}>;

function Row({
  icon,
  title,
  meta,
  status,
  actions,
}: Readonly<Record<"icon" | "title" | "meta" | "status" | "actions", ReactNode>>) {
  return (
    <li className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t border-border py-3 first:border-t-0 md:grid-cols-[1.25rem_minmax(0,1fr)_auto_auto]">
      <span className="text-muted-foreground">{icon}</span>
      <span className="min-w-0">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate readout text-xs text-muted-foreground">{meta}</span>
      </span>
      <span className="text-sm">{status}</span>
      <span className="col-span-3 flex flex-wrap justify-end gap-1 md:col-span-1">{actions}</span>
    </li>
  );
}

function SeedPreview({ seed }: { readonly seed: SeedDto }) {
  return (
    <Sheet>
      <SheetTrigger
        render={<Button variant="ghost" size="sm" aria-label={`Preview ${seed.title}`} />}
      >
        Preview
      </SheetTrigger>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{seed.title}</SheetTitle>
          <SheetDescription>
            {seedSourceLabel(seed)} · {formatCount(seed.wordCount)} words · first 500 characters
          </SheetDescription>
        </SheetHeader>
        <p className="px-4 font-serif text-prose whitespace-pre-line text-ink-2">{seed.preview}</p>
      </SheetContent>
    </Sheet>
  );
}

function ReadyRow({
  seed,
  onRemove,
}: {
  readonly seed: SeedDto;
  readonly onRemove: SeedListProps["onRemove"];
}) {
  const Icon = KIND_ICONS[seed.kind];
  return (
    <Row
      icon={<Icon aria-hidden className="size-5" />}
      title={seed.title}
      meta={seedSourceLabel(seed)}
      status={
        <span className="inline-flex items-center gap-1 readout text-foreground">
          <CheckIcon aria-hidden className="size-4 text-world-ink" />
          {formatCount(seed.wordCount)} words
        </span>
      }
      actions={
        <>
          <SeedPreview seed={seed} />
          <ConfirmInline
            triggerLabel="Remove"
            triggerVariant="ghost"
            question="Remove this seed?"
            safeLabel="Keep"
            confirmLabel="Remove seed"
            onConfirm={() => onRemove(seed.id)}
          />
        </>
      }
    />
  );
}

function ReadingRow({ name }: { readonly name: string }) {
  return (
    <Row
      icon={<FileTextIcon aria-hidden className="size-5" />}
      title={name}
      meta="Uploading"
      status={
        <span className="inline-flex items-center gap-1 text-world-ink">
          <LoaderCircleIcon aria-hidden className="size-4 motion-safe:animate-spin" />
          Reading
        </span>
      }
      actions={null}
    />
  );
}

type FailedRowProps = Readonly<{ failure: SeedFailure; onDismiss: (id: string) => void }>;

function FailedRow({ failure, onDismiss }: FailedRowProps) {
  return (
    <Row
      icon={<FileTextIcon aria-hidden className="size-5" />}
      title={failure.name}
      meta={<span className="text-destructive">{failure.reason}</span>}
      status={
        <span className="inline-flex items-center gap-1 text-destructive">
          <XIcon aria-hidden className="size-4" />
          Failed
        </span>
      }
      actions={
        <Button variant="ghost" size="sm" onClick={() => onDismiss(failure.id)}>
          Dismiss
        </Button>
      }
    />
  );
}

/**
 * UI §5.3 SeedList: Reading (spinner) · Ready (check + words) · Failed (x + reason). The polite live region wraps
 * the empty line and the list alike, so it exists before the first seed arrives and that seed is announced.
 */
export function SeedList({ seeds, reading, failures, onRemove, onDismissFailure }: SeedListProps) {
  const isEmpty = seeds.length + reading.length + failures.length === 0;
  return (
    <div aria-live="polite">
      {isEmpty ? (
        <p className="rounded-lg border border-border bg-card px-5 py-4 text-sm text-muted-foreground">
          No seeds yet. Seeds are the facts your world starts from: product sheets, press releases,
          community threads.
        </p>
      ) : (
        <ul
          aria-label="Seeds"
          className="rounded-lg border border-border bg-card px-5 shadow-sheet"
        >
          {seeds.map((seed) => (
            <ReadyRow key={seed.id} seed={seed} onRemove={onRemove} />
          ))}
          {reading.map((name, index) => (
            <ReadingRow key={`reading-${index}-${name}`} name={name} />
          ))}
          {failures.map((failure) => (
            <FailedRow key={failure.id} failure={failure} onDismiss={onDismissFailure} />
          ))}
        </ul>
      )}
    </div>
  );
}
