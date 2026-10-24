"use client";

import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import { useId } from "react";

import { ConfirmInline } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { formatClockTime } from "@/lib/utils/format";

import type { WizardStep } from "../wizard-model";

const NEXT_LABELS = ["Next: Seeds", "Next: Population", "Create scenario"] as const;
const LAST_STEP: WizardStep = 2;

export type WizardFooterProps = Readonly<{
  step: WizardStep;
  blocker: string | null;
  savedAt: string | null;
  pending: boolean;
  /** Step 1 with typed but unsaved text: Back asks before discarding it. */
  confirmDiscard: boolean;
  onBack: () => void;
  onSaveDraft: () => void;
  onNext: () => void;
}>;

function BackControl({
  step,
  confirmDiscard,
  onBack,
}: Pick<WizardFooterProps, "step" | "confirmDiscard" | "onBack">) {
  if (step === 0 && confirmDiscard) {
    return (
      <ConfirmInline
        triggerLabel="Back"
        triggerVariant="ghost"
        question="Discard this draft?"
        consequence="Your question isn’t saved yet."
        safeLabel="Keep editing"
        confirmLabel="Discard draft"
        onConfirm={onBack}
      />
    );
  }
  return (
    <Button variant="ghost" icon={<ArrowLeftIcon aria-hidden />} onClick={onBack}>
      Back
    </Button>
  );
}

/**
 * UI §5.2 / §6.2 sticky footer: Back left; the reason Next is disabled, Save draft and the step's primary right. The
 * primary is named for the next step; while blocked it stays focusable (aria-disabled) and is described by the reason.
 */
export function WizardFooter(props: WizardFooterProps) {
  const { step, blocker, savedAt, pending } = props;
  const blockerId = useId();
  return (
    <div className="fixed inset-x-0 bottom-0 z-(--z-sticky) border-t border-border bg-card px-gutter pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-float">
      <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <BackControl step={step} confirmDiscard={props.confirmDiscard} onBack={props.onBack} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-x-3 gap-y-2">
          {/* Always rendered, so the reason is announced when it changes (role=status is polite). */}
          <p
            id={blockerId}
            role="status"
            className="min-w-0 text-sm text-muted-foreground empty:hidden max-md:basis-full max-md:text-right"
          >
            {blocker ?? ""}
          </p>
          {blocker === null && savedAt ? (
            <p
              className="readout text-xs text-muted-foreground max-md:hidden"
              suppressHydrationWarning
            >
              Saved · {formatClockTime(savedAt)}
            </p>
          ) : null}
          {step >= 1 ? (
            <Button
              variant="secondary"
              onClick={props.onSaveDraft}
              disabled={pending}
              className="max-md:hidden"
            >
              Save draft
            </Button>
          ) : null}
          <Button
            variant="primary"
            disabled={blocker !== null}
            // Stays in the tab order (aria-disabled) so its aria-describedby reason can be heard.
            focusableWhenDisabled
            loading={pending}
            aria-describedby={blocker ? blockerId : undefined}
            icon={step < LAST_STEP ? <ArrowRightIcon aria-hidden /> : undefined}
            onClick={props.onNext}
            className="flex-row-reverse max-md:flex-1"
          >
            {NEXT_LABELS[step]}
          </Button>
        </div>
      </div>
    </div>
  );
}
