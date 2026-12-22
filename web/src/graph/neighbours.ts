// The claims linked to one claim, in the groups the Graph tab draws, and which of them stand there
// before the rest are asked for.

import type { ClaimEdge, ClaimNode, Relation } from "../api";

export interface Link {
  node: ClaimNode;
  edge: ClaimEdge;
}

export interface Group {
  key: string;
  /** The relation, or the other essay's claims. */
  kind: Relation | "compare";
  /** It bears on the claim in the middle, the claim in the middle bears on it, or neither. */
  side: "before" | "after" | "beside";
  links: Link[];
}

/** How many linked claims stand with the claim in the middle until the reader asks for the rest. */
export const FIRST = 3;

const ORDER: Relation[] = ["supports", "motivates", "carries_out", "part_of", "addresses", "qualifies", "illustrates"];

/** Every claim linked to `subject`, once each, in groups: what bears on it, what it bears on, the other essay, the rest. */
export function groupsAround(nodes: readonly ClaimNode[], edges: readonly ClaimEdge[], subject: string): Group[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const groups = new Map<string, Group>();
  const seen = new Set<string>([subject]);
  const add = (kind: Group["kind"], side: Group["side"], id: string, edge: ClaimEdge) => {
    const node = byId.get(id);
    if (!node || seen.has(id)) return;
    seen.add(id);
    const key = `${side}:${kind}`;
    if (!groups.has(key)) groups.set(key, { key, kind, side, links: [] });
    groups.get(key)!.links.push({ node, edge });
  };
  for (const side of ["before", "after"] as const)
    for (const relation of ORDER)
      for (const edge of edges) {
        if (edge.relation !== relation) continue;
        if (side === "before" && edge.to === subject) add(relation, side, edge.from, edge);
        if (side === "after" && edge.from === subject) add(relation, side, edge.to, edge);
      }
  for (const across of [true, false])
    for (const edge of edges) {
      if (edge.relation !== "complements" || !!edge.comparison_id !== across) continue;
      if (edge.from !== subject && edge.to !== subject) continue;
      add(across ? "compare" : "complements", "beside", edge.from === subject ? edge.to : edge.from, edge);
    }
  const list = [...groups.values()];
  // The links the author states come first in each group.
  for (const group of list) group.links.sort((a, b) => Number(b.edge.basis === "stated") - Number(a.edge.basis === "stated"));
  return list;
}

/**
 * The few claims that stand first: one that bears on the claim, one it bears on, one from the other
 * essay, then round again until there are `count`. They keep the groups and the order they have
 * among all the claims. A claim in `home`, the way back to the
 * sentence, takes the first place.
 */
export function firstOf(groups: readonly Group[], count = FIRST, home: readonly string[] = []): Group[] {
  const queue = (of: readonly Group[]) => {
    const links = of.flatMap((group) => group.links);
    const rank = ({ node, edge }: Link) => (home.includes(node.id) ? 0 : edge.basis === "stated" ? 1 : 2);
    return links.sort((a, b) => rank(a) - rank(b));
  };
  const queues = [
    queue(groups.filter((group) => group.side === "before")),
    queue(groups.filter((group) => group.side === "after")),
    queue(groups.filter((group) => group.kind === "compare")),
    queue(groups.filter((group) => group.kind === "complements")),
  ];
  const back = (each: Link[]) => Number(!!each[0] && home.includes(each[0].node.id));
  queues.sort((a, b) => back(b) - back(a));
  const chosen = new Set<Link>();
  while (chosen.size < count && queues.some((each) => each.length))
    for (const each of queues) {
      const link = chosen.size < count ? each.shift() : undefined;
      if (link) chosen.add(link);
    }
  return groups.map((group) => ({ ...group, links: group.links.filter((link) => chosen.has(link)) })).filter((group) => group.links.length > 0);
}

export const countLinks = (groups: readonly Group[]) => groups.reduce((sum, group) => sum + group.links.length, 0);
