// lib/engine/knowledge/normalize.ts — merge-time name forms (ENGINE §2.3); extraction output is normalised by T1.2e's normalizeKgExtraction
const CORPORATE_SUFFIXES = new Set([
  "inc",
  "llc",
  "ltd",
  "co",
  "corp",
  "corporation",
  "company",
  "gmbh",
  "plc",
]);

/** NFKC → lowercase → & → " and " → strip diacritics → alnum and spaces → collapse → drop "the " → drop suffixes. */
export function normalizeName(name: string): string {
  const base = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^the /, "");
  const words = base.split(" ");
  while (words.length > 1 && CORPORATE_SUFFIXES.has(words.at(-1) ?? "")) words.pop();
  return words.join(" ").trim();
}

/** Character trigrams of "  " + name + " " (pg_trgm style). */
export function trigrams(name: string): Set<string> {
  const padded = `  ${name} `;
  const out = new Set<string>();
  for (let i = 0; i + 3 <= padded.length; i++) out.add(padded.slice(i, i + 3));
  return out;
}

export function jaccardSets(x: ReadonlySet<string>, y: ReadonlySet<string>): number {
  let inter = 0;
  for (const t of x) if (y.has(t)) inter++;
  const union = x.size + y.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function trigramSimilarity(a: string, b: string): number {
  return jaccardSets(trigrams(a), trigrams(b));
}

/** One name's tokens are a strict subset of the other's ("kestrel" vs "kestrel paddles"). */
export function isTokenSubset(a: string, b: string): boolean {
  const ta = new Set(a.split(" ").filter(Boolean));
  const tb = new Set(b.split(" ").filter(Boolean));
  if (ta.size === tb.size) return false;
  const [small, large] = ta.size < tb.size ? [ta, tb] : [tb, ta];
  return [...small].every((t) => large.has(t));
}

/** Fact de-duplication form (ENGINE §2.3 step 5): NFKC, lowercase, whitespace collapsed. */
export function matchForm(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}
