// lib/engine/population/library.ts
import type { ActorRole, LibrarySegmentId, Segment } from "@/lib/engine/schemas";
import { truncate } from "@/lib/engine/schemas/normalize";
import { ACTOR_OVERLAY, actorOverlayCount, SEGMENT_LIBRARY } from "@/lib/templates";

export type LibrarySkeptic = {
  readonly segmentId: LibrarySegmentId;
  readonly baselineSentiment: number;
};
export type OverlayActor = {
  readonly key: string;
  readonly name: string;
  readonly role: ActorRole;
};

/** NamedActorSchema caps actor names at 60 characters (code points, cut without splitting one). */
const MAX_ACTOR_NAME_CHARS = 60;
const PERCENT = 100;

/** ENGINE §3.4–3.5: complete library segments with the scenario's percent shares (absent or 0 = unused) and an example's skeptic. */
export function librarySegments(
  sharesPercent: Readonly<Partial<Record<LibrarySegmentId, number>>>,
  skeptic?: LibrarySkeptic,
): Segment[] {
  return SEGMENT_LIBRARY.filter((s) => (sharesPercent[s.id] ?? 0) > 0).map((s) => {
    const share = (sharesPercent[s.id] ?? 0) / PERCENT;
    return skeptic?.segmentId === s.id
      ? {
          ...s,
          share,
          isSkeptic: true,
          baseline: { ...s.baseline, sentiment: skeptic.baselineSentiment },
        }
      : { ...s, share };
  });
}

/** The first actorOverlayCount(N) overlay actors (ENGINE §3.4); the brand account is named after the subject. */
export function overlayActors(agents: number, subjectName: string): OverlayActor[] {
  return ACTOR_OVERLAY.slice(0, actorOverlayCount(agents)).map((a) => ({
    key: a.key,
    name:
      a.key === "subject-official"
        ? truncate(`${subjectName} Official`, MAX_ACTOR_NAME_CHARS)
        : a.name,
    role: a.role,
  }));
}
