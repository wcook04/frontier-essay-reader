// What the argument map draws, derived once from the graph: each claim with its essay, the
// comparisons it takes part in and the claims it works alongside; and each essay as a tree, every
// claim hanging from one claim it bears on. facing.ts sets the trees on the page.

import { edgeKey } from "../api";
import type { ClaimEdge, ClaimNode, Comparison, EditionId, Graph } from "../api";
import type { Corpus } from "../corpus";
import { RELATION_ORDER } from "../words";

export const EDITIONS: EditionId[] = ["amodei", "openai"];

export interface MapClaim extends ClaimNode {
  edition: EditionId;
  /** Comparisons whose sides share a sentence with this claim. */
  comparisons: string[];
  /** Claims joined to this one by `complements`, shown as a tag at the card's foot. */
  alongside: string[];
  /** Where the claim's first sentence comes in its essay. */
  at: number;
}

export interface MapModel {
  claims: Map<string, MapClaim>;
  edges: ClaimEdge[];
  /** Edges drawn as lines: every relation but `complements`. */
  drawn: ClaimEdge[];
  byEdition: Record<EditionId, string[]>;
  roots: Record<EditionId, string>;
  comparisons: Comparison[];
  /** The specific claim pairs chosen for each comparison, separate from shared quotations. */
  pairs: Map<string, ClaimEdge[]>;
  /** Comparison id → the claims on both sides that take part in it. */
  members: Map<string, Set<string>>;
  /** On a map opened from a file: its own kinds of link in order, and those that read the same from both ends. */
  file?: { kinds: readonly string[]; plain: ReadonlySet<string> };
}

export { edgeKey };

export function buildModel(graph: Graph, corpus: Corpus): MapModel {
  const claims = new Map<string, MapClaim>();
  const byEdition: Record<EditionId, string[]> = { amodei: [], openai: [] };
  const place = new Map<string, number>();
  for (const edition of EDITIONS) for (const sid of corpus.editions[edition].order) place.set(sid, place.size);
  for (const [id, node] of Object.entries(graph.nodes)) {
    const edition = corpus.editionOf(node.sentence_ids[0]) ?? "amodei";
    const at = Math.min(...node.sentence_ids.map((sid) => place.get(sid) ?? Infinity));
    claims.set(id, { id, ...node, edition, comparisons: [], alongside: [], at });
    byEdition[edition].push(id);
  }
  const members = new Map<string, Set<string>>();
  for (const c of graph.comparisons) {
    const sentences = new Set([...c.sides.amodei, ...c.sides.openai]);
    const set = new Set<string>();
    for (const claim of claims.values())
      if (claim.sentence_ids.some((s) => sentences.has(s))) {
        set.add(claim.id);
        claim.comparisons.push(c.id);
      }
    members.set(c.id, set);
  }
  const pairs = new Map<string, ClaimEdge[]>();
  for (const edge of graph.edges) {
    if (!edge.comparison_id) continue;
    const row = pairs.get(edge.comparison_id) ?? [];
    row.push(edge);
    pairs.set(edge.comparison_id, row);
  }
  const drawn = graph.edges.filter((e) => e.relation !== "complements" && claims.has(e.from) && claims.has(e.to));
  for (const e of graph.edges)
    if (e.relation === "complements" && claims.has(e.from) && claims.has(e.to)) {
      claims.get(e.from)!.alongside.push(e.to);
      claims.get(e.to)!.alongside.push(e.from);
    }
  // The root is the essay's first thesis. Claims can lead to it, and it can lead to claims of its own.
  const roots = {} as Record<EditionId, string>;
  for (const edition of EDITIONS) roots[edition] = graph.theses.find((t) => claims.get(t)?.edition === edition) ?? byEdition[edition][0];
  return { claims, edges: graph.edges, drawn, byEdition, roots, pairs, comparisons: graph.comparisons, members };
}

/** One model for each graph, so the map and whatever prepares it ahead work on the same one. */
const models = new WeakMap<Graph, MapModel>();
export function modelFor(graph: Graph, corpus: Corpus): MapModel {
  let model = models.get(graph);
  if (!model) models.set(graph, (model = buildModel(graph, corpus)));
  return model;
}

// ---- The tree and its folding ---------------------------------------------------------------
// Each essay is drawn as a tree: its main claim on top, and every other claim under one claim it
// bears on. A claim that bears on several hangs from the one nearest the main claim, then by the
// kind of link (a reason before a caveat, an example or an answer), then by a link the author
// states before one this site reads in. A claim the main claim itself leads to stands under it as
// well, in a group whose heading says so ("Motivates" beside "Motivated by"). The map opens on
// each main claim and the claims directly under it; selecting a claim opens the claims under it.

interface Under {
  /** Claim → the claims directly under it, kind by kind and in the essay's order within a kind. */
  kids: Map<string, string[]>;
  /** Claim → the claim it hangs from. */
  above: Map<string, string>;
  /** Claim → how it bears on the claim it hangs from, and the link that says so. */
  by: Map<string, { rel: string; edge?: ClaimEdge }>;
  /** Claim → how many claims are under it at any depth. */
  total: Map<string, number>;
}

/** Ends the kind of a link that runs the other way: from the claim above to the one under it. */
export const UP = ":up";
/** The kind of a link without its direction. */
export const kindOf = (rel: string) => (rel.endsWith(UP) ? rel.slice(0, -UP.length) : rel);
/** The kinds of link in the order their groups stand under a claim: what bears on it, then what it leads to. */
export const KINDS: readonly string[] = [...RELATION_ORDER, ...RELATION_ORDER.map((rel) => rel + UP)];
/** The last group of a map opened from a file: cards the main claim does not reach. */
export const APART = "apart";

/** The essays this map draws: both, or one tree for a map opened from a file. */
export const treesOf = (model: MapModel) => EDITIONS.filter((edition) => model.roots[edition]);

const unders = new WeakMap<MapModel, Under>();
export function underOf(model: MapModel): Under {
  let u = unders.get(model);
  if (u) return u;
  const kids = new Map<string, string[]>();
  const above = new Map<string, string>();
  const by = new Map<string, { rel: string; edge?: ClaimEdge }>();
  const kinds = model.file?.kinds ?? KINDS;
  const rank = (rel: string) => kinds.indexOf(rel);
  const upward = (rel: string) => (model.file?.plain.has(rel) ? rel : rel + UP);
  for (const edition of treesOf(model)) {
    const ids = model.byEdition[edition];
    const mine = new Set(ids);
    const root = model.roots[edition];
    const out = new Map<string, ClaimEdge[]>();
    const into = new Map<string, ClaimEdge[]>();
    for (const e of model.drawn) {
      if (!mine.has(e.from) || !mine.has(e.to)) continue;
      out.set(e.from, [...(out.get(e.from) ?? []), e]);
      into.set(e.to, [...(into.get(e.to) ?? []), e]);
    }
    const depth = new Map<string, number>([[root, 0]]);
    const spread = (from: string[]) => {
      for (let row = from; row.length; ) {
        const next: string[] = [];
        for (const id of row)
          for (const e of into.get(id) ?? [])
            if (!depth.has(e.from)) (depth.set(e.from, depth.get(id)! + 1), next.push(e.from));
        row = next;
      }
    };
    // The claims the main claim leads to stand with those that lead to it.
    const led = new Map((out.get(root) ?? []).map((e) => [e.to, e]));
    for (const e of into.get(root) ?? []) (led.delete(e.from), depth.set(e.from, 1));
    for (const id of led.keys()) depth.set(id, 1);
    spread(ids.filter((id) => depth.get(id) === 1));
    const hang = (id: string, to: string, rel: string, edge?: ClaimEdge) => {
      above.set(id, to);
      by.set(id, { rel, edge });
      kids.set(to, [...(kids.get(to) ?? []), id]);
    };
    // The link a claim hangs by, where it bears on several claims: the nearest to the main claim, a
    // reason before a caveat, a link the author states, a claim on the same topic, the nearest in the essay.
    const choose = (id: string) => {
      const me = model.claims.get(id)!;
      const stated = (e: ClaimEdge) => Number(e.basis !== "stated");
      const apart = (e: ClaimEdge) => Number(model.claims.get(e.to)!.topic_ids[0] !== me.topic_ids[0]);
      const far = (e: ClaimEdge) => Math.abs(model.claims.get(e.to)!.at - me.at);
      return (out.get(id) ?? []).filter((e) => depth.has(e.to) && depth.get(e.to)! < depth.get(id)!)
        .sort((a, b) => depth.get(a.to)! - depth.get(b.to)! || rank(a.relation) - rank(b.relation) || stated(a) - stated(b) || apart(a) - apart(b) || far(a) - far(b))[0];
    };
    const place = (id: string) => {
      const up = led.get(id);
      if (up) return hang(id, root, upward(up.relation), up);
      const edge = choose(id);
      hang(id, edge.to, edge.relation, edge);
    };
    for (const id of ids) if (id !== root && depth.has(id)) place(id);
    // A part the links do not lead from hangs from a claim that leads to it, or else from one it goes with.
    for (let guard = 0; guard < ids.length; guard++) {
      const loose = ids.filter((id) => !depth.has(id));
      if (!loose.length) break;
      const up = model.drawn.find((e) => depth.has(e.from) && mine.has(e.to) && !depth.has(e.to));
      const ends = [...loose].sort((a, b) => Number(!!out.get(a)) - Number(!!out.get(b)));
      const beside = ends.find((id) => model.claims.get(id)!.alongside.some((p) => depth.has(p)));
      const top = up?.to ?? beside ?? ends[0];
      const partner = up?.from ?? model.claims.get(top)!.alongside.find((p) => depth.has(p)) ?? root;
      depth.set(top, depth.get(partner)! + 1);
      hang(top, partner, up ? upward(up.relation) : beside || !model.file ? "complements" : APART, up);
      spread([top]);
      for (const id of ids) if (depth.has(id) && !above.has(id) && id !== root) place(id);
    }
  }
  for (const [id, row] of kids)
    kids.set(id, row.sort((a, b) => rank(by.get(a)!.rel) - rank(by.get(b)!.rel) || model.claims.get(a)!.at - model.claims.get(b)!.at));
  const total = new Map<string, number>();
  for (const id of kids.keys()) total.set(id, below(kids, id).size);
  unders.set(model, (u = { kids, above, by, total }));
  return u;
}

function below(kids: Map<string, string[]>, id: string): Set<string> {
  const seen = new Set<string>();
  const stack = [...(kids.get(id) ?? [])];
  while (stack.length) {
    const next = stack.pop()!;
    if (seen.has(next) || next === id) continue;
    seen.add(next);
    stack.push(...(kids.get(next) ?? []));
  }
  return seen;
}
