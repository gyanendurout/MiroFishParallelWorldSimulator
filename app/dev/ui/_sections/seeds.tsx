"use client";

import { SeedDropzone } from "@/features/seeds/components/seed-dropzone";
import { SeedList } from "@/features/seeds/components/seed-list";
import type { SeedDto } from "@/features/seeds/seed-model";

import { Specimen } from "./specimen";

const SAMPLE: SeedDto = {
  id: "sample-seed-1",
  kind: "file",
  title: "paddle-spec.pdf",
  filename: "paddle-spec.pdf",
  sourceUrl: null,
  finalUrl: null,
  fetchedAt: null,
  byteSize: 2_202_009,
  charCount: 14_210,
  wordCount: 2_340,
  parseWarnings: [],
  extractedAt: null,
  createdAt: "2026-10-18T12:40:00Z",
  preview:
    "Kestrel Apex Foam: carbon face, 16 mm foam core, 8.1 oz. Built for spin without the dead spots of older foam designs.",
};
const LINK: SeedDto = {
  ...SAMPLE,
  id: "sample-seed-2",
  kind: "url",
  title: "Paddle review: foam cores in 2026",
  filename: null,
  byteSize: null,
  sourceUrl: "https://www.example.com/paddle-review",
  wordCount: 3_105,
};
const noop = () => undefined;

/** Seed intake (T4.2.8): the dashed well (only here), its drag-over state, and every list row state. */
export function SeedsSection() {
  return (
    <>
      <Specimen
        name="Seed dropzone"
        note="Idle well: Browse is the keyboard path."
        className="block"
      >
        <SeedDropzone scenarioId="sample-gallery" onAdded={noop} onRejected={noop} onUploading={noop} />
      </Specimen>
      <Specimen
        name="Dropzone · drag over"
        note="2 px solid signal border and wash."
        className="block"
      >
        <SeedDropzone
          scenarioId="sample-gallery"
          onAdded={noop}
          onRejected={noop}
          onUploading={noop}
          forceDragging
        />
      </Specimen>
      <Specimen name="Seed list" note="Ready, Reading and Failed rows." className="block">
        <SeedList
          seeds={[SAMPLE, LINK]}
          reading={["press-release.docx"]}
          failures={[
            {
              id: "sample-fail-1",
              name: "tool.exe",
              reason: "Unsupported file type. Use PDF, DOCX, TXT or MD.",
            },
          ]}
          onRemove={async () => undefined}
          onDismissFailure={noop}
        />
      </Specimen>
      <Specimen name="Seed list · empty" className="block">
        <SeedList
          seeds={[]}
          reading={[]}
          failures={[]}
          onRemove={async () => undefined}
          onDismissFailure={noop}
        />
      </Specimen>
    </>
  );
}
