import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { Specimen } from "./specimen";

function DialogSpecimen() {
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>Open dialog</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete this scenario?</DialogTitle>
          <DialogDescription>
            Deletes 3 runs, 2 reports and 4 interviews. This can’t be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Keep scenario</DialogClose>
          <Button variant="destructive">Delete scenario</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SheetSpecimen() {
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" />}>Open sheet</SheetTrigger>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Dana Ruiz</SheetTitle>
          <SheetDescription>Club player · Weekend ladder regular</SheetDescription>
        </SheetHeader>
        <p className="px-4 font-serif text-prose text-ink-2">
          Plays four times a week and reads every paddle review before buying.
        </p>
      </SheetContent>
    </Sheet>
  );
}

function MenuSpecimen() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>More actions</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem>Duplicate</DropdownMenuItem>
        <DropdownMenuItem>Rename</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">Delete</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function OverlaysSpecimen() {
  return (
    <Specimen
      name="Overlays"
      note="Floating layers on the popover surface; overlays sit on the scrim."
    >
      <Tooltip>
        <TooltipTrigger render={<Button variant="outline" />}>Hover for detail</TooltipTrigger>
        <TooltipContent>Agent turns $0.62 · analysis $0.14</TooltipContent>
      </Tooltip>
      <Popover>
        <PopoverTrigger render={<Button variant="outline" />}>Open popover</PopoverTrigger>
        <PopoverContent>
          <p className="text-sm text-ink-2">
            Popovers hold small controls and never a second popover.
          </p>
        </PopoverContent>
      </Popover>
      <MenuSpecimen />
      <DialogSpecimen />
      <SheetSpecimen />
    </Specimen>
  );
}
