"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useId, type ComponentProps, type ReactNode } from "react";

import { SegmentBarEditor } from "@/components/charts/segment-bar-editor";
import { MIN_SHARE } from "@/components/charts/segment-shares";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import {
  SEGMENT_COUNT,
  userSegmentFieldErrors,
  withNewSegment,
  type UserSegment,
} from "../wizard-model";

const NAME_MAX = 40;
const DESCRIPTION_MAX = 300;
const SHARE_MAX = 60;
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

type FieldProps = Readonly<{
  id: string;
  label: ReactNode;
  error?: string;
  className?: string;
  input: ComponentProps<typeof Input>;
}>;

/** Label + input + inline error (UI §6.2 "errors stay inline per field"). */
function Field({ id, label, error, className, input }: FieldProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label className="text-sm font-medium" htmlFor={id}>
        {label}
      </label>
      <Input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        {...input}
      />
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type RowProps = Readonly<{
  segment: UserSegment;
  index: number;
  canRemove: boolean;
  onEdit: (patch: Partial<UserSegment>) => void;
  onRemove: () => void;
}>;

const DESCRIPTION_LABEL = (
  <>
    Description{" "}
    <span className="font-normal text-muted-foreground">(who they are, 20+ characters)</span>
  </>
);

/** Whole percent, bounded like the bar (3–60); the bar and the total update as it changes. */
function shareInput(
  share: number,
  onEdit: (patch: Partial<UserSegment>) => void,
): ComponentProps<typeof Input> {
  return {
    type: "number",
    inputMode: "numeric",
    min: MIN_SHARE,
    max: SHARE_MAX,
    value: share,
    className: "readout",
    onChange: (event) => onEdit({ share: Math.round(Number(event.target.value) || 0) }),
  };
}

function SegmentRow({ segment, index, canRemove, onEdit, onRemove }: RowProps) {
  const id = useId();
  const errors = userSegmentFieldErrors(segment);
  return (
    <fieldset className="grid grid-cols-[minmax(0,1fr)_5.5rem_auto] items-start gap-2 border-t border-border pt-3 first:border-t-0 first:pt-0">
      <legend className="sr-only">Segment {index + 1}</legend>
      <Field
        id={`${id}-name`}
        label="Name"
        error={errors.name}
        input={{
          value: segment.name,
          maxLength: NAME_MAX,
          onChange: (e) => onEdit({ name: e.target.value }),
        }}
      />
      <Field id={`${id}-share`} label="Share %" input={shareInput(segment.share, onEdit)} />
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${segment.name || `segment ${index + 1}`}`}
        disabled={!canRemove}
        onClick={onRemove}
        className="mt-6"
      >
        <Trash2Icon aria-hidden />
      </Button>
      <Field
        id={`${id}-description`}
        label={DESCRIPTION_LABEL}
        error={errors.description}
        className="col-span-3"
        input={{
          value: segment.description,
          maxLength: DESCRIPTION_MAX,
          onChange: (e) => onEdit({ description: e.target.value }),
        }}
      />
    </fieldset>
  );
}

/** UI §6.2 "Define my own": 4–8 rows of name / share / description, bound to an editable SegmentBar. */
export function UserSegmentsEditor({ segments, onChange }: EditorProps) {
  const edit = (key: string, patch: Partial<UserSegment>) =>
    onChange(segments.map((segment) => (segment.key === key ? { ...segment, ...patch } : segment)));
  const barSegments = segments.map((segment, index) => ({
    ...segment,
    name: segment.name || `Segment ${index + 1}`,
    slot: index + 1,
  }));
  const setShares = (shares: number[]) =>
    onChange(
      segments.map((segment, index) => ({ ...segment, share: shares[index] ?? segment.share })),
    );
  return (
    <div className="flex flex-col gap-5">
      <SegmentBarEditor label="Segment shares" segments={barSegments} onChange={setShares} />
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
        onClick={() => onChange(withNewSegment(segments, `seg-${crypto.randomUUID()}`))}
        disabled={segments.length >= SEGMENT_COUNT.max}
        className="self-start"
      >
        Add segment
      </Button>
    </div>
  );
}
