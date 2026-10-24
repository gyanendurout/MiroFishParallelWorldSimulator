type NodeLike = Readonly<{
  id: string;
  name: string;
  type: string;
  salience: number;
  mentions: number;
  relations: number;
}>;
type FactLike = Readonly<{
  id: string;
  statement: string;
  entityIds: readonly string[];
  quote: string;
  seedDocumentId: string | null;
  salience: number;
}>;
type LinkLike = Readonly<{ source: string; target: string; type: string }>;
export type EntityRow = Readonly<{
  id: string;
  name: string;
  type: string;
  mentions: number;
  relations: number;
  salience: number;
}>;
export type EntitySort = "salience" | "mentions" | "relations" | "name";

/** FR-KG-04: the graph and the table list the same filtered set. */
export function entityRows(
  nodes: readonly NodeLike[],
  { type, sort }: Readonly<{ type: string | null; sort: EntitySort }>,
): EntityRow[] {
  const rows = nodes
    .filter((node) => type === null || node.type === type)
    .map(({ id, name, type: kind, mentions, relations, salience }) => ({
      id,
      name,
      type: kind,
      mentions,
      relations,
      salience,
    }));
  return rows.toSorted((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : b[sort] - a[sort]));
}

export function factsFor<F extends FactLike>(facts: readonly F[], entityId: string): F[] {
  return facts
    .filter((fact) => fact.entityIds.includes(entityId))
    .toSorted((a, b) => b.salience - a.salience);
}

type Relation = Readonly<{ verb: string; targets: { id: string; name: string }[] }>;

/** Pass the DTO links (string ids): react-force-graph replaces source/target with node objects on its own copies. */
export function relationGroups(
  links: readonly LinkLike[],
  nodes: readonly Readonly<{ id: string; name: string }>[],
  entityId: string,
): Relation[] {
  const names = new Map(nodes.map((node) => [node.id, node.name]));
  const pairs = links.flatMap((link): [string, string][] => {
    if (link.source === entityId) return [[link.type, link.target]];
    return link.target === entityId ? [[link.type, link.source]] : [];
  });
  const verbs = [...new Set(pairs.map(([verb]) => verb))].toSorted();
  return verbs.map((verb) => ({
    verb,
    targets: pairs
      .filter(([candidate]) => candidate === verb)
      .map(([, id]) => ({ id, name: names.get(id) ?? id })),
  }));
}
