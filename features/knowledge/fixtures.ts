/**
 * TEMPORARY fixture (USE_FIXTURES=1; removed in T4.7.5): a connected 48-entity graph for `fx-scn-launch`.
 * Deterministic so screenshots are stable.
 */
import type { KnowledgeGraphDto } from "./queries";

const TYPES = ["product", "brand", "person", "organization", "community", "event", "concept", "place"] as const;
const NAMES = [
  "Kestrel Apex Foam", "Vantage Edge", "Courtside News", "Coach Ana", "Club Grinders", "Spring Open",
  "Spin", "Austin", "Rival Co", "Foam core", "Carbon face", "Warranty", "Dana Ruiz", "Pickle Hub",
  "Value seekers", "Price war", "Demo day", "Seattle", "Pro tour", "Forum thread", "Paddle test",
  "Sam Okafor", "Net Gear", "Weekend league", "Recall note", "Edge guard", "Tournament", "Retail partner",
  "Discount code", "Flagship", "Grip tape", "Reviewer", "Influencer", "Beginners", "Coach clinic",
  "Durability", "Power", "Control", "Sound", "Weight", "Return policy", "Launch day", "Pre-order",
  "Stock", "Review roundup", "Social buzz", "Sponsor", "League rules",
];

export function knowledgeFixture(): KnowledgeGraphDto {
  const nodes = NAMES.map((name, i) => ({
    id: `fx-ent-${i}`,
    name,
    type: i === 0 ? "product" : (TYPES[i % TYPES.length] ?? "concept"),
    salience: Math.max(0.05, 1 - i / NAMES.length),
    mentions: 40 - i,
    aliases: i === 0 ? ["Apex Foam", "the Apex"] : [],
    description: i === 0 ? "The foam-core paddle launching at $219." : `Mentioned across the seeds as ${name.toLowerCase()}.`,
    isSubject: i === 0,
  }));
  const links = NAMES.flatMap((_, i) =>
    i === 0
      ? []
      : [
          { id: `fx-rel-${i}`, source: `fx-ent-${i % 5 === 0 ? 0 : Math.floor(i / 3)}`, target: `fx-ent-${i}`, type: i % 2 ? "mentions" : "competes_with", weight: 1 },
        ],
  );
  return {
    nodes,
    links,
    facts: [
      { id: "fx-fact-1", statement: "MSRP is $219", entityIds: ["fx-ent-0"], quote: "Kestrel Apex Foam launches at $219.", seedDocumentId: "fx-seed-1", confidence: 0.9, salience: 0.9 },
      { id: "fx-fact-2", statement: "Carbon face", entityIds: ["fx-ent-0", "fx-ent-10"], quote: "a carbon face and a 16 mm foam core", seedDocumentId: "fx-seed-1", confidence: 0.8, salience: 0.7 },
    ],
    stats: null,
    stale: false,
    truncated: false,
  };
}
