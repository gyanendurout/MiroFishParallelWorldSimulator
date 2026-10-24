"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";

import { SegmentBarEditor } from "@/components/charts/segment-bar-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { SEGMENT_COUNT, type UserSegment } from "../wizard-model";

const NAME_MAX = 40;
const DESCRIPTION_MAX = 300;
const PERCENT = 100;

type EditorProps = Readonly<{
  segments: readonly UserSegment[];
  onChange: (segments: readonly UserSegment[]) => void;
}>;

/** Four starting rows that already total 100%; the names and descriptions are the user's to write. */
export function starterSegments(): UserSegment[] {
  const share = PERCENT / SEGMENT_COUNT.min;
  return Array.from({ length: SEGMENT_COUNT.min }, (_, index) => ({
    key: `seg-${index + 1}`,
    name: `Segment ${String.fromCharCode(65 + index)}`,
    share,
    description: "",
  }));
}

type RowProps = Readonly<{
  segment: UserSegment;
  index: number;
  canRemove: boolean;
  onEdit: (patch: Partial<UserSegment>) => void;
  onRemove: () => void;
}>;

function SegmentRow({ segment, index, canRemove, onEdit, onRemove }: RowProps) {
  const id = useId();
  return (
    <fieldset className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-end gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <legend className="sr-only">Segment {index + 1}</legend>
      <label className="flex flex-col gap-1 text-sm font-medium" htmlFor={`${id}-name`}>
        Name
        <Input
          id={`${id}-name`}
          value={segment.name}
          maxLength={NAME_MAX}
          onChange={(e) => onEdit({ name: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium" htmlFor={`${id}-share`}>
        Share %
        <Input
          id={`${id}-share`}
          type="number"
          inputMode="numeric"
          min={2}
          max={60}
          value={segment.share}
          onChange={(e) => onEdit({ share: Math.round(Number(e.target.value) || 0) })}
          className="readout"
        />
      </label>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${segment.name || `segment ${index + 1}`}`}
        disabled={!canRemove}
        onClick={onRemove}
      >
        <Trash2Icon aria-hidden />
      </Button>
      <label
        className="col-span-3 flex flex-col gap-1 text-sm font-medium"
        htmlFor={`${id}-description`}
      >
        <span>
          Description{" "}
          <span className="font-normal text-muted-foreground">(who they are, 20+ characters)</span>
        </span>
        <Input
          id={`${id}-description`}
          value={segment.description}
          maxLength={DESCRIPTION_MAX}
          onChange={(e) => onEdit({ description: e.target.value })}
        />
      </label>
    </fieldset>
  );
}

/** UI §6.2 "Define my own": 4–8 rows of name / share / description, bound to an editable SegmentBar. */
export function UserSegmentsEditor({ segments, onChange }: EditorProps) {
  const edit = (key: string, patch: Partial<UserSegment>) =>
    onChange(segments.map((segment) => (segment.key === key ? { ...segment, ...patch } : segment)));
  const add = () =>
    onChange([
      ...segments,
      { key: `seg-${crypto.randomUUID()}`, name: "", share: 0, description: "" },
    ]);
  return (
    <div className="flex flex-col gap-5">
      <SegmentBarEditor
        label="Segment shares"
        segments={segments.map((segment, index) => ({
          ...segment,
          name: segment.name || `Segment ${index + 1}`,
          slot: index + 1,
        }))}
        onChange={(shares) =>
          onChange(
            segments.map((segment, index) => ({
              ...segment,
              share: shares[index] ?? segment.share,
            })),
          )
        }
      />
      <div className="flex flex-col gap-3">
        {segments.map((segment, index) => (
          <SegmentRow
            key={segment.key}
            segment={segment}
            index={index}
            canRemove={segments.length > SEGMENT_COUNT.min}
            onEdit={(patch) => edit(segment.key, patch)}
            onRemove={() => onChange(segments.filter((s) => s.key !== segment.key))}
          />
        ))}
      </div>
      <Button
        variant="outline"
        icon={<PlusIcon aria-hidden />}
        onClick={add}
        disabled={segments.length >= SEGMENT_COUNT.max}
        className="self-start"
      >
        Add segment
      </Button>
    </div>
  );
}
