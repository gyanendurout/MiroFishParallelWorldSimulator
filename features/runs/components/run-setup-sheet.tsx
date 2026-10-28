"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { NativeSelect } from "@/components/shared/native-select";
import { notify } from "@/components/shared/notify";
import { PresetCards } from "@/components/shared/preset-cards";
import type { PresetFacts, PresetId } from "@/components/shared/preset-facts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { ApiResult } from "@/lib/utils/api";
import { runHref, scenarioHref } from "@/lib/utils/routes";

import {
  eventProblem,
  formFromDraft,
  hoursOf,
  scheduleSummary,
  startBlocker,
  toCreateRunGroupBody,
  type CreateRunGroupBody,
  type RunDraftInput,
  type RunEventForm,
  type RunSetupForm,
  type ScheduleForm,
} from "../run-setup-model";
import { EventScheduler } from "./event-scheduler";
import { ReplicaSlider } from "./replica-slider";
import { ScheduleEditor } from "./schedule-editor";
import { AdvancedSection, RunVariables } from "./run-setup-advanced";
import { ScheduleStrip } from "./schedule-strip";
import { useRunEstimate, type EstimateAction } from "./use-run-estimate";
import { scheduleRows } from "../run-setup-model";

const DEFAULT_ACTIVE = 40;
const DEFAULT_MAX_COST = 2;
const CUSTOM = "custom";

export type SchedulePresetOption = Readonly<{ id: Extract<ScheduleForm, { kind: "preset" }>["preset"]; label: string; hours: readonly number[] }>;
export type PresetPlan = Readonly<{ replicas: number; schedule: ScheduleForm }>;
export type RunSetupActions = Readonly<{
  create: (body: CreateRunGroupBody) => Promise<ApiResult<{ runGroup: { id: string } }>>;
  estimate: EstimateAction;
  draftVariant: (groupId: string) => Promise<ApiResult<{ draft: RunDraftInput }>>;
}>;
type SheetProps = Readonly<{
  scenarioId: string;
  world: Readonly<{ id: string; size: number }>;
  baseSeed: number;
  /** `MAX_RUN_GROUP_COST_USD` from the environment (the server decides; the sheet only states it). */
  groupCapUsd: number;
  presets: readonly PresetFacts[];
  plans: Readonly<Record<PresetId, PresetPlan>>;
  schedules: readonly SchedulePresetOption[];
  defaultEvents: readonly RunEventForm[];
  actions: RunSetupActions;
}>;

function initialForm(props: SheetProps, requestId: string): RunSetupForm {
  const plan = props.plans.standard;
  return {
    requestId,
    worldId: props.world.id,
    label: "",
    variables: {},
    preset: "standard",
    schedule: plan.schedule,
    replicas: plan.replicas,
    maxActivePerRound: DEFAULT_ACTIVE,
    maxCostUsd: DEFAULT_MAX_COST,
    events: props.defaultEvents,
    baseSeed: props.baseSeed,
    paired: true,
    autoReport: true,
  };
}

function useForm(props: SheetProps) {
  const [form, setForm] = useState<RunSetupForm>(() => initialForm(props, crypto.randomUUID()));
  const patch = (change: Partial<RunSetupForm>) => setForm((current) => ({ ...current, ...change }));
  return { form, patch, setForm };
}

/** The schedule an option stands for: a listed preset, else the current hours as a custom list. */
function scheduleOf(id: string, options: readonly SchedulePresetOption[], hours: readonly number[]): ScheduleForm {
  const preset = options.find((option) => option.id === id);
  return preset ? { kind: "preset", preset: preset.id } : { kind: "custom", hours: [...hours] };
}

function presetNote(preset: PresetFacts | undefined, worldSize: number): string | undefined {
  if (!preset || preset.size === worldSize) return undefined;
  return `${preset.label} expects ${preset.size} agents; this world has ${worldSize}. The run uses ${worldSize}.`;
}

/** The New run sheet (UI §11.1): label → preset → schedule → replicas + estimate → events → advanced → Start run. */
export function RunSetupSheet(props: SheetProps) {
  const router = useRouter();
  const params = useSearchParams();
  const open = params.get("new") === "1";
  const variantOf = params.get("variantOf");
  const { form, patch, setForm } = useForm(props);
  const [pending, setPending] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const presetHours = useMemo(() => Object.fromEntries(props.schedules.map((s) => [s.id, s.hours])), [props.schedules]);
  const hours = hoursOf(form.schedule, presetHours);
  const body = toCreateRunGroupBody(form);
  const { requestId: _requestId, ...draft } = body;
  void _requestId;
  const estimate = useRunEstimate(draft, props.actions.estimate);
  const overCap = estimate.error?.code === "LIMIT_EXCEEDED";
  const eventErrors = form.events.map((event) => eventProblem(event, hours));
  const blockReason = startBlocker(form, eventErrors, overCap);
  const blocked = blockReason !== null;

  const draftVariant = props.actions.draftVariant;
  const appliedFor = useRef<string | null>(null);
  const baseSeed = props.baseSeed;
  useEffect(() => {
    if (!open || !variantOf || appliedFor.current === variantOf) return;
    appliedFor.current = variantOf;
    void draftVariant(variantOf).then((result) => {
      if (!result.ok) return notify.error(result.error.message);
      setForm((current) => formFromDraft(result.data.draft, crypto.randomUUID(), baseSeed, current));
      notify.info("Variant draft loaded. Give it a label.");
    });
  }, [open, variantOf, draftVariant, baseSeed, setForm]);

  const close = () => router.replace(scenarioHref(props.scenarioId, { tab: "runs" }), { scroll: false });
  const start = async () => {
    setPending(true);
    const result = await props.actions.create(body);
    setPending(false);
    if (!result.ok) return notify.error(result.error.message);
    router.push(runHref(result.data.runGroup.id));
  };
  const choosePreset = (id: PresetId) => {
    const plan = props.plans[id];
    patch({ preset: id, replicas: plan.replicas, schedule: plan.schedule });
  };
  const scheduleValue = form.schedule.kind === "custom" ? CUSTOM : form.schedule.preset;
  const rows = scheduleRows(hours);

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? null : close())}>
      <SheetContent side="right" className="gap-0 data-[side=right]:w-full md:data-[side=right]:max-w-[36rem]">
        <SheetHeader>
          <SheetTitle>New run</SheetTitle>
          <SheetDescription>One variant of this world, run as paired replicas.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-4 pb-6">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Variant label
            <Input
              value={form.label}
              maxLength={40}
              required
              autoFocus
              placeholder="e.g. $219"
              onChange={(event) => patch({ label: event.target.value })}
            />
          </label>
          <PresetCards
            label="Preset"
            presets={props.presets}
            value={form.preset}
            onChange={choosePreset}
            note={presetNote(props.presets.find((p) => p.id === form.preset), props.world.size)}
          />
          <div className="flex flex-col gap-2">
            <NativeSelect
              label="Schedule"
              value={scheduleValue}
              onChange={(event) => {
                const id = event.target.value;
                patch({
                  preset: "custom",
                  schedule: scheduleOf(id, props.schedules, hours),
                });
              }}
            >
              {props.schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} · {s.hours.length} rounds
                </option>
              ))}
              <option value={CUSTOM}>Custom…</option>
            </NativeSelect>
            <ScheduleStrip rows={rows} events={form.events} />
            <p className="readout text-sm text-muted-foreground">{scheduleSummary(hours)}</p>
            <Button variant="ghost" size="sm" className="self-start" onClick={() => setShowEditor((v) => !v)}>
              {showEditor ? "Hide schedule editor" : "Edit rounds…"}
            </Button>
            {showEditor ? (
              <ScheduleEditor hours={hours} onChange={(next) => patch({ preset: "custom", schedule: { kind: "custom", hours: [...next] } })} />
            ) : null}
          </div>
          <ReplicaSlider replicas={form.replicas} onChange={(replicas) => patch({ replicas, preset: "custom" })} estimate={estimate} />
          {overCap ? (
            <p role="alert" className="text-sm text-destructive">
              Over the ${props.groupCapUsd.toFixed(2)} group cap. Lower replicas or rounds.
            </p>
          ) : null}
          <EventScheduler events={form.events} hours={hours} onChange={(events) => patch({ events })} />
          <RunVariables variables={form.variables} onChange={(variables) => patch({ variables })} />
          <AdvancedSection form={form} patch={patch} />
        </div>
        <SheetFooter className="flex-row justify-end border-t border-border bg-popover">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          {blocked ? (
            <p id="start-hint" className="mr-auto self-center text-sm text-muted-foreground">
              {blockReason}
            </p>
          ) : null}
          <Button variant="primary" loading={pending} disabled={blocked} aria-describedby={blocked ? "start-hint" : undefined} onClick={() => void start()}>
            Start run
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
