import { z } from "zod";

import { PanelQuestionSchema } from "@/lib/engine/schemas";

const MAX_REPLICA_INDEX = 6;
const MESSAGE_MAX = 2000;

/** R26 body; the client's useChat transport sends it through prepareSendMessagesRequest (hand-off H4). */
export const ChatTurnBody = z.strictObject({
  interviewId: z.uuid().optional(),
  runGroupId: z.uuid(),
  replicaIndex: z.int().min(0).max(MAX_REPLICA_INDEX).default(0),
  agentId: z.uuid(),
  message: z.string().trim().min(1).max(MESSAGE_MAX),
});
export type ChatTurnBody = z.infer<typeof ChatTurnBody>;

export const InterviewQuery = z.object({ include: z.enum(["answers"]).optional() });
export type InterviewQuery = z.infer<typeof InterviewQuery>;

/** Wire selection (API.md R27); the command maps it onto the engine's `PanelSelection`. */
const PanelSelectionInput = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("all") }),
  z.strictObject({
    mode: z.literal("quota"),
    perSegment: z.record(z.string().max(12), z.int().min(0)),
  }),
  z.strictObject({ mode: z.literal("random"), k: z.int().min(1) }),
  z.strictObject({ mode: z.literal("agents"), agentIds: z.array(z.uuid()).min(1) }),
]);
export type PanelSelectionInput = z.infer<typeof PanelSelectionInput>;

/** Above 300 agents or 20 questions is 422 in the command (PD-6). `dryRun` answers the estimate only (addendum G4). */
export const CreatePanelBody = z.strictObject({
  requestId: z.uuid().optional(),
  runGroupId: z.uuid(),
  replicaIndex: z.int().min(0).max(MAX_REPLICA_INDEX).default(0),
  title: z.string().trim().min(1).max(120).optional(),
  dryRun: z.boolean().optional(),
  selection: PanelSelectionInput,
  questions: z.array(PanelQuestionSchema).min(1),
});
export type CreatePanelBody = z.infer<typeof CreatePanelBody>;
