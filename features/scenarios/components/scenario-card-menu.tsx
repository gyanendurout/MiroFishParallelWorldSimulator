"use client";

import { EllipsisIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import type { ApiErr } from "../contract-stub";
// USE_FIXTURES / contract stub: switch to "../actions" when Lane B T3.2 lands (T4.7.5 at the latest).
import { deleteScenarioAction, updateScenarioAction } from "../stub-actions";

const TITLE_MAX = 120;
const DESCRIPTION_MAX = 2000;

type MenuProps = Readonly<{ id: string; title: string; question: string }>;
type Open = "none" | "rename" | "delete";

function deleteMessage(error: ApiErr["error"]): string {
  const reason = (error.details as { reason?: unknown } | undefined)?.reason;
  return reason === "jobs_active"
    ? "A run, build or report is still in progress. Cancel it first."
    : error.message;
}

type RenameProps = Readonly<{ id: string; title: string; onClose: () => void }>;

function RenameDialog({ id, title, onClose }: RenameProps) {
  const titleId = useId();
  const descriptionId = useId();
  const [draft, setDraft] = useState(title);
  const [description, setDescription] = useState("");
  const [pending, setPending] = useState(false);
  const blank = draft.trim().length === 0;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (blank) return;
    setPending(true);
    const patch = { title: draft.trim(), ...(description.trim() ? { description } : {}) };
    const result = await updateScenarioAction(id, patch);
    setPending(false);
    if (!result.ok) return notify.error(result.error.message);
    notify.success("Scenario renamed.");
    onClose();
  };
  return (
    <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Rename scenario</DialogTitle>
        <DialogDescription>
          The title shows on cards and in the trail; the question stays as it is.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={titleId} className="text-sm font-medium">
          Title
        </label>
        <Input
          id={titleId}
          value={draft}
          maxLength={TITLE_MAX}
          required
          aria-invalid={blank || undefined}
          onChange={(event) => setDraft(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={descriptionId} className="text-sm font-medium">
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea
          id={descriptionId}
          value={description}
          maxLength={DESCRIPTION_MAX}
          rows={3}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onClose} disabled={pending}>
          Keep current title
        </Button>
        <Button type="submit" variant="outline" loading={pending} disabled={blank}>
          Save title
        </Button>
      </DialogFooter>
    </form>
  );
}

/** UI §5.2 card menu: Rename (dialog) and Delete (ConfirmDialog naming everything that goes with it). */
export function ScenarioCardMenu({ id, title, question }: MenuProps) {
  const [open, setOpen] = useState<Open>("none");
  const close = () => setOpen("none");
  const remove = async () => {
    const result = await deleteScenarioAction(id);
    if (!result.ok) return notify.error(deleteMessage(result.error));
    close();
    notify.success("Scenario deleted.");
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for: ${question}`} />}
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setOpen("rename")}>Rename</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setOpen("delete")}>
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={open === "rename"} onOpenChange={(next) => (next ? null : close())}>
        <DialogContent>
          {open === "rename" ? <RenameDialog id={id} title={title} onClose={close} /> : null}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={open === "delete"}
        onOpenChange={(next) => (next ? null : close())}
        title="Delete this scenario?"
        consequence="Deletes the scenario with its seeds, worlds, runs, reports and interviews. This can’t be undone."
        keepLabel="Keep scenario"
        confirmLabel="Delete scenario"
        onConfirm={remove}
      />
    </>
  );
}
