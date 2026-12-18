// What the argument map draws, derived once from the graph: each claim with its essay, the
// comparisons it takes part in and the claims it works alongside; then the two trees laid out by
// the Library's layered engine and placed side by side, at the card width and band width that let
// the whole map fit the canvas at the largest scale.

import { edgeKey } from "../api";
import type { ClaimEdge, ClaimNode, Comparison, EditionId, Graph } from "../api";
import type { Corpus } from "../corpus";
import { layoutBounds, layoutTree } from "./engine/layout";
import { polygonPath, roundedPath, route, type Plan } from "./engine/router";
import { METRICS, type EngineEdge, type LinkKind, type Layout, type Rect } from "./engine/types";

export const EDITIONS: EditionId[] = ["amodei", "openai"];

export interface MapClaim extends ClaimNode {
  edition: EditionId;
  /** Comparisons whose sides share a sentence with this claim. */
  comparisons: string[];
  /** Claims joined to this one by `complements`, shown as a tag at the card's foot. */
  alongside: string[];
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
}

export { edgeKey };

export function buildModel(graph: Graph, corpus: Corpus): MapModel {
  const claims = new Map<string, MapClaim>();
  const byEdition: Record<EditionId, string[]> = { amodei: [], openai: [] };
  for (const [id, node] of Object.entries(graph.nodes)) {
    const edition = corpus.editionOf(node.sentence_ids[0]) ?? "amodei";
    claims.set(id, { id, ...node, edition, comparisons: [], alongside: [] });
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

/**
 * The engine's edges for one essay. "A supports B" draws B above A, so the engine's consumer
 * (`from`, above) is the claim the relation points at. A part of the essay joined to the rest
 * only by `complements` hangs, by a ghost edge that draws nothing, beside the claim it works
 * alongside (beside it, under that claim's own consumer; or under it), so it sits next to it
 * rather than floating free. The layout tries both and keeps the one that fits larger.
 */
export function engineEdges(model: MapModel, edition: EditionId, hang: "beside" | "under" = "beside"): EngineEdge[] {
  const ids = new Set(model.byEdition[edition]);
  const out: EngineEdge[] = model.drawn
    .filter((e) => ids.has(e.from))
    .map((e) => ({ key: edgeKey(e), from: e.to, to: e.from, kind: e.relation as LinkKind }));
  const root = model.roots[edition];
  const consumer = new Map<string, string>();
  for (const e of out) if (!consumer.has(e.to)) consumer.set(e.to, e.from);
  const reached = () => {
    const seen = new Set([root]);
    const stack = [root];
    while (stack.length) {
      const id = stack.pop()!;
      for (const e of out) if (e.from === id && !seen.has(e.to)) (seen.add(e.to), stack.push(e.to));
    }
    return seen;
  };
  for (let guard = 0; guard < ids.size; guard++) {
    const seen = reached();
    // The top of a part the root does not reach: a claim that bears on nothing.
    const top = model.byEdition[edition].find((id) => !seen.has(id) && !consumer.has(id));
    if (!top) break;
    const partner = model.claims.get(top)!.alongside.find((p) => seen.has(p));
    const above = partner ? (hang === "beside" ? (consumer.get(partner) ?? partner) : partner) : root;
    out.push({ key: `ghost:${above}>${top}`, from: above, to: top, kind: "supports", ghost: true });
    consumer.set(top, above);
  }
  return out;
}

export interface Wire {
  key: string;
  rel: LinkKind;
  /** The claims at the two ends, in the data's direction: `from` bears on `to`. */
  from: string;
  to: string;
  d: string;
}

export interface Head {
  key: string;
  /** Edge keys whose line ends in this arrowhead. */
  edges: string[];
  d: string;
}

export interface Tree {
  edition: EditionId;
  root: string;
  /** The tree's frame in world coordinates (cards and line columns). */
  frame: Rect;
  count: number;
}

export interface Scene {
  cardW: number;
  wrap: Record<EditionId, number>;
  boxes: Map<string, Rect>;
  wires: Wire[];
  heads: Head[];
  trees: Tree[];
  /** The space above each tree for its heading, and the gap between the trees. */
  headH: number;
  treeGap: number;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** The scale at which the scene fits the canvas it was chosen for. */
  fitK: number;
  /** The largest scale this drawing opens at, when it is not the whole map's. */
  cap?: number;
}

/** Use the overview's measured cards and router to show one connection.
 * Keep the direction of a link within an essay. Across essays, show Amodei first. */
export function focusPair(model: MapModel, pair: ClaimEdge, heights: Map<number, Map<string, number>>,
  canvas: { w: number; h: number }, unit: number): Scene {
  const cardW = Math.max(...heights.keys());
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
  return { cardW, wrap: { amodei: 0, openai: 0 }, boxes, wires: [], heads: [], trees: [],
    headH: 0, treeGap: 0, bounds: { x0: 0, y0: 0, x1: width, y1: stacked ? a + b + gap : h },
    fitK: stacked ? column : row };
}

/** One model for each graph, so the map and whatever prepares it ahead work on the same one. */
const models = new WeakMap<Graph, MapModel>();
export function modelFor(graph: Graph, corpus: Corpus): MapModel {
  let model = models.get(graph);
  if (!model) models.set(graph, (model = buildModel(graph, corpus)));
  return model;
}

// One tree laid out at one card width, hang and wrap. Choosing the map's drawing asks for a few
// hundred of these (about a second of work), all independent of the canvas. They can be worked out
// one at a time beforehand (`layoutJobs`); `chooseScene` then finds them here, uses them once and
// lets them go, so a later choice (a resized window) lays out afresh as it always did.
type Laid = ReturnType<typeof layoutTree>;
const laid = new WeakMap<MapModel, Map<string, Laid>>();
const heightsKey = (hs: Map<string, number>) => [...hs].map(([id, h]) => `${id}:${h}`).join();
const HANGS = ["beside", "under"] as const;
const WRAPS = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

function layAt(model: MapModel, edition: EditionId, hang: (typeof HANGS)[number], wrap: number, cardW: number, hs: Map<string, number>, key: string): Laid {
  const id = `${edition}|${hang}|${wrap}|${cardW}|${key}`;
  const kept = laid.get(model);
  const hit = kept?.get(id);
  if (hit) return hit;
  const size = (claim: string) => ({ w: cardW, h: hs.get(claim) ?? 60 });
  const made = layoutTree({ root: model.roots[edition], nodes: model.byEdition[edition], edges: engineEdges(model, edition, hang), size, metrics: { ...METRICS }, wrap: wrap || undefined });
  if (kept) kept.set(id, made);
  return made;
}

/**
 * Every layout `chooseScene` will ask for with these card heights, one per step: run a step at a
 * time while the browser is idle, before the map is opened, and the map then opens without the wait.
 */
export function* layoutJobs(model: MapModel, heights: Map<number, Map<string, number>>): Generator<void> {
  if (!laid.has(model)) laid.set(model, new Map());
  for (const [cardW, hs] of heights) {
    const key = heightsKey(hs);
    for (const edition of EDITIONS)
      for (const hang of HANGS)
        for (const wrap of WRAPS) {
          layAt(model, edition, hang, wrap, cardW, hs, key);
          yield;
        }
  }
}

interface Candidate {
  layout: Layout;
  plan: Plan;
  w: number;
  h: number;
  wrap: number;
}

/**
 * Lay out both trees for each card width and band width, and keep the combination whose whole
 * drawing fits the canvas at the largest scale. Among drawings within a few per cent of that
 * scale, and never below `readK` (the scale at which titles stay readable) when the best reaches
 * it, the one with the fewest rows and then the fewest crossings wins: a little smaller and much
 * calmer beats largest and tangled.
 */
export function chooseScene(
  model: MapModel,
  heights: Map<number, Map<string, number>>,
  canvas: { w: number; h: number },
  unit: number,
  readK = 0,
  cap = FIT_MAX,
): Scene {
  const headH = Math.round(2.3 * unit);
  const treeGap = Math.round(3 * unit);
  type Option = { fill: number; score: number; bands: number; cross: number; cardW: number; pick: Record<EditionId, Candidate>; k: number };
  const all: Option[] = [];
  for (const [cardW, hs] of heights) {
    const key = heightsKey(hs);
    const options = {} as Record<EditionId, Candidate[]>;
    for (const edition of EDITIONS) {
      const list: Candidate[] = [];
      const seen = new Set<string>();
      for (const hang of HANGS)
      for (const wrap of WRAPS) {
        const { layout, plan } = layAt(model, edition, hang, wrap, cardW, hs, key);
        const b = layoutBounds(layout);
        const sig = `${Math.round(b.x1 - b.x0)}x${Math.round(b.y1 - b.y0)}`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        list.push({ layout, plan, w: b.x1 - b.x0, h: b.y1 - b.y0, wrap });
      }
      options[edition] = list;
    }
    for (const a of options.amodei)
      for (const o of options.openai) {
        const W = a.w + treeGap + o.w;
        const H = headH + Math.max(a.h, o.h);
        const k = Math.min(canvas.w / W, canvas.h / H);
        const score = Math.min(k, cap);
        const bands = Math.max(a.layout.layers.length, o.layout.layers.length);
        all.push({ fill: Math.round((20 * W * H * score * score) / (canvas.w * canvas.h)), score, bands, cross: a.layout.crossings + o.layout.crossings, cardW, pick: { amodei: a, openai: o }, k });
      }
  }
  // Layouts made ahead are used once: the chosen one is routed below, and routing is not repeated on it.
  laid.delete(model);
  const top = Math.max(...all.map((x) => x.score));
  const floor = top >= readK ? Math.max(top * 0.92, readK) : top - 1e-3;
  // A card narrower than this on screen breaks its title into a column of one or two words: on a
  // wide canvas, a drawing whose cards keep a readable width wins over fewer rows.
  const roomy = (x: Option) => x.cardW * x.k >= 9.5 * unit;
  // With room to spare (a folded map), a drawing that opens at full size or larger on cards
  // of ten rem or more comes first: the one that covers most of the canvas (in twentieths), then
  // the fewest rows, then the widest card: a title on two lines reads better than the same title on four.
  const spare = top >= 1;
  const full = all.filter((x) => x.score >= 1);
  const broad = full.filter((x) => x.cardW >= 10 * unit);
  const best = (spare ? (broad.length ? broad : full) : all.filter((x) => x.score >= floor))
    .sort((x, y) => Number(roomy(y)) - Number(roomy(x)) || (spare ? y.fill - x.fill || x.bands - y.bands || y.cardW - x.cardW : 0) || x.bands - y.bands || x.cross - y.cross || y.score - x.score)[0];
  const pick = best.pick;
  const boxes = new Map<string, Rect>();
  const wires: Wire[] = [];
  const heads: Head[] = [];
  const trees: Tree[] = [];
  let x = 0;
  const H = Math.max(pick.amodei.h, pick.openai.h);
  for (const edition of EDITIONS) {
    const c = pick[edition];
    const b = layoutBounds(c.layout);
    // Each tree is centred in its own column; the shorter one hangs from the same top line.
    const dx = x - b.x0;
    const dy = headH - b.y0;
    const local = new Map<string, Rect>();
    for (const [id, r] of c.layout.boxes) {
      const moved = { x: r.x + dx, y: r.y + dy, w: r.w, h: r.h };
      local.set(id, moved);
      boxes.set(id, moved);
    }
    const routed = route(c.plan, { boxes: local, dummyX: (key) => c.layout.dummies.get(key)!.x + dx });
    const r = c.plan.metrics.radius;
    for (const pe of c.plan.edges.values()) {
      const re = routed.edges.get(pe.key);
      if (!re) continue;
      const [to, from] = [pe.from, pe.to];
      wires.push({ key: pe.key, rel: pe.kind, from, to, d: roundedPath(re.points, r) });
      if (!pe.bus && pe.arrow) {
        const head = routed.heads.get(pe.key);
        if (head) heads.push({ key: `head:${pe.key}`, edges: [pe.key], d: polygonPath(head) });
      }
    }
    for (const bus of c.plan.buses.values()) {
      const rb = routed.buses.get(bus.parent);
      if (rb) heads.push({ key: `bus:${bus.parent}`, edges: bus.edges, d: polygonPath(rb.head) });
    }
    trees.push({ edition, root: model.roots[edition], frame: { x, y: headH, w: c.w, h: H }, count: model.byEdition[edition].length });
    x += c.w + treeGap;
  }
  const W = x - treeGap;
  return {
    cardW: best.cardW,
    wrap: { amodei: pick.amodei.wrap, openai: pick.openai.wrap },
    boxes,
    wires,
    heads,
    trees,
    headH,
    treeGap,
    bounds: { x0: 0, y0: 0, x1: W, y1: headH + H },
    fitK: best.k,
    cap,
  };
}

/** The largest scale a fitted map opens at: past this a map with room to spare stays near reading size. */
export const FIT_MAX = 1.35;
/** A folded map has few cards: on a large monitor it may open larger, so the canvas is not left empty. */
export const FOLD_MAX = 1.8;

// ---- Folding ---------------------------------------------------------------------------------
// The map opens on each essay's main claim and the claims directly under it. A claim's card
// unfolds the claims under it; the drawing is laid out again for the claims on show, so what is
// shown always fits the canvas at a readable size.

interface Under {
  /** Claim → the claims directly under it, as the layout hangs them. */
  kids: Map<string, string[]>;
  /** Claim → the claim it hangs from first. */
  above: Map<string, string>;
  /** Claim → how many claims are under it at any depth. */
  total: Map<string, number>;
}

const unders = new WeakMap<MapModel, Under>();
export function underOf(model: MapModel): Under {
  let u = unders.get(model);
  if (u) return u;
  const kids = new Map<string, string[]>();
  const above = new Map<string, string>();
  for (const edition of EDITIONS)
    for (const e of engineEdges(model, edition)) {
      const row = kids.get(e.from) ?? [];
      if (!row.includes(e.to)) row.push(e.to);
      kids.set(e.from, row);
      if (!above.has(e.to)) above.set(e.to, e.from);
    }
  const total = new Map<string, number>();
  for (const id of kids.keys()) total.set(id, below(kids, id).size);
  unders.set(model, (u = { kids, above, total }));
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
  const roots = new Set(Object.values(model.roots));
  const out: string[] = [];
  for (let at = above.get(id), guard = 0; at && guard < model.claims.size; at = above.get(at), guard++) {
    out.unshift(at);
    if (roots.has(at)) break;
  }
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

/** The same map with only these claims to lay out. One object for each set, so its layouts are kept. */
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
    made = { ...model, byEdition, drawn: model.drawn.filter((e) => shown.has(e.from) && shown.has(e.to)) };
    kept.set(key, made);
  }
  return made;
}

/** The map as it opens: each essay's main claim and the claims directly under it. */
export const openingModel = (model: MapModel) => foldModel(model, shownFor(model, new Set(Object.values(model.roots))));
