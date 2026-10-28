// Reads an AI SDK UI message stream body (server-sent events).
export type StreamPart = { readonly type: string; readonly [key: string]: unknown };

export function sseParts(body: string): readonly StreamPart[] {
  return body
    .split("\n")
    .filter((line) => line.startsWith("data: "))
    .map((line) => line.slice("data: ".length))
    .filter((data) => data !== "[DONE]")
    .map((data) => JSON.parse(data) as StreamPart);
}

export function streamedText(parts: readonly StreamPart[]): string {
  return parts
    .filter((part) => part.type === "text-delta")
    .map((part) => String(part["delta"] ?? ""))
    .join("");
}
