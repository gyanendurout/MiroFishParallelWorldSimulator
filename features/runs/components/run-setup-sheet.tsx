"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { NativeSelect } from "@/components/shared/native-select";
import { notify } from "@/components/shared/notify";
import { PresetCards } from "@/components/shared/preset-cards";
import type { PresetFacts, PresetId } from "@/components/shared/preset-facts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import type { ApiResult } from "@/lib/utils/api";

import {
  eventProblem,
  hoursOf,
  scheduleSummary,
  toCreateRunGroupBody,
  type CreateRunGroupBody,
  type RunEventForm,
  type RunSetupForm,
  type ScheduleForm,
} from "../run-setup-model";
import { EventScheduler } from "./event-scheduler";
import { ReplicaSlider } from "./replica-slider";
import { ScheduleEditor } from "./schedule-editor";
import { ScheduleStrip } from "./schedule-strip";
import { useRunEstimate, type EstimateAction } from "./use-run-estimate";
import { scheduleRows } from "../run-setup-model";

const DEFAULT_ACTIVE = 40;
const DEFAULT_MAX_COST = 2;
const GROUP_CAP_USD = 10;
const CUSTOM = "custom";

export type SchedulePresetOption = Readonly<{ id: string; label: string; hours: readonly number[] }>;
export type PresetPlan = Readonly<{ replicas: number; schedule: ScheduleForm }>;
export type RunSetupActions = Readonly<{
  create: (body: CreateRunGroupBody) => Promise<ApiResult<{ runGroup: { id: string } }>>;
  estimate: EstimateAction;
  draftVariant: (groupId: string) => Promise<ApiResult<{ draft: CreateRunGroupBody }>>;
}>;
type SheetProps = Readonly<{
  scenarioId: string;
  world: Readonly<{ id: string; size: number }>;
  baseSeed: number;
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
  return { form, patch };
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
  const { form, patch } = useForm(props);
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
  const blocked = form.label.trim() === "" || eventErrors.some(Boolean) || overCap;

  useEffect(() => {
    if (!open || !variantOf) return;
    void props.actions.draftVariant(variantOf).then((result) => {
      if (!result.ok) return notify.error(result.error.message);
      notify.info("Variant draft loaded.");
    });
    // The draft is applied once per opened sheet.
  }, [open, variantOf, props.actions]);

  const close = () => router.replace(`/scenarios/${props.scenarioId}?tab=runs`, { scroll: false });
  const start = async () => {
    setPending(true);
    const result = await props.actions.create(body);
    setPending(false);
    if (!result.ok) return notify.error(result.error.message);
    router.push(`/runs/${result.data.runGroup.id}`);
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
                  schedule: id === CUSTOM ? { kind: "custom", hours } : { kind: "preset", preset: id },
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
              <ScheduleEditor hours={hours} onChange={(next) => patch({ preset: "custom", schedule: { kind: "custom", hours: next } })} />
            ) : null}
          </div>
          <ReplicaSlider replicas={form.replicas} onChange={(replicas) => patch({ replicas, preset: "custom" })} estimate={estimate} />
          {overCap ? (
            <p role="alert" className="text-sm text-destructive">
              Over the ${GROUP_CAP_USD.toFixed(2)} group cap. Lower replicas or rounds.
            </p>
          ) : null}
          <EventScheduler events={form.events} hours={hours} onChange={(events) => patch({ events })} />
          <details className="group rounded-md border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">Advanced</summary>
            <div className="mt-3 flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm font-medium">
                Max active agents per round
                <Input type="number" min={5} max={120} value={form.maxActivePerRound} onChange={(e) => patch({ maxActivePerRound: Number(e.target.value) })} className="w-28" />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Per-replica cost cap (USD)
                <Input type="number" min={0.1} max={2} step={0.1} value={form.maxCostUsd} onChange={(e) => patch({ maxCostUsd: Number(e.target.value) })} className="w-28" />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Base seed
                <Input type="number" min={0} value={form.baseSeed} onChange={(e) => patch({ baseSeed: Number(e.target.value) })} className="w-36" />
                <span className="readout text-xs font-normal text-muted-foreground">
                  Replica seeds {Array.from({ length: Math.min(3, form.replicas) }, (_, i) => form.baseSeed + i).join(" · ")}
                  {form.replicas > 3 ? " …" : ""}
                </span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={form.paired} onCheckedChange={(paired) => patch({ paired })} aria-label="Pair with the other runs" />
                Pair with the other runs (same base seed), recommended
              </label>
              {form.paired ? null : <p className="text-sm text-warning-ink">Comparisons with other runs will be unpaired.</p>}
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={form.autoReport} onCheckedChange={(autoReport) => patch({ autoReport })} aria-label="Write a report when the run completes" />
                Write a report when the run completes
              </label>
            </div>
          </details>
        </div>
        <SheetFooter className="flex-row justify-end border-t border-border bg-popover">
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" loading={pending} disabled={blocked} onClick={() => void start()}>
            Start run
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
