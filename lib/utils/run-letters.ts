const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Run letters follow creation order (oldest = A); the hub, the Runs tab and reports all use them. */
export function runLetters(
  groups: readonly Readonly<{ id: string; createdAt: string }>[],
): Map<string, string> {
  const oldestFirst = groups.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
  return new Map(oldestFirst.map((group, i) => [group.id, LETTERS[i % LETTERS.length] ?? "?"]));
}
