"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { NativeSelect } from "@/components/shared/native-select";
import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { ReportTemplate } from "@/lib/engine/schemas/enums";
import type { ApiResult } from "@/lib/utils/api";
import { reportHref } from "@/lib/utils/routes";

export type CompareGroup = Readonly<{ id: string; letter: string; label: string }>;
export type ReportTemplateOption = Readonly<{ id: ReportTemplate; label: string }>;
export type CreateReportInput = Readonly<{ runGroupIds: string[]; template: ReportTemplate }>;

const MIN_GROUPS = 2;
const MAX_GROUPS = 4;

type DialogProps = Readonly<{
  groups: readonly CompareGroup[];
  templates: readonly ReportTemplateOption[];
  defaultTemplate: ReportTemplate;
  createReport: (input: CreateReportInput) => Promise<ApiResult<{ report: { id: string } }>>;
}>;

/** Compare runs (FR-CMP-01, FR-RPT-18): 2–4 completed groups, a baseline, a report template. */
export function CompareRunsDialog({ groups, templates, defaultTemplate, createReport }: DialogProps) {
  const router = useRouter();
  const baselineName = useId();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [baseline, setBaseline] = useState<string | null>(null);
  const [template, setTemplate] = useState(defaultTemplate);
  const [pending, setPending] = useState(false);
  const ids = groups.filter((g) => chosen.has(g.id)).map((g) => g.id);
  const baselineId = baseline && ids.includes(baseline) ? baseline : (ids[0] ?? null);
  const valid = ids.length >= MIN_GROUPS && ids.length <= MAX_GROUPS;
  const toggle = (id: string) =>
    setChosen((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const submit = async () => {
    if (!baselineId) return;
    setPending(true);
    const result = await createReport({
      runGroupIds: [baselineId, ...ids.filter((id) => id !== baselineId)],
      template,
    });
    setPending(false);
    if (!result.ok) return notify.error(result.error.message);
    setOpen(false);
    router.push(reportHref(result.data.report.id));
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="secondary" disabled={groups.length < MIN_GROUPS} />}>
        Compare runs
      </DialogTrigger>
      <DialogContent className="sm:max-w-[40rem]">
        <DialogHeader>
          <DialogTitle>Compare runs</DialogTitle>
          <DialogDescription>Pick 2–4 completed runs and the one to compare against.</DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Runs to compare</legend>
          {groups.map((group) => (
            <div key={group.id} className="flex items-center gap-3 rounded-md border border-border px-3 py-2">
              <label className="flex flex-1 items-center gap-2">
                <input
                  type="checkbox"
                  checked={chosen.has(group.id)}
                  onChange={() => toggle(group.id)}
                  className="size-4 accent-[var(--primary)]"
                />
                Run {group.letter} · {group.label}
              </label>
              <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <input
                  type="radio"
                  name={baselineName}
                  disabled={!chosen.has(group.id)}
                  checked={baselineId === group.id}
                  onChange={() => setBaseline(group.id)}
                  className="size-4 accent-[var(--primary)]"
                />
                Baseline
              </label>
            </div>
          ))}
        </fieldset>
        <NativeSelect label="Report template" value={template} onChange={(e) => setTemplate(templates.find((option) => option.id === e.target.value)?.id ?? template)}>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </NativeSelect>
        {valid ? null : <p className="text-sm text-muted-foreground">Choose between 2 and 4 runs.</p>}
        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" loading={pending} disabled={!valid} onClick={() => void submit()}>
            Write comparison report
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
