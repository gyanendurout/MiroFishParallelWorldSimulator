import type { SystemBlock } from "@/lib/ai/types";

import { block } from "./shared";

export const PROMPT_VERSION = "interview-chat@1";

/** ENGINE §18.1: blocks A and B (cached) + block C; agent model, streamed (lib/ai/stream.ts). */
export function buildInterviewInstructions(input: { readonly blockA: string; readonly blockB: string; readonly blockC: string }): SystemBlock[] {
  return [block(input.blockA, true), block(input.blockB, true), block(input.blockC)];
}
