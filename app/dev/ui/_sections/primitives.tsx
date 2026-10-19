import { CircleAlertIcon, PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { TableExport } from "@/components/shared/table-export";
import type { TableColumn } from "@/components/shared/table-format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

import { OverlaysSpecimen } from "./primitives-overlays";
import { Specimen } from "./specimen";

const VARIANTS = [
  ["primary", "Start run"],
  ["secondary", "Save draft"],
  ["outline", "Export CSV"],
  ["ghost", "Back"],
  ["destructive", "Delete scenario"],
  ["destructive-outline", "Cancel run"],
  ["link", "View post"],
] as const;
const SIZES = [
  ["sm", "32 px · 13 px"],
  ["md", "40 px · 15 px, the default"],
  ["lg", "48 px · 16 px"],
] as const;

function ButtonsSpecimen() {
  return (
    <>
      {SIZES.map(([size, note]) => (
        <Specimen key={size} name={`Button · ${size}`} note={note}>
          {VARIANTS.map(([variant, label]) => (
            <Button key={variant} variant={variant} size={size}>
              {label}
            </Button>
          ))}
        </Specimen>
      ))}
      <Specimen
        name="Button · states"
        note="Loading keeps the label and width; a disabled primary says why."
      >
        <Button variant="primary" loading icon={<PlusIcon aria-hidden />}>
          Start run
        </Button>
        <Button icon={<PlusIcon aria-hidden />}>Add seed</Button>
        <span className="inline-flex items-center gap-3">
          <span className="text-sm text-muted-foreground">Add at least one seed</span>
          <Button disabled>Write report</Button>
        </span>
        <Button variant="ghost" size="icon" aria-label="Add a seed">
          <PlusIcon aria-hidden />
        </Button>
      </Specimen>
    </>
  );
}

type FieldProps = Readonly<{ id: string; label: string; children: ReactNode }>;

function Field({ id, label, children }: FieldProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

function FieldsSpecimen() {
  return (
    <Specimen
      name="Fields"
      note="Label above, helper or error below; focus is the 2 px ring."
      className="grid items-start gap-4 md:grid-cols-3"
    >
      <Field id="gallery-question" label="Question">
        <Input id="gallery-question" defaultValue="How will club players react at $219?" />
        <p className="text-xs text-muted-foreground">20–300 characters.</p>
      </Field>
      <Field id="gallery-link" label="Link">
        <Input
          id="gallery-link"
          aria-invalid
          aria-describedby="gallery-link-error"
          defaultValue="http://10.0.0.4/launch"
        />
        <p id="gallery-link-error" className="flex items-start gap-1.5 text-xs text-destructive">
          <CircleAlertIcon aria-hidden className="mt-px size-3.5 shrink-0" />
          Private addresses are blocked. Paste the text instead.
        </p>
      </Field>
      <Field id="gallery-seed" label="Base seed">
        <Input id="gallery-seed" disabled defaultValue="1000" className="readout" />
      </Field>
      <div className="md:col-span-3">
        <Field id="gallery-note" label="Pasted note">
          <Textarea
            id="gallery-note"
            defaultValue="Club players trial new paddles at the Thursday ladder; price talk starts in the forum within a day."
          />
        </Field>
      </div>
    </Specimen>
  );
}

function TabsSpecimen() {
  return (
    <Specimen name="Tabs" note="Underline tabs: the 2 px signal rule marks the current one.">
      <Tabs defaultValue="overview" className="w-full">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="knowledge">Knowledge</TabsTrigger>
          <TabsTrigger value="world">World</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="max-w-measure text-ink-2">
          What the world knows, who lives in it and how its runs went.
        </TabsContent>
        <TabsContent value="knowledge" className="max-w-measure text-ink-2">
          Entities, relations and facts mapped from the seeds.
        </TabsContent>
        <TabsContent value="world" className="max-w-measure text-ink-2">
          Segments, agents and their follow graph.
        </TabsContent>
      </Tabs>
    </Specimen>
  );
}

function ChoicesSpecimen() {
  return (
    <Specimen
      name="Choices"
      note="Checked and filled states are ink: selecting is not acting."
      className="gap-x-8 gap-y-4"
    >
      <label className="inline-flex min-h-6 items-center gap-2 text-md">
        <Switch defaultChecked /> Follow live
      </label>
      <label className="inline-flex min-h-6 items-center gap-2 text-md">
        <Switch /> Show replicas
      </label>
      <span className="flex w-64 max-w-full flex-col gap-2">
        <span id="gallery-replicas" className="text-sm font-medium">
          Replicas
        </span>
        <Slider aria-labelledby="gallery-replicas" defaultValue={[3]} min={1} max={7} />
      </span>
      <label className="inline-flex min-h-6 items-center gap-2 text-md">
        <input type="checkbox" defaultChecked className="size-4 accent-foreground" /> Pair with A
      </label>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="sr-only">Run preset</legend>
        {["Quick", "Standard", "Thorough"].map((preset) => (
          <label key={preset} className="inline-flex min-h-6 items-center gap-2 text-md">
            <input
              type="radio"
              name="gallery-preset"
              defaultChecked={preset === "Standard"}
              className="size-4 accent-foreground"
            />
            {preset}
          </label>
        ))}
      </fieldset>
    </Specimen>
  );
}

const SEGMENT_ROWS = [
  ["Club players", "34%", "27", "41%"],
  ["Recreational", "28%", "22", "19%"],
  ["Coaches", "22%", "18", "33%"],
] as const;
const EXPORT_COLUMNS: readonly TableColumn[] = [
  { key: "segment", label: "Segment" },
  { key: "share", label: "Share", numeric: true },
  { key: "agents", label: "Agents", numeric: true },
  { key: "intent", label: "Intent", numeric: true },
];
const EXPORT_ROWS = SEGMENT_ROWS.map(([segment, share, agents, intent]) => ({
  segment,
  share,
  agents,
  intent,
}));

function TableSpecimen() {
  return (
    <Specimen
      name="Table"
      note="Muted head, 40 px rows, hairline rules, tabular figures; caption-row export toolbar."
      className="block"
    >
      <div className="flex max-w-xl flex-wrap items-center justify-between gap-2 pb-2">
        <p className="readout text-sm text-muted-foreground">Segments · n = 80 agents</p>
        <TableExport filename="gallery-segments.csv" columns={EXPORT_COLUMNS} rows={EXPORT_ROWS} />
      </div>
      <Table className="max-w-xl">
        <TableHeader>
          <TableRow>
            <TableHead>Segment</TableHead>
            <TableHead className="text-right">Share</TableHead>
            <TableHead className="text-right">Agents</TableHead>
            <TableHead className="text-right">Intent</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {SEGMENT_ROWS.map(([segment, share, agents, intent]) => (
            <TableRow key={segment}>
              <TableCell>{segment}</TableCell>
              <TableCell className="text-right">{share}</TableCell>
              <TableCell className="text-right">{agents}</TableCell>
              <TableCell className="text-right">{intent}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Specimen>
  );
}

function SkeletonSpecimen() {
  return (
    <Specimen
      name="Skeleton"
      note="First loads only; refetches keep the previous render."
      className="block"
    >
      <div className="flex max-w-md flex-col gap-2.5">
        <Skeleton className="h-3 w-[30%]" />
        <Skeleton className="h-6 w-[90%]" />
        <Skeleton className="h-6 w-[60%]" />
        <Skeleton className="h-3 w-[40%]" />
      </div>
    </Specimen>
  );
}

export function PrimitivesSection() {
  return (
    <>
      <ButtonsSpecimen />
      <FieldsSpecimen />
      <TabsSpecimen />
      <ChoicesSpecimen />
      <TableSpecimen />
      <SkeletonSpecimen />
      <OverlaysSpecimen />
    </>
  );
}
