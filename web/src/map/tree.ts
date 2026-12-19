// The map's drawing. Each essay is a tree drawn as an outline: the main claim on top, and under
// every open claim the claims that bear on it, in groups headed by how they bear on it ("Supported
// by", "Caveats", "Examples"). One line comes down from the claim and a short branch leaves it for
// each claim under it, so no two lines ever cross or share a track. Under the main claim the
// outline is set in columns, as many as let the drawing fill the canvas at the largest scale; a
// narrow canvas gets one column and the essays one above the other.
//
// `chooseShape` picks the card width and the columns for the claims on show. `drawScene` then
// places the cards for that shape, and again with room above some cards when a selected claim's
// links put their words there: the columns stay as they were, so selecting moves nothing sideways.

import type { EditionId, Relation } from "../api";
import { EDITIONS, FIT_MAX, edgeKey, underOf, type Label, type MapModel, type Scene, type Tree, type Wire } from "./model";
import type { Rect } from "./engine/types";

export interface Shape {
  cardW: number;
  /** For each essay: where each column under the main claim ends, counted in the claims directly under it. */
  cuts: Record<EditionId, number[]>;
  stacked: boolean;
  fitK: number;
  cap: number;
}

/** The drawing's fixed distances, in pixels at the page's type size. */
const sizes = (unit: number) => ({
  /** Between two cards in a stack. */
  gap: Math.round(0.8 * unit),
  /** A group's heading. */
  labelH: Math.round(1.35 * unit),
  /** Above the heading of a second or later group. */
  groupGap: Math.round(0.95 * unit),
  /** Under an open card: its fold marker hangs below its edge. */
  after: Math.round(0.75 * unit),
  /** From an open card's left edge to the line that comes down from it. */
  stem: Math.round(1.25 * unit),
  /** From a card's left edge to the left edge of the cards under it. */
  indent: Math.round(2.2 * unit),
  /** Between two columns under a main claim. */
  colGap: Math.round(2.4 * unit),
  /** From the main claim's foot to the bar its columns hang from. */
  drop: Math.round(1.5 * unit),
  headH: Math.round(2.3 * unit),
  treeGap: Math.round(3.5 * unit),
  radius: Math.round(0.45 * unit),
  /** Kept clear to the right of the drawing. */
  edge: Math.round(1.4 * unit),
});
type Sizes = ReturnType<typeof sizes>;

type Point = [number, number];

/** A line through these points with its corners rounded. */
function rounded(points: Point[], r: number): string {
  const p = points.filter((q, i) => !i || q[0] !== points[i - 1][0] || q[1] !== points[i - 1][1]);
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [ax, ay] = p[i - 1];
    const [bx, by] = p[i];
    const [cx, cy] = p[i + 1];
    const la = Math.hypot(bx - ax, by - ay);
    const lb = Math.hypot(cx - bx, cy - by);
    const t = Math.min(r, la / 2, lb / 2);
    d += `L${bx - ((bx - ax) / la) * t},${by - ((by - ay) / la) * t}Q${bx},${by} ${bx + ((cx - bx) / lb) * t},${by + ((cy - by) / lb) * t}`;
  }
  const end = p[p.length - 1];
  return p.length > 1 ? `${d}L${end[0]},${end[1]}` : d;
}

/** Heights of the outline's parts for one card width. */
function measure(model: MapModel, shown: ReadonlySet<string>, hs: Map<string, number>, room: (id: string) => number, z: Sizes) {
  const { kids, by } = underOf(model);
  const on = (id: string) => (kids.get(id) ?? []).filter((kid) => shown.has(kid));
  const card = (id: string) => hs.get(id) ?? 60;
  const blocks = new Map<string, number>();
  /** A run of claims in one stack, with a heading wherever the kind of link changes. */
  const run = (row: string[]): number => {
    let h = 0;
    let last: Relation | null = null;
    row.forEach((id, i) => {
      const rel = by.get(id)!.rel;
      h += rel !== last ? (i ? z.groupGap : 0) + z.labelH : z.gap;
      last = rel;
      h += block(id);
    });
    return h;
  };
  /** A claim's card, the room above it and everything on show under it. */
  const block = (id: string): number => {
    let h = blocks.get(id);
    if (h === undefined) {
      const row = on(id);
      h = room(id) + card(id) + (row.length ? z.after + run(row) : 0);
      blocks.set(id, h);
    }
    return h;
  };
  /** How many levels are on show under a claim. */
  const nest = (id: string): number => {
    const row = on(id);
    return row.length ? 1 + Math.max(...row.map(nest)) : 0;
  };
  return { on, card, run, block, nest, by };
}
type Measure = ReturnType<typeof measure>;

/** The ends of `count` columns over `n` claims that keep the tallest column shortest. */
function flow(n: number, count: number, height: (from: number, to: number) => number, cut: (at: number) => boolean): number[] | null {
  const best: number[][] = [];
  const from: number[][] = [];
  for (let c = 0; c <= count; c++) {
    best.push(new Array(n + 1).fill(Infinity));
    from.push(new Array(n + 1).fill(-1));
  }
  best[0][0] = 0;
  for (let c = 1; c <= count; c++)
    for (let i = c; i <= n; i++)
      for (let j = c - 1; j < i; j++) {
        if (best[c - 1][j] === Infinity || (j > 0 && !cut(j))) continue;
        const tall = Math.max(best[c - 1][j], height(j, i));
        if (tall < best[c][i]) {
          best[c][i] = tall;
          from[c][i] = j;
        }
      }
  if (best[count][n] === Infinity) return null;
  const cuts: number[] = [];
  for (let c = count, i = n; c > 0; i = from[c][i], c--) cuts.unshift(i);
  return cuts;
}

interface Fit {
  w: number;
  h: number;
  /** The area the columns of cards cover: less than w × h where the columns are uneven. */
  ink: number;
  cuts: number[];
  /** No group of claims is split between two columns. */
  whole: boolean;
}

const columnW = (m: Measure, row: string[], cardW: number, z: Sizes) => z.indent - z.stem + cardW + z.indent * Math.max(0, ...row.map(m.nest));

/** The size of one essay's tree for some columns under its main claim. */
function extent(m: Measure, root: string, cuts: number[], cardW: number, z: Sizes): { w: number; h: number; ink: number } {
  const row = m.on(root);
  if (!row.length) return { w: cardW, h: m.block(root), ink: cardW * m.block(root) };
  if (cuts.length < 2) {
    const w = cardW + z.indent * m.nest(root);
    return { w, h: m.block(root), ink: w * m.block(root) };
  }
  const top = m.block(root) - (z.after + m.run(row));
  let w = z.colGap * (cuts.length - 1);
  let tall = 0;
  let ink = cardW * top;
  cuts.forEach((end, c) => {
    const part = row.slice(c ? cuts[c - 1] : 0, end);
    const wide = columnW(m, part, cardW, z);
    w += wide;
    tall = Math.max(tall, m.run(part));
    ink += (wide + z.colGap) * m.run(part);
  });
  return { w: Math.max(w, cardW), h: top + z.drop + tall, ink };
}

/** Every way worth trying to set one essay's tree in columns. */
function fits(m: Measure, root: string, cardW: number, z: Sizes): Fit[] {
  const row = m.on(root);
  if (!row.length) return [{ ...extent(m, root, [], cardW, z), cuts: [], whole: true }];
  const height = (from: number, to: number) => m.run(row.slice(from, to));
  const edge = (at: number) => m.by.get(row[at])!.rel !== m.by.get(row[at - 1])!.rel;
  const out: Fit[] = [];
  const seen = new Set<string>();
  for (let count = 1; count <= Math.min(row.length, 12); count++)
    for (const whole of [true, false]) {
      const cuts = flow(row.length, count, height, whole ? edge : () => true);
      if (!cuts || seen.has(cuts.join())) continue;
      seen.add(cuts.join());
      out.push({ ...extent(m, root, cuts, cardW, z), cuts, whole: cuts.slice(0, -1).every(edge) });
    }
  return out;
}

/**
 * The card width and the columns that show these claims best on this canvas. Each way of setting
 * the two trees is marked on four things at the scale it would open at: how large the titles are
 * (up to a little over reading size), how wide the cards are (a title on one or two lines reads
 * better than the same title on four), how much of the canvas the columns of cards cover, and
 * whether each column starts a new kind of link. The best mark wins.
 */
export function chooseShape(
  model: MapModel,
  shown: ReadonlySet<string>,
  heights: Map<number, Map<string, number>>,
  canvas: { w: number; h: number },
  unit: number,
  cap = FIT_MAX,
): Shape {
  const z = sizes(unit);
  // The essays stand side by side, Amodei's on the left, unless the canvas is taller than it is wide.
  const stacked = canvas.w < canvas.h;
  let best: (Shape & { mark: number }) | null = null;
  for (const [cardW, hs] of heights) {
    const m = measure(model, shown, hs, () => 0, z);
    const a = fits(m, model.roots.amodei, cardW, z);
    const o = fits(m, model.roots.openai, cardW, z);
    for (const x of a)
      for (const y of o) {
        const W = (stacked ? Math.max(x.w, y.w) : x.w + z.treeGap + y.w) + z.edge;
        const H = (stacked ? 2 * z.headH + x.h + z.treeGap + y.h : z.headH + Math.max(x.h, y.h)) + z.after;
        const k = Math.min(canvas.w / W, canvas.h / H);
        const score = Math.min(k, cap);
        const cover = Math.min(1, ((x.ink + y.ink) * score * score) / (canvas.w * canvas.h) / 0.6);
        const mark = Math.min(score, 1.25) * (0.5 + 0.5 * Math.min(cardW / unit, 17) / 17) * (0.55 + 0.45 * cover) * (x.whole && y.whole ? 1 : 0.97);
        if (!best || mark > best.mark) best = { mark, cardW, cuts: { amodei: x.cuts, openai: y.cuts }, stacked, fitK: k, cap };
      }
  }
  const { mark: _, ...shape } = best!;
  return shape;
}

/** Place the cards, headings and lines for a chosen shape. `room` is the height to keep clear above a card. */
export function drawScene(
  model: MapModel,
  shown: ReadonlySet<string>,
  shape: Shape,
  heights: Map<number, Map<string, number>>,
  unit: number,
  room: (id: string) => number = () => 0,
): Scene {
  const z = sizes(unit);
  const { cardW } = shape;
  const m = measure(model, shown, heights.get(cardW)!, room, z);
  const boxes = new Map<string, Rect>();
  const rooms = new Map<string, Rect>();
  const lanes = new Map<string, { x0: number; x1: number }>();
  const stems = new Map<string, number>();
  const lines: { key: string; d: string }[] = [];
  const wires: Wire[] = [];
  const labels: Label[] = [];

  const card = (id: string, x: number, y: number, lane: { x0: number; x1: number }): Rect => {
    const keep = room(id);
    if (keep) rooms.set(id, { x, y, w: cardW, h: keep });
    const box = { x, y: y + keep, w: cardW, h: m.card(id) };
    boxes.set(id, box);
    lanes.set(id, lane);
    return box;
  };
  /** Stack these claims under `parent` on a line that runs down at `lineX`; `lead` is the way to the line's top from the parent. */
  const stack = (parent: string, row: string[], lead: Point[], lineX: number, x: number, top: number, lane: { x0: number; x1: number }, key: string): number => {
    let y = top;
    let last: Relation | null = null;
    const joins: number[] = [];
    row.forEach((id, i) => {
      const { rel, edge } = m.by.get(id)!;
      if (rel !== last) {
        if (i) y += z.groupGap;
        labels.push({ key: `${key}:${id}`, rel, x, y, h: z.labelH });
        y += z.labelH;
      } else y += z.gap;
      last = rel;
      const box = card(id, x, y, lane);
      const join = box.y + box.h / 2;
      joins.push(join);
      if (edge) wires.push({ key: edgeKey(edge), rel, from: id, to: parent, d: rounded([...lead, [lineX, join], [x, join]], z.radius) });
      y = under(id, box, lane);
    });
    const end = joins[joins.length - 1];
    lines.push({ key, d: rounded([...lead, [lineX, end], [x, end]], z.radius) + joins.slice(0, -1).map((at) => `M${lineX},${at}H${x}`).join("") });
    return y;
  };
  /** The claims on show under a card, as an outline indented from it. Returns where the next card may start. */
  const under = (id: string, box: Rect, lane: { x0: number; x1: number }): number => {
    const row = m.on(id);
    const foot = box.y + box.h;
    if (!row.length) return foot;
    const lineX = box.x + z.stem;
    return stack(id, row, [[lineX, foot]], lineX, box.x + z.indent, foot + z.after, lane, id);
  };

  const trees: Tree[] = [];
  const extents = EDITIONS.map((edition) => extent(m, model.roots[edition], shape.cuts[edition], cardW, z));
  const wide = shape.stacked ? Math.max(...extents.map((e) => e.w)) : 0;
  let x0 = 0;
  let y0 = z.headH;
  EDITIONS.forEach((edition, n) => {
    const root = model.roots[edition];
    const cuts = shape.cuts[edition];
    const size = extents[n];
    const ox = shape.stacked ? Math.round((wide - size.w) / 2) : x0;
    const row = m.on(root);
    if (cuts.length < 2) {
      const lane = { x0: ox, x1: ox + size.w };
      under(root, card(root, ox, y0, lane), lane);
    } else {
      const top = card(root, ox + Math.round((size.w - cardW) / 2), y0, { x0: ox, x1: ox + size.w });
      stems.set(root, cardW / 2);
      const cx = top.x + cardW / 2;
      const foot = top.y + top.h;
      const bar = foot + z.drop;
      const parts = cuts.map((end, c) => row.slice(c ? cuts[c - 1] : 0, end));
      const widths = parts.map((part) => columnW(m, part, cardW, z));
      let x = ox + Math.round((size.w - (widths.reduce((a, b) => a + b, 0) + z.colGap * (parts.length - 1))) / 2);
      parts.forEach((part, c) => {
        const lane = { x0: x, x1: x + widths[c] };
        stack(root, part, [[cx, foot], [cx, bar], [x, bar]], x, x + z.indent - z.stem, bar + Math.round(0.2 * unit), lane, `${root}:${c}`);
        x += widths[c] + z.colGap;
      });
    }
    trees.push({ edition, root, frame: { x: ox, y: y0, w: size.w, h: size.h }, count: model.byEdition[edition].filter((id) => shown.has(id)).length });
    if (shape.stacked) y0 += size.h + z.treeGap + z.headH;
    else x0 += size.w + z.treeGap;
  });
  const W = shape.stacked ? wide : x0 - z.treeGap;
  const H = shape.stacked ? y0 - z.treeGap - z.headH : z.headH + Math.max(...extents.map((e) => e.h));
  // Under the lowest card its fold marker hangs; beside the last column runs the arc of a link between two of its cards.
  return { cardW, boxes, lines, wires, labels, rooms, lanes, stems, trees, stacked: shape.stacked, headH: z.headH, treeGap: z.treeGap,
    bounds: { x0: 0, y0: 0, x1: W + z.edge, y1: H + z.after }, fitK: shape.fitK, cap: shape.cap };
}
