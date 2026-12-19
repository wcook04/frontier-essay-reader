// What the argument map draws, derived once from the graph: each claim with its essay, the
// comparisons it takes part in and the claims it works alongside; and each essay as a tree, every
// claim hanging from one claim it bears on. The tree is what folds and what is drawn (tree.ts);
// a claim's other links are drawn when the claim is selected (links.ts).

import { edgeKey } from "../api";
import type { ClaimEdge, ClaimNode, Comparison, EditionId, Graph, Relation } from "../api";
import type { Corpus } from "../corpus";
import type { Rect } from "./engine/types";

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
  /** On a folded copy: the map it was folded from. */
  whole?: MapModel;
}

export { edgeKey };

export function buildModel(graph: Graph, corpus: Corpus): MapModel {
  const claims = new Map<string, MapClaim>();
  const byEdition: Record<EditionId, string[]> = { amodei: [], openai: [] };
  const place = new Map<string, number>();
  for (const edition of EDITIONS) for (const sid of corpus.editions[edition].marks.keys()) place.set(sid, place.size);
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
  // A root is a thesis of the essay that bears on no other claim.
  const bearsOn = new Set(drawn.map((e) => e.from));
  const roots = {} as Record<EditionId, string>;
  for (const edition of EDITIONS) {
    const theses = graph.theses.filter((t) => claims.get(t)?.edition === edition && !bearsOn.has(t));
    const sinks = byEdition[edition].filter((id) => !bearsOn.has(id));
    roots[edition] = theses[0] ?? sinks[0] ?? byEdition[edition][0];
  }
  return { claims, edges: graph.edges, drawn, byEdition, roots, pairs, comparisons: graph.comparisons, members };
}

/** A line of the tree lit for one link: the way from a claim up to the claim it hangs from. */
export interface Wire {
  key: string;
  rel: Relation;
  /** The claims at the two ends, in the data's direction: `from` bears on `to`. */
  from: string;
  to: string;
  d: string;
}

/** The heading over a group of claims: how they bear on the claim they hang from. */
export interface Label {
  key: string;
  rel: Relation;
  x: number;
  y: number;
  h: number;
}

export interface Tree {
  edition: EditionId;
  root: string;
  /** The tree's frame in world coordinates. */
  frame: Rect;
  count: number;
}

export interface Scene {
  cardW: number;
  boxes: Map<string, Rect>;
  /** The tree's lines as they stand: one path for each claim with claims on show under it. */
  lines: { key: string; d: string }[];
  /** The same lines link by link, to light one. */
  wires: Wire[];
  labels: Label[];
  /** The room kept above a card for the words of its links to the selected claim. */
  rooms: Map<string, Rect>;
  /** For each card, the left and right edge of the column it stands in. */
  lanes: Map<string, { x0: number; x1: number }>;
  /** Where the line under an open card leaves it, from the card's left edge. */
  stems: Map<string, number>;
  trees: Tree[];
  /** The essays one above the other, on a canvas taller than it is wide. */
  stacked: boolean;
  /** The space above each tree for its heading, and the gap between the trees. */
  headH: number;
  treeGap: number;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** The scale at which the scene fits the canvas it was chosen for. */
  fitK: number;
  /** The largest scale this drawing opens at, when it is not the whole map's. */
  cap?: number;
}

/** The card width of the two-card view, in rem: one of the widths the cards are measured at. */
export const PAIR_REM = 13;

/** Use the overview's measured cards to show one connection.
 * Keep the direction of a link within an essay. Across essays, show Amodei first. */
export function focusPair(model: MapModel, pair: ClaimEdge, heights: Map<number, Map<string, number>>,
  canvas: { w: number; h: number }, unit: number): Scene {
  const cardW = heights.has(Math.round(PAIR_REM * unit)) ? Math.round(PAIR_REM * unit) : Math.max(...heights.keys());
  const measured = heights.get(cardW)!;
  const ids = pair.comparison_id && model.claims.get(pair.from)!.edition === "openai"
    ? [pair.to, pair.from] : [pair.from, pair.to];
  // One line for the author plus the gap on .claim.
  const [a, b] = ids.map((id) => measured.get(id)! + Math.ceil(1.25 * unit) + 2);
  const space = 19 * unit;
  const gap = 3.75 * unit;
  const h = Math.max(a, b);
  const k = (width: number, height: number) => Math.min(canvas.w / width, canvas.h / height);
  const row = k(2 * cardW + space, h);
  const column = k(Math.max(cardW, space), a + b + gap);
  const stacked = row < 1 && column > row;
  const width = stacked ? Math.max(cardW, space) : 2 * cardW + space;
  const x = (width - cardW) / 2;
  const boxes = new Map<string, Rect>([
    [ids[0], { x: stacked ? x : 0, y: stacked ? 0 : (h - a) / 2, w: cardW, h: a }],
    [ids[1], { x: stacked ? x : cardW + space, y: stacked ? a + gap : (h - b) / 2, w: cardW, h: b }],
  ]);
  return { cardW, boxes, lines: [], wires: [], labels: [], rooms: new Map(), lanes: new Map(), stems: new Map(), trees: [],
    stacked: false, headH: 0, treeGap: 0, bounds: { x0: 0, y0: 0, x1: width, y1: stacked ? a + b + gap : h },
    fitK: stacked ? column : row };
}

/** One model for each graph, so the map and whatever prepares it ahead work on the same one. */
const models = new WeakMap<Graph, MapModel>();
export function modelFor(graph: Graph, corpus: Corpus): MapModel {
  let model = models.get(graph);
  if (!model) models.set(graph, (model = buildModel(graph, corpus)));
  return model;
}

/** The largest scale a fitted map opens at: past this a map with room to spare stays near reading size. */
export const FIT_MAX = 1.35;
/** A folded map has few cards: on a large monitor it may open larger, so the canvas is not left empty. */
export const FOLD_MAX = 1.8;

// ---- The tree and its folding ---------------------------------------------------------------
// Each essay is drawn as a tree: its main claim on top, and every other claim under one claim it
// bears on. A claim that bears on several hangs from the one nearest the main claim, then by the
// kind of link (a reason before a caveat, an example or an answer), then by a link the author
// states before one this site reads in. The map opens on each main claim and the claims directly
// under it; a claim's card unfolds the claims under it.

interface Under {
  /** Claim → the claims directly under it, kind by kind and in the essay's order within a kind. */
  kids: Map<string, string[]>;
  /** Claim → the claim it hangs from. */
  above: Map<string, string>;
  /** Claim → how it bears on the claim it hangs from, and the link that says so. */
  by: Map<string, { rel: Relation; edge?: ClaimEdge }>;
  /** Claim → how many claims are under it at any depth. */
  total: Map<string, number>;
}

/** The kinds of link in the order their groups stand under a claim. */
export const KINDS: Relation[] = ["supports", "motivates", "qualifies", "illustrates", "addresses", "complements"];

const unders = new WeakMap<MapModel, Under>();
export function underOf(folded: MapModel): Under {
  const model = folded.whole ?? folded;
  let u = unders.get(model);
  if (u) return u;
  const kids = new Map<string, string[]>();
  const above = new Map<string, string>();
  const by = new Map<string, { rel: Relation; edge?: ClaimEdge }>();
  const rank = (rel: Relation) => KINDS.indexOf(rel);
  for (const edition of EDITIONS) {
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
    spread([root]);
    const hang = (id: string, to: string, rel: Relation, edge?: ClaimEdge) => {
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
    for (const id of ids) {
      if (id === root || !depth.has(id)) continue;
      const edge = choose(id);
      hang(id, edge.to, edge.relation, edge);
    }
    // A part of the essay joined to the rest only by "goes with" hangs from the claim it goes with.
    for (let guard = 0; guard < ids.length; guard++) {
      const loose = ids.filter((id) => !depth.has(id));
      if (!loose.length) break;
      const top = loose.find((id) => !(out.get(id) ?? []).length) ?? loose[0];
      const partner = model.claims.get(top)!.alongside.find((p) => depth.has(p)) ?? root;
      depth.set(top, depth.get(partner)! + 1);
      hang(top, partner, "complements");
      spread([top]);
      for (const id of ids)
        if (depth.has(id) && !above.has(id) && id !== root) {
          const edge = choose(id);
          hang(id, edge.to, edge.relation, edge);
        }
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

/** Every claim under this one, at any depth. */
export const claimsUnder = (model: MapModel, id: string) => below(underOf(model).kids, id);

/** The claims a card must have open above it to be on show: the chain it hangs from, main claim first. */
export function chainTo(model: MapModel, id: string): string[] {
  const { above } = underOf(model);
  const out: string[] = [];
  for (let at = above.get(id), guard = 0; at && guard < model.claims.size; at = above.get(at), guard++) out.unshift(at);
  return out;
}

/** Every claim with claims under it: opening them all shows the whole map. */
export const allOpen = (model: MapModel) => new Set(underOf(model).kids.keys());

/** The claims on show when these cards are open: the main claims, and the claims under each open card on show. */
export function shownFor(model: MapModel, open: ReadonlySet<string>): Set<string> {
  const { kids } = underOf(model);
  const shown = new Set<string>();
  const stack = Object.values(model.roots);
  while (stack.length) {
    const id = stack.pop()!;
    if (shown.has(id)) continue;
    shown.add(id);
    if (open.has(id)) stack.push(...(kids.get(id) ?? []));
  }
  return shown;
}

/** The same map with only these claims to lay out. One object for each set, so its drawing is kept. */
const folds = new WeakMap<MapModel, Map<string, MapModel>>();
export function foldModel(model: MapModel, shown: ReadonlySet<string>): MapModel {
  if (shown.size >= model.claims.size) return model;
  const key = [...shown].sort().join();
  let kept = folds.get(model);
  if (!kept) folds.set(model, (kept = new Map()));
  let made = kept.get(key);
  if (!made) {
    const byEdition = {} as Record<EditionId, string[]>;
    for (const edition of EDITIONS) byEdition[edition] = model.byEdition[edition].filter((id) => shown.has(id));
    made = { ...model, byEdition, drawn: model.drawn.filter((e) => shown.has(e.from) && shown.has(e.to)), whole: model };
    kept.set(key, made);
  }
  return made;
}

/** The map as it opens: each essay's main claim and the claims directly under it. */
export const openingModel = (model: MapModel) => foldModel(model, shownFor(model, new Set(Object.values(model.roots))));
