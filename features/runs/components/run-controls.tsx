"use client";

import { FilePlus2Icon, FileTextIcon, PlayIcon, SquareIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmInline } from "@/components/shared/confirm-dialog";
import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import type { ReportTemplate } from "@/lib/engine/schemas/enums";
import type { ApiResult } from "@/lib/utils/api";
import { reportHref, scenarioHref } from "@/lib/utils/routes";
import { cancelRunGroupAction, resumeRunGroupAction } from "../actions";

export type WriteReport = (input: { runGroupIds: string[]; template: ReportTemplate }) => Promise<ApiResult<{ report: { id: string } }>>;

type RunControlsProps = Readonly<{
  groupId: string;
  scenarioId: string;
  status: string;
  hasUnfinished: boolean;
  usable: boolean;
  reportId: string | null;
  template: ReportTemplate;
  /** PD-35: another feature's action arrives as a prop. */
  writeReport: WriteReport;
}>;

const ACTIVE: ReadonlySet<string> = new Set(["queued", "running"]);

/** Cancel (inline-confirmed) while active, Resume after a failure, Read/Write report and Create variant when done. No Pause (UI §11.0). */
export function RunControls({ groupId, scenarioId, status, hasUnfinished, usable, reportId, template, writeReport }: RunControlsProps) {
  const router = useRouter();
  const [busy, setBusy] = useState<"resume" | "report" | null>(null);

  const cancel = async () => {
    const result = await cancelRunGroupAction(groupId);
    if (result.ok) {
      notify.success("Run cancelled.");
      router.refresh();
    } else notify.error(result.error.message);
  };
  const resume = async () => {
    setBusy("resume");
    const result = await resumeRunGroupAction(groupId);
    setBusy(null);
    if (result.ok) {
      notify.info("Run resumed.");
      router.refresh();
    } else if (result.error.code === "CONFLICT") notify.info("Nothing to resume.");
    else notify.error(result.error.message);
  };
  const write = async () => {
    setBusy("report");
    const result = await writeReport({ runGroupIds: [groupId], template });
    setBusy(null);
    if (result.ok) router.push(reportHref(result.data.report.id));
    else notify.error(result.error.message);
  };

  return (
    <div className="flex flex-wrap items-center gap-2" data-print="hide">
      {ACTIVE.has(status) ? (
        <ConfirmInline
          triggerLabel="Cancel run"
          triggerIcon={<SquareIcon aria-hidden />}
          question="Cancel this run?"
          consequence="Replicas stop at their next step and keep the rounds they finished."
          safeLabel="Keep running"
          confirmLabel="Cancel run"
          onConfirm={cancel}
        />
      ) : null}
      {hasUnfinished && !ACTIVE.has(status) ? (
        <Button variant={usable ? "secondary" : "primary"} icon={<PlayIcon aria-hidden />} loading={busy === "resume"} onClick={() => void resume()}>
          Resume run
        </Button>
      ) : null}
      {usable && reportId ? (
        <Link href={reportHref(reportId)} className={buttonVariants({ variant: "primary" })}>
          <FileTextIcon aria-hidden />
          Read report
        </Link>
      ) : null}
      {usable && !reportId ? (
        <Button variant="primary" icon={<FileTextIcon aria-hidden />} loading={busy === "report"} onClick={() => void write()}>
          Write report
        </Button>
      ) : null}
      {usable ? (
        <Link href={scenarioHref(scenarioId, { tab: "runs", variantOf: groupId })} className={buttonVariants({ variant: "secondary" })}>
          <FilePlus2Icon aria-hidden />
          Create variant
        </Link>
      ) : null}
    </div>
  );
}
