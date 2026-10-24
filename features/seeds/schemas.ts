import { z } from "zod";

const MIN_TEXT_CHARS = 50;
const TITLE_MAX = 120;
const URL_MAX = 2048;

export const TextSeedBody = z.strictObject({
  text: z.string().trim().min(MIN_TEXT_CHARS, "Paste at least 50 characters."),
  title: z.string().trim().min(1).max(TITLE_MAX).optional(),
});
export const UrlSeedBody = z.strictObject({ url: z.string().trim().min(1).max(URL_MAX) });
export type TextSeedBody = z.infer<typeof TextSeedBody>;
export type UrlSeedBody = z.infer<typeof UrlSeedBody>;

/** A multipart `title` part applies when a single file is sent (API.md R6). */
export const SEED_TITLE_MAX = TITLE_MAX;
