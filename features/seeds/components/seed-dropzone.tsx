"use client";

import { UploadIcon } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

import type { SeedDto } from "@/lib/engine/schemas/dto";
import { useUploadSeeds } from "../hooks";
import { ACCEPTED_EXTENSIONS, precheckFiles, type RejectedFile } from "../seed-model";
import { SeedTextForm } from "./seed-text-form";
import { SeedUrlForm } from "./seed-url-form";

export type SeedDropzoneProps = Readonly<{
  scenarioId: string;
  onAdded: (seeds: readonly SeedDto[]) => void;
  onRejected: (rejected: readonly RejectedFile[]) => void;
  onUploading: (names: readonly string[]) => void;
  /** Gallery only: show the drag-over state without dragging. */
  forceDragging?: boolean;
}>;

type WellProps = Readonly<{
  dragging: number;
  disabled: boolean;
  onBrowse: () => void;
  onDragState: (count: number) => void;
  onDrop: (files: File[]) => void;
}>;

/** The product's only dashed line (UI §5.3); drag-and-drop is never the only path: the well is a Browse button. */
function UploadWell({ dragging, disabled, onBrowse, onDragState, onDrop }: WellProps) {
  const over = (event: DragEvent) => {
    event.preventDefault();
    onDragState(Math.max(1, event.dataTransfer.items.length));
  };
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onBrowse}
      onDragOver={over}
      onDragEnter={over}
      onDragLeave={(event) => {
        // Moving onto the icon or text inside the well fires dragleave too; only leaving the well resets it.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onDragState(0);
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDragState(0);
        onDrop([...event.dataTransfer.files]);
      }}
      className={cn(
        "flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong bg-muted px-6 py-8 text-center transition-colors duration-(--dur-2) hover:bg-accent disabled:cursor-progress",
        dragging > 0 && "border-2 border-solid border-primary bg-signal-wash",
      )}
    >
      <UploadIcon aria-hidden strokeWidth={1.25} className="size-8 text-muted-foreground" />
      {dragging > 0 ? (
        <span className="font-semibold">
          Release to add {dragging === 1 ? "1 file" : `${dragging} files`}
        </span>
      ) : (
        <>
          <span className="font-medium">Drop PDF, DOCX, TXT or MD, up to 4 MB each</span>
          <span className="text-sm text-signal-ink underline underline-offset-3">Browse files</span>
        </>
      )}
    </button>
  );
}

function UploadPanel(props: SeedDropzoneProps) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(0);
  const { upload, uploading } = useUploadSeeds(props.scenarioId);
  const add = async (files: File[]) => {
    const { accepted, rejected } = precheckFiles(files);
    props.onRejected(rejected);
    if (accepted.length === 0) return;
    props.onUploading(accepted.map((file) => file.name));
    const result = await upload(accepted);
    props.onUploading([]);
    if (!result.ok)
      return props.onRejected(
        accepted.map((file) => ({ name: file.name, reason: result.error.message })),
      );
    props.onAdded(result.data.seeds);
    props.onRejected(
      result.data.rejected.map((r) => ({ name: r.filename, reason: r.error.message })),
    );
  };
  return (
    <>
      <UploadWell
        dragging={props.forceDragging ? 3 : dragging}
        disabled={uploading.length > 0}
        onBrowse={() => input.current?.click()}
        onDragState={setDragging}
        onDrop={(files) => void add(files)}
      />
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={ACCEPTED_EXTENSIONS.join(",")}
        onChange={(event) => {
          void add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
    </>
  );
}

/** UI §5.3 SeedDropzone: Upload · Link · Paste text. Every path ends in the seed list below. */
export function SeedDropzone(props: SeedDropzoneProps) {
  return (
    <Tabs defaultValue="upload">
      <TabsList aria-label="Add seeds">
        <TabsTrigger value="upload">Upload</TabsTrigger>
        <TabsTrigger value="link">Link</TabsTrigger>
        <TabsTrigger value="paste">Paste text</TabsTrigger>
      </TabsList>
      <TabsContent value="upload">
        <UploadPanel {...props} />
      </TabsContent>
      <TabsContent value="link" keepMounted>
        <SeedUrlForm scenarioId={props.scenarioId} onAdded={props.onAdded} />
      </TabsContent>
      <TabsContent value="paste" keepMounted>
        <SeedTextForm scenarioId={props.scenarioId} onAdded={props.onAdded} />
      </TabsContent>
    </Tabs>
  );
}
