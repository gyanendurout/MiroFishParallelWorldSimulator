/** Phrase banks for plausible mock text (ENGINE.md section 19, FR-MOCK-02). Placeholders: {subject} {concern} {topic}. */
export const FIRST_NAMES = [
  "Avery",
  "Jordan",
  "Riley",
  "Casey",
  "Morgan",
  "Quinn",
  "Taylor",
  "Jamie",
  "Rowan",
  "Skyler",
  "Drew",
  "Parker",
  "Reese",
  "Hayden",
  "Emerson",
  "Blake",
] as const;
export const LAST_NAMES = [
  "Nguyen",
  "Garcia",
  "Patel",
  "Smith",
  "Okafor",
  "Kim",
  "Rossi",
  "Silva",
  "Cohen",
  "Murphy",
  "Haddad",
  "Larsen",
  "Tanaka",
  "Moreau",
  "Brooks",
  "Ortiz",
] as const;

export const POSITIVE_LINES = [
  "Honestly impressed by {subject} so far.",
  "{subject} seems to get {concern} right.",
  "Starting to think {subject} is worth a look.",
] as const;
export const NEGATIVE_LINES = [
  "Not convinced {subject} is worth it.",
  "Still worried about {concern} with {subject}.",
  "{subject} feels overhyped to me.",
] as const;
export const NEUTRAL_LINES = [
  "Still weighing {subject} against what I already have.",
  "Curious what others think about {concern}.",
  "No strong opinion on {subject} yet.",
] as const;
export const OFF_SUBJECT_LINES = [
  "Anyone else focused on {topic} this week?",
  "Good session today, mostly working on {topic}.",
  "Looking for tips on {topic}.",
] as const;

export const LIKELIHOOD_WORDS = [
  "",
  "definitely not going to buy it",
  "probably not going to buy it",
  "not sure",
  "probably going to buy it",
  "definitely going to buy it",
] as const;

export function fill(template: string, words: Readonly<Record<string, string>>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => words[key] ?? key);
}
