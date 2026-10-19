"use client";

import { BanIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog, ConfirmInline } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";

import { Specimen } from "./specimen";

const PRETEND_WORK_MS = 900;
const pretendWork = () => new Promise<void>((resolve) => setTimeout(resolve, PRETEND_WORK_MS));

function DeleteScenarioDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="destructive-outline"
        icon={<Trash2Icon aria-hidden />}
        onClick={() => setOpen(true)}
      >
        Delete scenario
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this scenario?"
        consequence="Deletes 3 runs, 2 reports and 4 interviews. This can’t be undone."
        keepLabel="Keep scenario"
        confirmLabel="Delete scenario"
        onConfirm={async () => {
          await pretendWork();
          setOpen(false);
        }}
      />
    </>
  );
}

/** Gallery-only client section: both confirmations are interactive (nothing is deleted or cancelled). */
export function ConfirmSection() {
  return (
    <>
      <Specimen
        name="Confirm · inline"
        note="Replaces the trigger in place; focus lands on the safe button; Esc keeps; reverts after 10 s."
      >
        <ConfirmInline
          triggerLabel="Cancel run"
          triggerIcon={<BanIcon aria-hidden />}
          question="Cancel this run?"
          consequence="Days 1–7 are kept."
          safeLabel="Keep running"
          confirmLabel="Cancel run"
          onConfirm={pretendWork}
        />
      </Specimen>
      <Specimen
        name="Confirm · dialog"
        note="Irreversible deletes only: consequence with numbers, “I understand”, Keep focused."
      >
        <DeleteScenarioDemo />
      </Specimen>
    </>
  );
}
