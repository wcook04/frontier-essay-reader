// The reasoning map's layout: the two arguments facing each other.
//
// Each essay is a tree set as an outline. Its conclusion stands on top, a rule under the conclusion
// turns down into one line, and every claim under it branches off that line in groups headed by how
// they bear on it. Amodei's essay reads from the left edge and OpenAI's from the right, and where a
// claim of one essay is compared with a claim of the other at the same level, the two stand level.
// A claim's folded claims are short lines beside its title, one for each claim, in outline order.
//
// Opening a claim keeps every claim's side, order and column. The claims above it stay where they
// were and the ones below step down. When the height runs out, the claims not in hand close up:
// first to single quiet lines, then, the farthest first, to short lines of their own.
//
// Everything here is arithmetic on text widths, so a layout can be tested without a browser.

import type { ClaimEdge, EditionId, Relation } from "../api";
import { MAP_COMPARE, RELATION } from "../words";
import { APART, KINDS, UP, edgeKey, kindOf, treesOf, underOf, type MapModel } from "./model";

/** The width of a line of text, in pixels. */
export type Wide = (text: string, px: number, weight: number, serif?: boolean) => number;

/** The words for each kind of link: this site's own, or those of a file the reader opened. */
export interface Terms {
  heading(rel: string): string;
  /** How a claim bears on another, as its own end of the link says it. */
  phrase(rel: string, out: boolean): string;
  /** A link that reads the same from both ends. */
  plain(rel: string): boolean;
  /** The words over a claim for the link it hangs by, where the heading of its group does not say everything. */
  tree?(edge: ClaimEdge): string;
  /** Over the links of a claim to others elsewhere in its tree. */
  also: string;
}
export const TERMS: Terms = {
  heading: (rel) => RELATION[kindOf(rel) as Relation][rel.endsWith(UP) ? "above" : "below"],
  phrase: (rel, out) => RELATION[rel as Relation][out ? "outgoing" : "incoming"],
  plain: (rel) => rel === "complements",
  also: MAP_COMPARE.alsoLinked,
};

/** One link of the claim or the comparison in hand. */
export interface FacingLink {
  key: string;
  edge: ClaimEdge;
  /** The claim in hand at one end and the claim at the other. */
  hub: string;
  other: string;
  /** Along the outline's own line, to a claim elsewhere in the same essay, or to the other essay. */
  kind: "tree" | "own" | "across";
  /** For a link along the outline: the lower claim, which hangs from the other. */
  low?: string;
  text: string;
  /** The way the link runs, seen from the claim in hand. None for claims that go with each other. */
  way: "out" | "in" | null;
  basis?: "stated" | "reconstructed";
}

export interface Hand {
  selected: string | null;
  /** The pairs of an open comparison. */
  pairs: readonly ClaimEdge[];
  /** Every claim on show. */
  all: boolean;
  /** One link of the selected claim, by its key: the two claims it joins are lit and the line between them, and nothing else. */
  link?: string;
}

export interface Room {
  /** The canvas as it is now. */
  w: number;
  h: number;
  /** The canvas with no panel open, and its width beside the panel: the type is one size for both. */
  full: { w: number; h: number };
  narrow: number;
  /** The smallest type allowed, in pixels. */
  floor: number;
  /** One essay at a time, on a phone. */
  solo: EditionId | null;
  /** The height kept free under the outlines while nothing is open, for the entries at the foot. */
  foot?: number;
  /** The words over each tree. None where the page has already said whose map it is. */
  names?: Record<EditionId, string>;
}

type Mode = "full" | "quiet" | "mark";

export interface TitleBox {
  id: string;
  edition: EditionId;
  main: boolean;
  mode: "full" | "quiet";
  depth: number;
  lines: string[];
  px: number;
  weight: number;
  /** The text's own box. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The whole row, with the short lines beside the title: what a press answers to. */
  row: { x: number; y: number; w: number; h: number };
  /** How many claims are folded away under it. */
  folded: number;
}
export interface MarkBox {
  id: string;
  /** The title it stands beside, or none for a claim closed up to its own line. */
  under: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
}
/** A branch: down the parent's line from `y0` to `y1`, then across to `to`. */
export interface BranchLine {
  id: string;
  parent: string;
  x: number;
  y0: number;
  y1: number;
  to: number;
  /** A mark across the end: a caveat on the claim above, or an attack on it. */
  against: boolean;
  /** The author does not state the link: the turn is dashed. */
  ours: boolean;
}
/** A short line with an arrowhead drawn apart from it, so a dashed line keeps a whole arrowhead. */
export interface Arrow { line: string; head: string }
export interface WordBox {
  link: FacingLink;
  x: number;
  y: number;
  w: number;
  h: number;
  px: number;
  /** The height of one line. */
  line: number;
  lines: string[];
  right: boolean;
  /** For a link with no line of its own: the short line before its words, and the other claim's name under them. */
  stub?: { x0: number; x1: number; y: number; name: string[]; nameY: number };
}
export interface Facing {
  u: number;
  w: number;
  h: number;
  titles: TitleBox[];
  marks: MarkBox[];
  branches: BranchLine[];
  /** The rule under each conclusion, ending where the conclusion's words end. */
  rules: { root: string; x: number; x1: number; y: number; r: number; down: boolean }[];
  groups: { key: string; text: string; x: number; y: number; h: number; right: boolean }[];
  heads: { edition: EditionId; x: number; y: number; w: number; h: number; right: boolean }[];
  words: WordBox[];
  /** The blue lines, and at rest the words in the middle of each. */
  across: { key: string; keys: string[]; d: string }[];
  meets: { edge: ClaimEdge; stance: string; label: string; x: number; y: number; w: number; level: number }[];
  /** Runs of claims closed up to short lines. */
  runs: { edition: EditionId; ids: string[]; x: number; y: number; w: number; h: number }[];
  /** The short amber line after a title at the far end of a link inside the essay. */
  ends: ({ id: string; key: string } & Arrow)[];
  /** The line between the two claims of a link in hand that is not one of the outline's own lines. */
  bridge: ({ key: string } & Arrow) | null;
  /** In the middle, under a meeting with room below it: where the way to every point stands. */
  foot: { x: number; y: number } | null;
  /** One tree with nothing open: the column beside its titles where each claim's own sentence stands. */
  gloss: { x: number; w: number } | null;
  /** How far down each essay's outline reaches. */
  bottoms: Partial<Record<EditionId, number>>;
}

const orders = new WeakMap<object, Map<string, string[]>>();
/**
 * The claims under a claim, group by group, and in a group as the essay reads. The groups of the
 * second essay, and the claims in each, stand in the order in which they meet the first essay's
 * reasons, so the lines between the two never cross.
 */
export function kidsOf(model: MapModel, id: string): string[] {
  const under = underOf(model);
  let made = orders.get(under);
  if (!made) orders.set(under, (made = new Map()));
  let row = made.get(id);
  if (!row) {
    const kinds = model.file?.kinds ?? KINDS;
    const rank = (kid: string) => (kinds as readonly string[]).indexOf(under.by.get(kid)!.rel);
    const kin = under.kids.get(id) ?? [];
    const meets = id === model.roots.openai ? meetsOf(model) : [];
    const facing = model.roots.amodei && meets.length ? kidsOf(model, model.roots.amodei) : [];
    const met = new Map<number, number>();
    const own = new Map<string, number>();
    for (const e of meets) {
      const [here, there] = kin.includes(e.from) ? [e.from, e.to] : [e.to, e.from];
      if (!kin.includes(here) || !facing.includes(there)) continue;
      own.set(here, facing.indexOf(there));
      met.set(rank(here), Math.min(met.get(rank(here)) ?? 99, facing.indexOf(there)));
    }
    // A claim that meets none stays after the one it follows in the essay.
    let last = { rank: -1, at: -1 };
    for (const kid of kin) {
      if (last.rank !== rank(kid)) last = { rank: rank(kid), at: -1 };
      own.set(kid, (last.at = own.get(kid) ?? last.at));
    }
    row = kin.map((kid, i) => ({ kid, i }))
      .sort((a, b) => (met.get(rank(a.kid)) ?? 99) - (met.get(rank(b.kid)) ?? 99) || rank(a.kid) - rank(b.kid) || own.get(a.kid)! - own.get(b.kid)! || a.i - b.i).map((e) => e.kid);
    made.set(id, row);
  }
  return row;
}

/**
 * Links between the essays from conclusion to conclusion and from reason to reason, where the essays
 * agree or differ. A claim has one such line at most: with several to choose from, the one on which
 * the essays agree. The others show when the claim is selected.
 */
export function meetsOf(model: MapModel): ClaimEdge[] {
  const { above } = underOf(model);
  const roots = new Set(Object.values(model.roots));
  const level = (id: string) => (roots.has(id) ? 0 : roots.has(above.get(id) ?? "") ? 1 : 9);
  const stance = (e: ClaimEdge) => model.comparisons.find((c) => c.id === e.comparison_id)?.stance;
  const taken = new Set<string>();
  return model.edges.filter((e) => e.comparison_id && level(e.from) === level(e.to) && level(e.from) < 2 && stance(e) && !stance(e)!.endsWith("_only"))
    .sort((a, b) => Number(stance(b) === "agree") - Number(stance(a) === "agree"))
    .filter((e) => !taken.has(e.from) && !taken.has(e.to) && taken.add(e.from).add(e.to));
}

/** Every link of the claim or the comparison in hand, each once. */
export function linksOf(model: MapModel, hand: Hand, terms: Terms = TERMS): FacingLink[] {
  const { by } = underOf(model);
  const { selected } = hand;
  const edges = selected ? model.edges.filter((e) => (e.from === selected || e.to === selected) && (!hand.link || edgeKey(e) === hand.link)) : hand.pairs;
  return edges.map((edge) => {
    const hub = selected ?? (model.claims.get(edge.from)!.edition === "amodei" ? edge.from : edge.to);
    const other = edge.from === hub ? edge.to : edge.from;
    const point = edge.comparison_id ? model.comparisons.find((c) => c.id === edge.comparison_id) : undefined;
    const low = by.get(edge.from)?.edge === edge ? edge.from : by.get(edge.to)?.edge === edge ? edge.to : undefined;
    return {
      key: edgeKey(edge), edge, hub, other,
      kind: edge.comparison_id ? "across" : low ? "tree" : "own", low,
      text: point ? MAP_COMPARE.lineWords(point.stance, edge.label ?? "")
        : low ? terms.tree?.(edge) ?? ""
        : [terms.phrase(edge.relation, edge.from === hub), edge.label].filter(Boolean).join(" · "),
      way: edge.comparison_id || terms.plain(edge.relation) ? null : edge.from === hub ? "out" : "in",
      basis: edge.comparison_id ? undefined : edge.basis,
    };
  });
}

/** Break a title into as few lines as fit, then even the lines out. */
export function wrap(wide: (text: string) => number, text: string, max: number): string[] {
  const set = (limit: number) => {
    const out: string[] = [];
    for (const word of text.split(" ")) {
      const last = out[out.length - 1];
      if (last !== undefined && wide(`${last} ${word}`) <= limit) out[out.length - 1] = `${last} ${word}`;
      else out.push(word);
    }
    return out;
  };
  const best = set(max);
  if (best.length < 2) return best;
  let lo = max * 0.4;
  let hi = max;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    if (set(mid).length <= best.length && set(mid).every((line) => wide(line) <= mid)) hi = mid;
    else lo = mid;
  }
  return set(hi);
}

const TITLE_LINE = 1.24, SMALL_LINE = 1.2, HEADLINE_LINE = 1.1;
const SMALL = 16, LEAF = 17, HEADLINE = 35;

/** The outline's distances in units of the type's scale; `s` runs from 0, tight, to 1, at ease. */
const between = (a: number, b: number, s: number) => a + (b - a) * s;
const sizes = (u: number, s: number) => ({
  gap: between(0.5, 8, s) * u,
  groupGap: between(2.5, 13, s) * u,
  labelH: between(19, 25, Math.min(1, s)) * u,
  line: between(1.12, SMALL_LINE, Math.min(1, 4 * s)) * SMALL * u,
  pitch: between(2.6, 4.75, Math.min(1, s)) * u,
  thick: between(1.4, 2.25, Math.min(1, s)) * u,
  held: between(4.5, 6, Math.min(1, 4 * s)) * u,
  pad: between(0.5, 3, Math.min(1, s)) * u,
});
/** From a claim's line to its short lines, the room the short lines take, and from there to its title. */
const HEAD = 22, SHELF = 15;
const LEAD = 24, MARKS = 46, ZONE = 58, STEM = 9, STEP = 5;
/** Links that count against the claim they reach. */
const AGAINST = new Set(["qualifies", "attacks", "undercuts", "contrary", "contradicts"]);

/** A claim's title grows with the number of claims under it. */
export const titleSize = (u: number, under: number) => LEAF * u * (1 + 0.058 * Math.log2(1 + under));

/** A conclusion on two lines of much the same length. */
function headline(serif: (text: string) => number, title: string, max: number): string[] {
  let lines: string[] = [];
  for (const part of [0.56, 0.62, 0.7, 0.8]) if ((lines = wrap(serif, title, Math.min(max, serif(title) * part))).length < 3) break;
  return lines;
}

interface Setting {
  model: MapModel;
  wide: Wide;
  u: number;
  sideW: number;
  hand: Hand;
  links: FacingLink[];
  terms: Terms;
  solo: boolean;
  names?: Room["names"];
  /** Every claim beside the ones in hand keeps its title. */
  whole?: boolean;
  /** The rows may stand as close as they go. */
  dense?: boolean;
}

interface Params {
  s: number;
  /** Claims not in hand, above and below, closed up to single quiet lines. */
  quietAbove: boolean;
  quietBelow: boolean;
  /** Claims closed up to a short line. */
  marks: ReadonlySet<string>;
  /** Rows keep the height they stand at when nothing is open, where they can. */
  rest?: ReadonlyMap<string, number>;
  /** This claim's middle comes down to this height. */
  level?: ReadonlyMap<string, number>;
  /** How far the rows down to the claim in hand keep the height they stood at: 1 stays, 0 closes up to the conclusion. */
  hold?: number;
  /** This claim stands so much lower than it could, to stay close to the one under it that comes level. */
  drop?: { id: string; by: number };
}

interface Side {
  edition: EditionId;
  titles: TitleBox[];
  marks: MarkBox[];
  branches: BranchLine[];
  rules: Facing["rules"];
  groups: Facing["groups"];
  words: WordBox[];
  runs: Facing["runs"];
  tops: Map<string, number>;
  mids: Map<string, number>;
  /** How far the claim that comes level was brought down. */
  slack: number;
  bottom: number;
}

/** The claims an essay has on show, and which of them are in hand. */
function onShow(set: Setting, edition: EditionId) {
  const { model, hand, links } = set;
  const { above } = underOf(model);
  const root = model.roots[edition];
  const here = (id: string) => model.claims.get(id)!.edition === edition;
  const lit = new Set<string>();
  if (hand.selected && here(hand.selected)) lit.add(hand.selected);
  for (const link of links) for (const id of [link.hub, link.other]) if (here(id) && (link.kind !== "own" || hand.link)) lit.add(id);
  const need = new Set<string>();
  for (const id of lit) for (let at: string | undefined = id; at; at = above.get(at)) need.add(at);
  const whole = (id: string) => hand.all || id === root || id === hand.selected || (!!hand.selected && id === above.get(hand.selected));
  const kids = (id: string) => kidsOf(model, id).filter((kid) => whole(id) || need.has(kid));
  return { root, need, kids, lit };
}

/** Set one essay's outline. `x` runs inwards from the essay's outer edge; the caller turns it round for the right-hand essay. */
function setSide(set: Setting, edition: EditionId, params: Params): Side {
  const side = setOnce(set, edition, params);
  const [id] = params.level?.keys() ?? [];
  if (!id || params.level!.size > 1 || side.slack < 8) return side;
  // The claims it hangs from come down with it, so its branch stays short.
  const { above } = underOf(set.model);
  let top = id;
  for (let at = above.get(id); at && above.has(at); at = above.get(at)) top = at;
  // Claims closed up to short lines above it stay with it.
  const row = onShow(set, edition).kids(above.get(top)!);
  while (params.marks.has(row[row.indexOf(top) - 1])) top = row[row.indexOf(top) - 1];
  return top === id ? side : setOnce(set, edition, { ...params, drop: { id: top, by: side.slack } });
}

function setOnce(set: Setting, edition: EditionId, params: Params): Side {
  const { model, wide, u, sideW, hand, links, terms, solo } = set;
  const { by, total } = underOf(model);
  const z = sizes(u, params.s);
  const { root, need, kids } = onShow(set, edition);
  const out: Side = { edition, titles: [], marks: [], branches: [], rules: [], groups: [], words: [], runs: [], tops: new Map(), mids: new Map(), slack: 0, bottom: 0 };
  const small = SMALL * u;
  const lineH = z.line;

  /** The words that stand over a claim: how it bears on the claim above it, or how it compares with the claim in hand. */
  const over = (id: string): FacingLink[] => links.filter((link) =>
    link.kind === "tree" ? link.low === id && !!link.text : link.kind === "across" && !solo && link.other === id);
  /** The links of a claim that get no line across the page. */
  const stubs = (id: string): FacingLink[] => {
    if (id === hand.selected) return links.filter((link) => (link.kind === "own" && (solo || !hand.link)) || (solo && link.kind === "across"));
    if (solo && hand.pairs.length) return links.filter((link) => link.hub === id || link.other === id).map((link) => (link.hub === id ? link : { ...link, hub: id, other: link.hub }));
    return [];
  };
  const word = (link: FacingLink, x: number, y: number, max: number): WordBox => {
    const lines = wrap((t) => wide(t, small, 500), link.text, max);
    const w = Math.ceil(Math.max(...lines.map((t) => wide(t, small, 500)))) + 2;
    return { link, x, y, w, h: lines.length * lineH, px: small, line: lineH, lines, right: false };
  };

  // How far each claim is from the claim in hand, down the outline: the farthest close up first.
  const order: string[] = [];
  const walk = (id: string) => kids(id).forEach((kid) => (order.push(kid), walk(kid)));
  walk(root);
  const place = new Map(order.map((id, i) => [id, i]));
  const own = new Set(links.flatMap((link) => (link.kind === "own" ? [link.other] : [])));
  const middle = order.indexOf(hand.selected && need.has(hand.selected) ? hand.selected : order.find((id) => params.level?.has(id)) ?? order.find((id) => need.has(id)) ?? "");
  const core = (id: string) => hand.all || need.has(id) || (!!hand.selected && underOf(model).above.get(id) === hand.selected);
  const mode = (id: string): Mode => {
    if (core(id) || middle < 0) return "full";
    if (params.marks.has(id)) return "mark";
    return (place.get(id)! < middle ? params.quietAbove : params.quietBelow) ? "quiet" : "full";
  };

  // ---- The conclusion and its rule
  const headPx = HEADLINE * u * (solo ? 0.84 : 1);
  const serif = (t: string) => wide(t, headPx, 500, true);
  const rootTitle = model.claims.get(root)!.title;
  const rootLines = headline(serif, rootTitle, sideW);
  const rootW = Math.ceil(Math.max(...rootLines.map(serif))) + 1;
  let y = (set.names ? HEAD : 2) * u;
  over(root).forEach((link, i) => {
    // The first stands in the row of the essay's name, so the two conclusions stay level.
    const name = set.names && !i ? wide(set.names[edition], small, 600) + 16 * u : 0;
    const beside = word(link, name, 1 * u, Infinity);
    if (name && name + beside.w <= sideW) return void out.words.push(beside);
    const w = word(link, 0, y, sideW);
    out.words.push(w);
    y += w.h + 1 * u;
  });
  const rootH = rootLines.length * headPx * HEADLINE_LINE;
  if (params.level?.has(root)) y = Math.max(y, params.level.get(root)! - rootH / 2);
  const hiddenUnder = (id: string): { id: string; depth: number }[] => {
    const rows: { id: string; depth: number }[] = [];
    const seen = new Set(kids(id));
    const go = (at: string, depth: number) => {
      for (const kid of kidsOf(model, at)) if (depth > 0 || !seen.has(kid)) (rows.push({ id: kid, depth }), go(kid, depth + 1));
    };
    go(id, 0);
    return rows;
  };
  out.titles.push({ id: root, edition, main: true, mode: "full", depth: 0, lines: rootLines, px: headPx, weight: 500, x: 0, y, w: rootW, h: rootH, row: { x: 0, y, w: rootW, h: rootH }, folded: 0 });
  out.tops.set(root, y);
  out.mids.set(root, y + rootH / 2);
  y += rootH + SHELF * 0.6 * u;
  const shelf = y;
  const r = 7 * u;
  out.rules.push({ root, x: 0, x1: rootW, y: shelf, r, down: kids(root).length > 0 });
  y += SHELF * 0.4 * u;

  /** The links of the claim in hand to claims elsewhere: a short line, the link's words and the other claim's name. */
  const setStubs = (id: string, x: number, from: number): number => {
    let at = from;
    let last = "";
    for (const link of stubs(id)) {
      const kind = link.kind === "across" ? "across" : "own";
      if (kind !== last && id === hand.selected) {
        out.groups.push({ key: `${id}:${kind}`, text: kind === "own" ? terms.also : MAP_COMPARE.across, x: x + LEAD * u, y: at + z.groupGap, h: z.labelH, right: false });
        at += z.groupGap + z.labelH;
      } else at += z.gap + 2 * u;
      last = kind;
      const tx = x + LEAD * u + ZONE * u;
      const max = sideW - tx;
      const box = word(link, tx, at, max);
      const name = wrap((t) => wide(t, small, 500), model.claims.get(link.other)!.title, max);
      const nameH = name.length * lineH;
      box.stub = { x0: tx - 40 * u, x1: tx - 9 * u, y: at + lineH / 2, name, nameY: at + box.h };
      box.w = Math.max(box.w, Math.ceil(Math.max(...name.map((t) => wide(t, small, 500)))) + 2);
      box.h += nameH;
      out.words.push(box);
      at += box.h;
    }
    return at;
  };

  let floor = 0;
  /** Set these claims down a line at `trunk`, from `from`. Returns where the next may start. */
  const stack = (parent: string, row: string[], depth: number, trunk: number, start: number, from: number): number => {
    let y = from;
    let last: string | null = null;
    let run: Facing["runs"][number] | null = null;
    let quietBefore = false;
    row.forEach((id, i) => {
      const { rel } = by.get(id)!;
      const how = mode(id);
      const x = trunk + LEAD * u;
      if (how === "mark") {
        if (params.drop?.id === id) y += params.drop.by;
        if (rel !== last) {
          // The short lines of one group stand under its heading and never run on into the next.
          y += run ? 3 * u : 0;
          run = null;
          out.groups.push({ key: `${parent}:${rel}`, text: terms.heading(rel), x, y: y + (i ? z.groupGap : 0), h: z.labelH, right: false });
          y += (i ? z.groupGap : 0) + z.labelH - 1 * u;
          last = rel;
        }
        if (!run) {
          run = { edition, ids: [], x, y: y + (i ? 4 * u : 3 * u), w: MARKS * u, h: 0 };
          out.runs.push(run);
          y = run.y;
        }
        const w = Math.round((MARKS - 3 * STEP) * u * Math.min(1, model.claims.get(id)!.title.length / 46));
        out.marks.push({ id, under: null, x: x + 3 * u, y: y, w, h: z.thick });
        run.ids.push(id);
        run.h = y + z.thick - run.y;
        y += z.pitch;
        out.mids.set(id, y - z.pitch + z.thick / 2);
        out.tops.set(id, y - z.pitch);
        quietBefore = true;
        return;
      }
      if (run) {
        y += 3 * u;
        run = null;
      }
      const full = how === "full";
      // Every group has its heading, closed up or not, so no claim ever stands under the words of another group.
      const head = rel !== last;
      let at = y + (head ? (i ? z.groupGap : 0) + z.labelH : full ? (quietBefore ? 5 * u : z.gap) : i ? (quietBefore ? 0 : 3 * u) : 2 * u);
      const over_ = full ? over(id) : [];
      const tx = x + ZONE * u;
      const max = Math.max(110 * u, sideW - tx - 4 * u);
      const above = over_.map((link) => word(link, tx, 0, max));
      const held = id === hand.selected ? z.held : 0;
      const keep = above.reduce((h, w) => h + w.h, 0) + held;
      const px = full ? titleSize(u, total.get(id) ?? 0) : small;
      const weight = full && (total.get(id) ?? 0) > 0 ? 600 : 400;
      const lines = wrap((t) => wide(t, px, weight), model.claims.get(id)!.title, max);
      const h = lines.length * px * TITLE_LINE;
      const folded = kids(id).length ? [] : hiddenUnder(id);
      const drawn = full ? folded : folded.filter((f) => own.has(f.id));
      const stackH = drawn.length ? drawn.length * z.pitch - (z.pitch - z.thick) + 5 * u : 0;
      const rowH = Math.max(h + 2 * (full ? z.pad : 0), stackH);
      const rest = params.rest?.get(id);
      if (rest !== undefined && place.get(id)! <= middle) at = Math.max(at, floor + (rest - floor) * (params.hold ?? 1) - keep);
      else if (rest !== undefined && full && params.hold === undefined) at = Math.max(at, rest - keep);
      const level = params.level?.get(id);
      if (params.drop?.id === id) at += params.drop.by;
      if (level !== undefined) {
        out.slack = Math.max(0, level - rowH / 2 - keep - at);
        at += out.slack;
      }
      if (head) out.groups.push({ key: `${parent}:${rel}`, text: terms.heading(rel), x, y: at - z.labelH, h: z.labelH, right: false });
      last = rel;
      quietBefore = !full;
      let wy = at;
      for (const w of above) {
        out.words.push({ ...w, y: wy });
        wy += w.h;
      }
      at += keep;
      const mid = at + rowH / 2;
      const w = Math.ceil(Math.max(...lines.map((t) => wide(t, px, weight)))) + 1;
      out.titles.push({ id, edition, main: false, mode: full ? "full" : "quiet", depth, lines, px, weight, x: tx, y: mid - h / 2, w, h,
        row: { x, y: at, w: ZONE * u + w, h: rowH }, folded: folded.length });
      out.tops.set(id, at);
      out.mids.set(id, mid);
      drawn.forEach((f, n) => out.marks.push({ id: f.id, under: id, x: x + (3 + f.depth * STEP) * u, y: mid - (stackH - 5 * u) / 2 + n * z.pitch,
        w: Math.round((MARKS - 3 * STEP) * u * Math.min(1, model.claims.get(f.id)!.title.length / 46)), h: z.thick }));
      const open = kids(id);
      if (rel !== APART) out.branches.push({ id, parent, x: trunk, y0: start, y1: mid, to: drawn.length ? x - 2 * u : tx - 8 * u, against: AGAINST.has(kindOf(rel)), ours: by.get(id)!.edge?.basis === "reconstructed" });
      y = at + rowH + held;
      if (open.length) y = stack(id, open, depth + 1, x + STEM * u, mid, y + 1 * u);
      const under = setStubs(id, x + STEM * u, y);
      y = under > y ? under + 7 * u : y;
    });
    return run ? y + 2 * u : y;
  };
  const after = setStubs(root, 0, y);
  y = after > y ? after + 6 * u : y;
  floor = y;
  out.bottom = stack(root, kids(root), 1, 0, shelf + r, y);
  return out;
}

/** Every claim that may close up, in the order they do: the farthest from the claim in hand first. */
function closable(set: Setting, edition: EditionId, about: string | null) {
  const { model, hand } = set;
  const { above } = underOf(model);
  const { root, need, kids } = onShow(set, edition);
  const order: string[] = [];
  const walk = (id: string) => kids(id).forEach((kid) => (order.push(kid), walk(kid)));
  walk(root);
  const at = about ? order.indexOf(about) : -1;
  const rows = hand.all || at < 0 ? [] : order.filter((id) => !need.has(id) && above.get(id) !== hand.selected);
  const place = new Map(order.map((id, i) => [id, i]));
  return { above: rows.filter((id) => place.get(id)! < at), below: rows.filter((id) => place.get(id)! > at).reverse() };
}

/** The outline of one essay with something in hand, closed up no more than its height needs. */
function fitSide(set: Setting, edition: EditionId, h: number, s: number, rest: ReadonlyMap<string, number>, about: string | null, level?: { id: string; y: number }): Side {
  const at = level && new Map([[level.id, level.y]]);
  const none: ReadonlySet<string> = new Set();
  const high = (side: Side) => !level || side.mids.get(level.id)! <= level.y + 1;
  const fits = (side: Side) => side.bottom <= h && high(side);
  // A claim far down its essay may not reach the height of the one it faces, however much closes up
  // above it. It then keeps its own place, and the line between the two turns.
  const reach = level && setSide(set, edition, { s: s * 0.5, rest, hold: 0, quietAbove: true, quietBelow: true, marks: new Set(closable(set, edition, about).above) });
  if (level && reach!.mids.get(level.id)! > level.y + 1) return fitSide(set, edition, h, s, rest, about);
  const base = { rest, level: at, marks: none };
  const tight = { ...base, s: s * 0.5, quietAbove: true, quietBelow: true };
  const tries: Params[] = [
    { ...base, s, quietAbove: false, quietBelow: false },
    { ...base, s, quietAbove: false, quietBelow: true },
    { ...base, s: s * 0.5, quietAbove: false, quietBelow: true },
    { ...base, s, quietAbove: true, quietBelow: true },
    tight,
  ];
  let side!: Side;
  if (set.hand.all) return setSide(set, edition, tries[0]);
  for (const params of tries) if (fits((side = setSide(set, edition, params)))) return side;

  /** The claim in hand rises no further than it has to. */
  const settle = (params: Params): Side => {
    let lo = 0;
    for (let hi = 1, i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2;
      if (fits(setSide(set, edition, { ...params, hold: mid }))) lo = mid;
      else hi = mid;
    }
    return setSide(set, edition, { ...params, hold: lo });
  };
  for (const params of [tries[3], tight]) if (fits(setSide(set, edition, { ...params, hold: 0 }))) return settle(params);
  /** The widest spacing these rows allow, then the claim in hand as near its place as it can be. */
  const loosen = (params: Params): Side => {
    let lo = 0;
    for (let hi = tight.s, i = 0; i < 6; i++) {
      const mid = (lo + hi) / 2;
      if (fits(setSide(set, edition, { ...params, s: mid, hold: 0 }))) lo = mid;
      else hi = mid;
    }
    return settle({ ...params, s: lo });
  };
  const close = { ...tight, s: 0 };
  if (set.dense && fits(setSide(set, edition, { ...close, hold: 0 }))) return loosen(close);
  // Every reason keeps its title while the type still has room to come down.
  if (set.whole) {
    side = setSide(set, edition, { ...tight, hold: 0 });
    return { ...side, bottom: Math.max(side.bottom, h + 1) };
  }
  const rows = closable(set, edition, about);
  const marks = new Set<string>();
  const up = [...rows.above], down = [...rows.below];
  while (up.length || down.length) {
    // Too low for the claim it faces: the ones above close up. Too long: the farthest, above or below.
    const lift = !high(side) && up.length > 0;
    marks.add((lift || !down.length || up.length > down.length ? up : down).shift()!);
    const params = { ...close, marks: new Set(marks) };
    side = setSide(set, edition, { ...params, hold: 0 });
    if (fits(side)) return loosen(params);
  }
  return setSide(set, edition, { ...tight, s: 0, marks, hold: 0 });
}

const EASE = { selected: null, pairs: [], all: false } as Hand;
const INSET = 14, FOOT = 7;
const MIDDLE = { min: 190, max: 300, open: 60 };
/** The narrowest middle that has room for words. */
const WORDS = 150;

/** The type's scale, the width of an essay's side and the spacing for a window: one choice, whatever is open in it. */
function scaleFor(model: MapModel, wide: Wide, room: Room, terms: Terms) {
  const editions = treesOf(model);
  const two = editions.length > 1;
  const w = room.full.w - 2 * INSET, h = room.full.h - 2 * INSET - (room.foot ?? 0);
  const narrow = room.narrow - 2 * INSET;
  const low = room.floor / SMALL;
  const natural = (u: number) => Math.max(...editions.map((edition) => {
    const { total } = underOf(model);
    const root = model.claims.get(model.roots[edition])!.title;
    const serif = (t: string) => wide(t, HEADLINE * u, 500, true);
    return Math.max(Math.max(...headline(serif, root, Infinity).map(serif)),
      ...kidsOf(model, model.roots[edition]).map((id) => (LEAD + ZONE + 6) * u + wide(model.claims.get(id)!.title, titleSize(u, total.get(id) ?? 0), (total.get(id) ?? 0) > 0 ? 600 : 400)));
  }));
  // One tree has the page to itself: its longer titles run on, up to a comfortable line.
  const sideAt = (u: number) => (two ? natural(u) : 640 * u);
  const across = (u: number, middle: number) => (two ? 2 * sideAt(u) + middle * u : sideAt(u));
  // The words where the essays meet count too: the last of them can end lower than either essay's claims.
  const tall = (u: number, s: number, sideW: number) => {
    const sides = restSides({ model, wide, u, sideW, hand: EASE, links: [], terms, solo: false, names: room.names }, s);
    const gutter = two ? Math.min(MIDDLE.max * u, w - 2 * sideW) : 0;
    const mid = (id: string) => sides.find((side) => side.mids.has(id))!.mids.get(id)!;
    return Math.max(...sides.map((side) => side.bottom), ...(gutter >= WORDS * u ? meetsDown(model, u, gutter, wide, mid).map((each) => each.end) : []));
  };
  const ok = (u: number) => {
    const sideW = sideAt(u);
    return across(u, MIDDLE.min) <= w && across(u, MIDDLE.open) <= narrow && tall(u, 0.75, sideW) <= h;
  };
  let u = low;
  if (ok(low)) {
    let hi = two ? 2.2 : 1.8;
    for (let i = 0; i < 12; i++) {
      const mid = (u + hi) / 2;
      if (ok(mid)) u = mid;
      else hi = mid;
    }
  }
  const sideW = Math.ceil(Math.min(sideAt(u), two ? (narrow - MIDDLE.open * u) / 2 : narrow));
  // The spacing takes up what height is left.
  let s = 0;
  for (let hi = 1.6, i = 0; i < 9; i++) {
    const mid = (s + hi) / 2;
    if (tall(u, mid, sideW) <= h) s = mid;
    else hi = mid;
  }
  return { u, s, sideW };
}

/** Both essays with nothing open. The fuller one is set first and the other stands level with it where they meet. */
function restSides(set: Setting, s: number): Side[] {
  if (treesOf(set.model).length < 2) return [setSide(set, treesOf(set.model)[0], { s, quietAbove: false, quietBelow: false, marks: new Set() })];
  const count = (edition: EditionId) => set.model.byEdition[edition].length;
  const [first, second] = count("openai") > count("amodei") ? ["openai", "amodei"] as const : ["amodei", "openai"] as const;
  const base: Params = { s, quietAbove: false, quietBelow: false, marks: new Set() };
  const a = setSide(set, first, base);
  const level = new Map<string, number>();
  for (const e of meetsOf(set.model)) {
    const [here, there] = set.model.claims.get(e.from)!.edition === first ? [e.from, e.to] : [e.to, e.from];
    if (!level.has(there)) level.set(there, a.mids.get(here)!);
  }
  const b = setSide(set, second, { ...base, level });
  return first === "amodei" ? [a, b] : [b, a];
}

/** Both essays with something in hand. The claim in hand keeps its height as nearly as it can, and the claim it is compared with comes level. */
function open(set: Setting, s: number, height: number): Side[] {
  const { model, hand, links } = set;
  const ease = restSides({ ...set, hand: { ...EASE, all: hand.all }, links: [] }, s);
  const first = pick(model, links.filter((link) => link.kind === "across"));
  const hub = hand.selected ?? first?.hub ?? links[0]?.hub ?? null;
  const own = hub ? model.claims.get(hub)!.edition : treesOf(model)[0];
  const rest = (edition: EditionId) => ease.find((side) => side.edition === edition)!.tops;
  let a = fitSide(set, own, height, s, rest(own), hub);
  if (treesOf(model).length < 2) return [a];
  const other = own === "amodei" ? "openai" : "amodei";
  const face = () => fitSide(set, other, height, s, rest(other), first?.other ?? null, first ? { id: first.other, y: a.mids.get(first.hub)! } : undefined);
  let b = face();
  if (first && hub === first.hub && !hand.all) for (let i = 0; i < 3 && b.bottom > height + 0.5; i++) {
    // What the other essay has to show reaches too far down: both claims rise together.
    const y = a.mids.get(first.hub)!;
    const up = fitSide(set, own, height, s, rest(own), hub, { id: first.hub, y: y - (b.bottom - height) });
    if (up.mids.get(first.hub)! > y - 1) break;
    a = up;
    b = face();
  }
  return own === "amodei" ? [a, b] : [b, a];
}

const scales = new WeakMap<MapModel, Map<string, ReturnType<typeof scaleFor>>>();

export function layFacing(model: MapModel, wide: Wide, hand: Hand, room: Room, terms: Terms = TERMS): Facing {
  const links = linksOf(model, hand, terms);
  const two = treesOf(model).length > 1;
  const solo = room.solo;
  let grid: { u: number; s: number; sideW: number };
  if (solo) grid = { u: 1, s: 1, sideW: Math.min(room.w - 2 * INSET, 560) };
  else {
    let kept = scales.get(model);
    if (!kept) scales.set(model, (kept = new Map()));
    const key = `${room.full.w}x${room.full.h}:${room.narrow}:${room.floor}`;
    grid = kept.get(key) ?? scaleFor(model, wide, room, terms);
    kept.set(key, grid);
  }
  const { sideW } = grid;
  let set: Setting = { model, wide, u: grid.u, sideW, hand, links, terms, solo: !!solo, names: room.names, whole: !solo && !hand.all };
  const height = room.h - INSET - FOOT;
  const inHand = !!hand.selected || hand.pairs.length > 0;

  let sides: Side[];
  if (solo) {
    const meets = !inHand ? meetsOf(model) : [];
    sides = [setSide(inHand ? set : { ...set, links: linksOf(model, { selected: null, pairs: meets, all: hand.all }), hand: { selected: null, pairs: hand.all ? [] : meets, all: hand.all } }, solo,
      { s: grid.s, quietAbove: false, quietBelow: false, marks: new Set() })];
  } else {
    const lay = () => (inHand ? open(set, grid.s, height) : restSides({ ...set, hand: { ...EASE, all: hand.all }, links: [] }, grid.s));
    sides = lay();
    // The fullest claims take a smaller size than the page at rest, down to the smallest the page allows.
    const low = room.floor / SMALL;
    const over = () => (hand.all ? !two : inHand) && Math.max(...sides.map((side) => side.bottom)) > height + 0.5;
    const step = (to: number) => {
      for (let n = 1; over() && set.u > to; n++) {
        set = { ...set, u: Math.max(to, grid.u * (1 - 0.04 * n)) };
        sides = lay();
      }
    };
    // On a large window the type comes down first, and the other reasons keep their titles.
    const first = Math.max(low, Math.min(set.u, low * 1.2));
    if (set.whole) step(first);
    if (over()) {
      set = { ...set, dense: true };
      sides = lay();
    }
    if (over()) {
      set = { ...set, whole: false };
      sides = lay();
      step(low);
    }
  }
  const { u } = set;

  // ---- Set the two sides facing each other
  const free = room.w - 2 * INSET;
  const facing = two && !solo;
  const gutter = facing ? Math.max(20, Math.min(MIDDLE.max * u, free - 2 * sideW)) : 0;
  // One tree stands in the middle of the page at its own width, with its claims' sentences beside it.
  const filled = facing ? 0 : Math.max(...sides.flatMap((side) => [...side.titles, ...side.words].map((box) => box.x + box.w)));
  const beside = two || solo || inHand ? 0 : Math.min(560 * u, free - filled);
  const gloss = beside > 260 * u ? beside : 0;
  const W = facing ? 2 * sideW + gutter : solo ? sideW : filled + gloss;
  const x0 = solo ? INSET : Math.max(INSET, Math.round((room.w - W) / 2));
  const x1 = x0 + W;
  const out: Facing = { u, w: room.w, h: 0, titles: [], marks: [], branches: [], rules: [], groups: [], heads: [], words: [], across: [], meets: [], runs: [], ends: [], foot: null, bridge: null, gloss: gloss ? { x: x0 + filled + 36 * u, w: gloss - 36 * u } : null, bottoms: {} };
  for (const side of sides) {
    const turned = !solo && side.edition === "openai";
    const X = (x: number) => (turned ? x1 - x : x0 + x);
    const left = (x: number, w: number) => (turned ? x1 - x - w : x0 + x);
    const D = INSET;
    // Lines that share a trunk stand on the same half pixel, so they read as one.
    const line = (x: number) => Math.round(X(x)) + 0.5;
    const at = <T extends { x: number; y: number; w: number; h: number }>(box: T): T => ({ ...box, x: left(box.x, box.w), y: box.y + D });
    out.titles.push(...side.titles.map((t) => ({ ...at(t), row: at(t.row) })));
    out.marks.push(...side.marks.map(at));
    out.runs.push(...side.runs.map(at));
    out.branches.push(...side.branches.map((b) => ({ ...b, x: line(b.x), to: X(b.to), y0: b.y0 + D, y1: b.y1 + D })));
    out.rules.push(...side.rules.map((r) => ({ ...r, x: line(r.x), x1: X(r.x1), y: Math.round(r.y + D) + 0.5 })));
    out.groups.push(...side.groups.map((g) => ({ ...g, x: X(g.x), y: g.y + D, right: turned })));
    out.words.push(...side.words.map((w) => ({ ...at(w), right: turned, stub: w.stub && { ...w.stub, x0: X(w.stub.x0), x1: X(w.stub.x1), y: w.stub.y + D, nameY: w.stub.nameY + D } })));
    if (set.names) out.heads.push({ edition: side.edition, x: X(0), y: D, w: sideW, h: SMALL * SMALL_LINE * u, right: turned });
    out.bottoms[side.edition] = side.bottom + D;
    out.h = Math.max(out.h, side.bottom + D + FOOT);
  }
  // Claims under one claim share the way down from it: the farthest draws all of it, the others only
  // their own turning, and a claim in hand its whole way.
  const far = new Map<string, number>();
  for (const b of out.branches) far.set(b.parent, Math.max(far.get(b.parent) ?? 0, b.y1));
  const lit = new Set(links.map((link) => link.low));
  out.branches = out.branches.map((b) => (b.y1 === far.get(b.parent) || lit.has(b.id) ? b : { ...b, y0: Math.max(b.y0, b.y1 - 6 * u) }));
  if (facing) {
    if (!inHand) meetings(model, out, x0 + sideW, gutter, wide);
    else crossings(out, links, x0 + sideW, gutter);
  }
  if (facing && hand.link) out.bridge = bridge(out, links[0], x0 + sideW, gutter);
  for (const link of links) {
    if (link.kind !== "own" || out.bridge) continue;
    const end = out.titles.find((t) => t.id === link.other);
    if (!end || end.main) continue;
    const dir = !solo && end.edition === "openai" ? -1 : 1;
    const from = (dir > 0 ? end.x + end.w : end.x) + dir * 7 * u;
    out.ends.push({ id: end.id, key: link.key, ...arrow(from, from + dir * 26 * u, end.y + end.h / 2, link.way === "out" ? "start" : link.way === "in" ? "end" : null, u) });
  }
  return out;
}

const f = (n: number) => Math.round(n * 10) / 10;
/** An arrowhead with its tip at `x`, pointing along `dir`. */
const tipAt = (x: number, y: number, dir: number, u: number) => `M${f(x - dir * 5 * u)},${f(y - 4 * u)}L${f(x)},${f(y)}L${f(x - dir * 5 * u)},${f(y + 4 * u)}`;
/** A short straight line, with an arrowhead at one end or none. */
export function arrow(x0: number, x1: number, y: number, head: "start" | "end" | null, u: number): Arrow {
  const dir = Math.sign(x1 - x0);
  return { line: `M${f(x0)},${f(y)}H${f(x1)}`, head: head ? tipAt(head === "end" ? x1 : x0, y, head === "end" ? dir : -dir, u) : "" };
}

/** A link in hand between two claims of one essay that are not one under the other: out into the middle and back in. */
function bridge(out: Facing, link: FacingLink | undefined, from: number, gutter: number): Facing["bridge"] {
  const [a, b] = [link?.hub, link?.other].map((id) => out.titles.find((t) => t.id === id));
  if (!link || link.kind !== "own" || !a || !b) return null;
  const { u } = out;
  const dir = a.edition === "openai" ? -1 : 1;
  const edge = (t: TitleBox) => (dir > 0 ? t.x + t.w : t.x) + dir * 9 * u;
  const track = dir > 0 ? from + Math.min(22 * u, gutter / 2) : from + gutter - Math.min(22 * u, gutter / 2);
  const ya = a.y + a.h / 2, yb = b.y + b.h / 2;
  const sign = Math.sign(yb - ya) || 1, r = Math.min(7 * u, Math.abs(yb - ya) / 2);
  const line = `M${f(edge(a))},${f(ya)}H${f(track - dir * r)}Q${f(track)},${f(ya)} ${f(track)},${f(ya + sign * r)}V${f(yb - sign * r)}Q${f(track)},${f(yb)} ${f(track - dir * r)},${f(yb)}H${f(edge(b))}`;
  return { key: link.key, line, head: link.way === "out" ? tipAt(edge(b), yb, -dir, u) : link.way === "in" ? tipAt(edge(a), ya, -dir, u) : "" };
}

/** Of a claim's links to the other essay, the one whose claim comes level with it: where they agree or differ, at the nearest level. */
function pick(model: MapModel, links: FacingLink[]): FacingLink | null {
  const { above } = underOf(model);
  const depth = (id: string) => {
    let n = 0;
    for (let at = above.get(id); at; at = above.get(at)) n++;
    return n;
  };
  const only = (link: FacingLink) => Number(model.comparisons.find((c) => c.id === link.edge.comparison_id)?.stance.endsWith("_only") ?? true);
  // The conclusions stay where they are.
  return links.filter((link) => above.has(link.other) || !above.has(link.hub)).sort((a, b) => only(a) - only(b) || depth(a.other) - depth(b.other))[0] ?? null;
}

/** Each pair of claims that meet, from the top down: the height its words stand at, their lines, and where they end. */
function meetsDown(model: MapModel, u: number, gutter: number, wide: Wide, mid: (id: string) => number) {
  const small = SMALL * u;
  let end = 0;
  return meetsOf(model).map((edge) => ({ edge, ya: mid(edge.from), yb: mid(edge.to) })).sort((p, q) => p.ya + p.yb - q.ya - q.yb).map(({ edge, ya, yb }) => {
    const y = Math.max(end + 18 * u, Math.abs(ya - yb) < 1 ? ya : (ya + yb) / 2);
    const lines = wrap((t) => wide(t, small, 400), edge.label ?? "", Math.max(140 * u, Math.min(205 * u, gutter - 96 * u)));
    end = Math.max(end, y + (1 + lines.length) * small * SMALL_LINE);
    return { edge, y, lines, end };
  });
}

/** At rest: a line from each claim to the claim it meets, with how they stand in the middle of it. */
function meetings(model: MapModel, out: Facing, from: number, gutter: number, wide: Wide) {
  const { u } = out;
  const middle = from + gutter / 2;
  const small = SMALL * u;
  const words = gutter >= WORDS * u;
  const title = (id: string) => out.titles.find((t) => t.id === id)!;
  const down = meetsDown(model, u, gutter, wide, (id) => title(id).y + title(id).h / 2);
  for (const { edge, y, lines } of down) {
    const [a, b] = title(edge.from).edition === "amodei" ? [title(edge.from), title(edge.to)] : [title(edge.to), title(edge.from)];
    const point = model.comparisons.find((c) => c.id === edge.comparison_id)!;
    const ya = a.y + a.h / 2, yb = b.y + b.h / 2;
    const stance = MAP_COMPARE.stance[point.stance];
    const half = words ? Math.max(wide(stance, small, 600), ...lines.map((t) => wide(t, small, 400))) / 2 + 12 * u : 0;
    const p = 12 * u;
    const key = edgeKey(edge);
    const run = (x: number, y0: number, to: number, y1: number) => (Math.abs(to - x) < 12 * u ? "" : `M${f(x)},${f(y0)}${Math.abs(y0 - y1) < 1 ? "" : `L${f(x + (to - x) * 0.4)},${f(y0)}L${f(x + (to - x) * 0.6)},${f(y1)}`}L${f(to)},${f(y1)}`);
    out.across.push({ key, keys: [key], d: words ? run(a.x + a.w + p, ya, middle - half, y) + run(b.x - p, yb, middle + half, y) : run(a.x + a.w + p, ya, b.x - p, yb) });
    if (words) out.meets.push({ edge, stance, label: edge.label ?? "", x: middle, y, w: 2 * half - 24 * u, level: a.main ? 0 : 1 });
  }
  if (!words || !down.length) return;
  out.h = Math.max(out.h, down[down.length - 1].end + FOOT);
  // Under the conclusions' meeting where the next leaves room for it, or else after the last.
  const at = down.findIndex((each, i) => (down[i + 1]?.y ?? Infinity) - each.end > 90 * u);
  out.foot = { x: middle, y: down[at].end + 24 * u };
}

/** With a claim in hand: its links to the other essay cross the empty middle from its row to the row of the claim at the other end. */
function crossings(out: Facing, links: FacingLink[], from: number, gutter: number) {
  const { u } = out;
  let across = links.filter((link) => link.kind === "across");
  // Several claims compared with one: their lines share the way into it.
  const shared = across.length > 1 ? across.filter((link) => across.filter((each) => each.other === link.other).length > 1 && across.filter((each) => each.hub === link.hub).length < 2) : [];
  across = across.map((link) => (shared.includes(link) ? { ...link, hub: link.other, other: link.hub } : link));
  const hubs = [...new Set(across.map((link) => link.hub))];
  hubs.forEach((hub, n) => {
    const here = out.titles.find((t) => t.id === hub);
    if (!here) return;
    const right = here.edition === "amodei";
    const pad = 9 * u;
    const x = right ? here.x + here.w + pad : here.x - pad;
    const y = here.y + here.h / 2;
    const track = from + (gutter * (n + 1)) / (hubs.length + 1);
    const r = 7 * u;
    const rows = across.filter((link) => link.hub === hub).flatMap((link) => {
      const t = out.titles.find((each) => each.id === link.other);
      return t ? [{ link, y: t.y + t.h / 2, x: right ? t.x - pad : t.x + t.w + pad }] : [];
    });
    const ways = (rows_: typeof rows, sign: number) => rows_.filter((row) => (row.y - y) * sign > 2).sort((a, b) => (b.y - a.y) * sign);
    const dir = right ? 1 : -1;
    // The way out of the claim in hand is shared; each other claim then has its own turning.
    if (rows.some((row) => Math.abs(row.y - y) > 2)) out.across.push({ key: `${hub}:out`, keys: rows.map((row) => row.link.key), d: `M${f(x)},${f(y)}H${f(track)}` });
    for (const sign of [1, -1]) {
      ways(rows, sign).forEach((row, i) => out.across.push({ key: row.link.key, keys: [row.link.key], d: i
        ? `M${f(track)},${f(row.y)}H${f(row.x)}`
        : `M${f(track)},${f(y)}V${f(row.y - sign * r)}Q${f(track)},${f(row.y)} ${f(track + dir * r)},${f(row.y)}H${f(row.x)}` }));
    }
    const flat = rows.length && rows.every((row) => Math.abs(row.y - y) <= 2);
    for (const row of rows) if (Math.abs(row.y - y) <= 2) out.across.push({ key: row.link.key, keys: [row.link.key], d: `M${f(flat ? x : track)},${f(y)}H${f(row.x)}` });
  });
}

/** The drawn path of a branch. The turn of a link the author does not state is dashed; the way down, which its neighbours share, is whole. */
export function branchPath(b: { x: number; y0: number; y1: number; to: number; against: boolean; ours: boolean }, u: number): string {
  const r = Math.min(6 * u, Math.abs(b.y1 - b.y0), Math.abs(b.to - b.x));
  const dir = Math.sign(b.to - b.x) || 1;
  const turn = b.x + dir * r;
  let run = `H${f(b.to)}`;
  if (b.ours) {
    const n = Math.max(1, Math.round(Math.abs(b.to - turn) / (7.5 * u))), step = (b.to - turn) / n;
    run = Array.from({ length: n }, (_, i) => `M${f(turn + step * (i + 0.42))},${f(b.y1)}H${f(turn + step * (i + 1))}`).join("");
  }
  return `M${f(b.x)},${f(b.y0)}V${f(b.y1 - r)}Q${f(b.x)},${f(b.y1)} ${f(turn)},${f(b.y1)}${run}${b.against ? `M${f(b.to)},${f(b.y1 - 5 * u)}v${f(10 * u)}` : ""}`;
}

/** The rule under a conclusion, turning down into the essay's line. */
export function rulePath(r: Facing["rules"][number]): string {
  const dir = Math.sign(r.x1 - r.x) || 1;
  return `M${f(r.x1)},${f(r.y)}H${f(r.x + dir * r.r)}${r.down ? `Q${f(r.x)},${f(r.y)} ${f(r.x)},${f(r.y + r.r)}` : `H${f(r.x)}`}`;
}
