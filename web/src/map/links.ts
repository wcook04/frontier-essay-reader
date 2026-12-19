// The links of the claim in hand, each as its own line.
//
// On the map (`drawCurves`): the tree's own lines already join a claim to the claim it hangs from
// and to the claims under it, and those are lit where they stand. Every other link of the claim is
// one curve from the edge of one card to the edge of the other, with an arrowhead at the claim the
// link points to. Two cards in one column are joined by an arc through the space beside the
// column, which no card stands in. Each link's words sit above the card at its far end (the canvas
// keeps room for them there), so words never lie on a line or on a card.
//
// In the two-card view (`drawLinks`): one curve between the two cards with the link's words set
// in the middle of it.
//
// The words are placed where they cover no card and no other link's words: each is tried at
// the middle of its curve first and then at points either side.
//
// Two cards side by side in one row leave a gap narrower than a link's words. That link is drawn
// as an arch from the top of one card to the top of the other, and its words are set at the top
// of the arch, in the space between the rows. So is a link between two cards of one row that have
// another card between them, which a straight line would cross.

import type { Rect } from "./engine/types";

export interface Link {
  key: string;
  from: string;
  to: string;
  /** The line's pattern: the relation's name as the stylesheet knows it. */
  rel: string;
  /** The words set on the line. */
  text: string;
  /** The link as one sentence, for the caption. */
  reads: string;
  /** False for two claims that go with each other: that link has no direction. */
  arrow: boolean;
  comparison?: string;
  /** For a link within an essay: whether the author makes it or it is this site's reading, as a sentence. */
  basis?: string;
}

export interface DrawnLink extends Link {
  /** The claim at the end that is not the one in hand. */
  other: string;
  d: string;
  head: string | null;
  /** The words' box, by its centre, and the way the line runs through it, in degrees. */
  label: { x: number; y: number; w: number; h: number; turn: number };
}

type Side = "top" | "bottom" | "left" | "right";
interface Pt {
  x: number;
  y: number;
}

const ARROW = 9;
const WING = 4.6;
const f = (n: number) => Math.round(n * 10) / 10;
const centre = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** The sides the two cards face each other on: `to` above `from` in the usual case. */
function sides(a: Rect, b: Rect): [Side, Side] {
  if (b.y + b.h <= a.y - 8) return ["top", "bottom"];
  if (a.y + a.h <= b.y - 8) return ["bottom", "top"];
  return centre(b).x >= centre(a).x ? ["right", "left"] : ["left", "right"];
}

const on = (r: Rect, side: Side, along = 0.5): Pt =>
  side === "top" ? { x: r.x + r.w * along, y: r.y } : side === "bottom" ? { x: r.x + r.w * along, y: r.y + r.h } : side === "left" ? { x: r.x, y: r.y + r.h * along } : { x: r.x + r.w, y: r.y + r.h * along };

/** The way out of a card through one of its sides. */
const OUT: Record<Side, Pt> = { top: { x: 0, y: -1 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };

const bezier = (p: Pt[], t: number): Pt => {
  const u = 1 - t;
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: w[0] * p[0].x + w[1] * p[1].x + w[2] * p[2].x + w[3] * p[3].x, y: w[0] * p[0].y + w[1] * p[1].y + w[2] * p[2].y + w[3] * p[3].y };
};
const slope = (p: Pt[], t: number): Pt => {
  const u = 1 - t;
  return {
    x: 3 * u * u * (p[1].x - p[0].x) + 6 * u * t * (p[2].x - p[1].x) + 3 * t * t * (p[3].x - p[2].x),
    y: 3 * u * u * (p[1].y - p[0].y) + 6 * u * t * (p[2].y - p[1].y) + 3 * t * t * (p[3].y - p[2].y),
  };
};

const overlap = (a: Rect, b: Rect, pad: number) => Math.max(0, Math.min(a.x + a.w, b.x + b.w + pad) - Math.max(a.x, b.x - pad)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h + pad) - Math.max(a.y, b.y - pad));

/** Where along a curve its words are tried, as the share of the way from the claim in hand: the middle first, then further out to each side. */
const TRIES = [0.5, 0.42, 0.58, 0.34, 0.66, 0.27, 0.73, 0.2, 0.8];
/** Where several links meet one side of the claim in hand they run together near it, so their words are tried out where the lines have parted: towards the claims at their other ends. */
const FANNED = [0.7, 0.62, 0.78, 0.54, 0.84, 0.46, 0.9, 0.38, 0.3];

export function drawLinks(hub: string, links: readonly Link[], boxes: ReadonlyMap<string, Rect>, wide: (text: string, arrow: boolean) => number, high: number): DrawnLink[] {
  const here = boxes.get(hub);
  if (!here) return [];
  const drawn = links
    .map((link) => {
      const a = boxes.get(link.from);
      const b = boxes.get(link.to);
      if (!a || !b) return null;
      let [fromSide, toSide] = sides(a, b);
      const other = link.from === hub ? link.to : link.from;
      const first = centre(a).x < centre(b).x;
      const gap = fromSide === "right" ? b.x - (a.x + a.w) : fromSide === "left" ? a.x - (b.x + b.w) : Infinity;
      // A card of the same row that stands between the two is in the way of a straight line as well.
      const between = [...boxes].some(([id, box]) => id !== link.from && id !== link.to && centre(box).x > Math.min(a.x + a.w, b.x + b.w) && centre(box).x < Math.max(a.x, b.x) && box.y < Math.max(a.y + a.h, b.y + b.h) && box.y + box.h > Math.min(a.y, b.y));
      const arch = gap < wide(link.text, link.arrow) + 10 || (gap < Infinity && between);
      if (arch) fromSide = toSide = "top";
      // An arch leaves each card near the corner that faces the other card.
      const fromAlong = arch ? (first ? 0.78 : 0.22) : 0.5;
      const toAlong = arch ? (first ? 0.22 : 0.78) : 0.5;
      return { link, a, b, fromSide, toSide, other, arch, fromAlong, toAlong, hubSide: link.from === hub ? fromSide : toSide };
    })
    .filter((each) => each !== null);

  // Each link meets the claim in hand at its own point: along a side, the links are spread in the
  // order of the cards at their other ends, so that no two cross on the way in.
  const along = new Map<string, number>();
  const fan = new Map<string, number>();
  for (const side of ["top", "bottom", "left", "right"] as const) {
    const group = drawn.filter((each) => each.hubSide === side && (each.link.from === hub || each.link.to === hub));
    const across = side === "top" || side === "bottom";
    group.sort((p, q) => (across ? centre(boxes.get(p.other)!).x - centre(boxes.get(q.other)!).x : centre(boxes.get(p.other)!).y - centre(boxes.get(q.other)!).y));
    group.forEach((each, i) => {
      const alone = each.link.from === hub ? each.fromAlong : each.toAlong;
      along.set(each.link.key, group.length === 1 ? alone : 0.14 + (0.72 * i) / (group.length - 1));
      fan.set(each.link.key, group.length);
    });
  }

  // A comparison can join several distinct pairs, without one shared end.
  const lit = drawn.flatMap(({ a, b }) => [a, b]);
  // The cards that are not lit are faded, and a link's words are kept off them too where there is room.
  const ends = new Set(drawn.flatMap(({ link }) => [link.from, link.to]));
  const rest = [...boxes].filter(([id]) => !ends.has(id)).map(([, box]) => box);
  const placed: Rect[] = [];
  const out: DrawnLink[] = [];
  // The shortest links have the least room for their words, so they are placed first.
  const byLength = [...drawn].sort((p, q) => Math.hypot(centre(p.a).x - centre(p.b).x, centre(p.a).y - centre(p.b).y) - Math.hypot(centre(q.a).x - centre(q.b).x, centre(q.a).y - centre(q.b).y));
  for (const { link, a, b, fromSide, toSide, other, arch, fromAlong, toAlong } of byLength) {
    const mine = along.get(link.key) ?? 0.5;
    const start = on(a, fromSide, link.from === hub ? mine : fromAlong);
    const tip = on(b, toSide, link.to === hub ? mine : toAlong);
    const into = OUT[toSide];
    // The line stops at the base of its arrowhead; the arrowhead's point is on the card's edge.
    const end = link.arrow ? { x: tip.x + into.x * (ARROW - 1), y: tip.y + into.y * (ARROW - 1) } : tip;
    // An arch rises far enough that its words, at its top, are clear of the two cards under it.
    const reach = arch ? (high / 2 + 5) / 0.75 : Math.max(18, (fromSide === "top" || fromSide === "bottom" ? Math.abs(end.y - start.y) : Math.abs(end.x - start.x)) * 0.5);
    const curve = [start, { x: start.x + OUT[fromSide].x * reach, y: start.y + OUT[fromSide].y * reach }, { x: end.x + into.x * reach, y: end.y + into.y * reach }, end];
    const w = wide(link.text, link.arrow);
    let best = { score: Infinity, at: bezier(curve, 0.5), t: 0.5 };
    // The curve runs from `from` to `to`; a share of the way from the claim in hand is turned into a place on it.
    // If none of the usual places is clear, every place along the curve is tried, in small steps.
    const every = Array.from({ length: 91 }, (_, i) => 0.05 + i * 0.01);
    const tries = [...(arch ? TRIES : (fan.get(link.key) ?? 1) >= 3 ? FANNED : TRIES), ...every].map((share) => {
      const t = link.from === hub ? share : 1 - share;
      return { t, at: bezier(curve, t) };
    });
    // Two cards in neighbouring rows leave a line too short to hold words clear of both. Its words
    // are then set at the edge of the other card, centred on the point the line meets it, where
    // the cards beside it leave each link its own width.
    const apart = fromSide === "top" || fromSide === "bottom" ? Math.abs(tip.y - start.y) : Math.abs(tip.x - start.x);
    // The path ends at the base of an arrowhead. In a focused view the two
    // cards have a clear, straight gap. Centre the label in the whole gap.
    if (boxes.size === 2 && link.arrow && !arch)
      tries.unshift({ t: 0.5, at: { x: (start.x + tip.x) / 2, y: (start.y + tip.y) / 2 } });
    if (boxes.size > 2 && !arch && apart < high * 2.6) {
      const far = link.from === hub ? { point: tip, side: toSide, t: 0.92 } : { point: start, side: fromSide, t: 0.08 };
      tries.unshift({ t: far.t, at: { x: far.point.x + OUT[far.side].x * (high / 2 + 2), y: far.point.y + OUT[far.side].y * (high / 2 + 2) } });
    }
    for (const { t, at } of tries) {
      const box = { x: at.x - w / 2, y: at.y - high / 2, w, h: high };
      const score = 4 * lit.reduce((sum, card) => sum + overlap(box, card, 1), 0) + 4 * placed.reduce((sum, word) => sum + overlap(box, word, 3), 0) + rest.reduce((sum, card) => sum + overlap(box, card, 1), 0);
      if (score < best.score) best = { score, at, t };
      if (score === 0) break;
    }
    // In crowded rows several curves can pass through the same narrow gap.
    // First slide a label along its width, keeping the line under the label.
    // If even its ends won't fit, bend the line through the closest clear gap.
    let bend = false;
    if (best.score > 0) {
      const blocked = [...boxes.values(), ...placed];
      const clear = (x: number, y: number) => {
        const bounds = { x: x - w / 2, y: y - high / 2, w, h: high };
        return !blocked.some((other) => overlap(bounds, other, 2) > 0);
      };
      // Each obstacle edge gives a possible label centre. Checking the nearest
      // free interval on each row also covers layouts with very long captions.
      const ys = new Set(blocked.flatMap((r) => [r.y - high / 2 - 3, r.y + r.h + high / 2 + 3]));
      let cost = Infinity;
      for (const { t } of tries) {
        const point = bezier(curve, t);
        for (const y of [point.y, ...ys]) {
          const dy = Math.abs(y - point.y);
          if (dy >= cost) continue;
          const near = blocked.filter((r) => r.y < y + high / 2 + 2 && r.y + r.h > y - high / 2 - 2);
          const xs = [point.x, ...near.flatMap((r) => [r.x - w / 2 - 3, r.x + r.w + w / 2 + 3])];
          for (const x of xs) {
            const dx = Math.abs(x - point.x);
            const shift = dx < w / 2 - 4 && dy < high / 2 - 2;
            const distance = Math.hypot(dx, dy) + (shift ? 0 : high);
            if (distance >= cost || !clear(x, y)) continue;
            cost = distance;
            best = { at: { x, y }, t, score: 0 };
            bend = !shift;
          }
        }
      }
    }
    placed.push({ x: best.at.x - w / 2, y: best.at.y - high / 2, w, h: high });
    const run = slope(curve, best.t);
    const side = { x: -into.y, y: into.x };
    const base = { x: tip.x + into.x * ARROW, y: tip.y + into.y * ARROW };
    const xy = (p: Pt) => `${f(p.x)},${f(p.y)}`;
    let d = `M${xy(start)} C${xy(curve[1])} ${xy(curve[2])} ${xy(end)}`;
    if (bend) {
      // Split the cubic at t and shift its join, preserving both card tangents
      // and the direction of the small arrow printed beside the words.
      const step = (p: Pt, v: Pt, scale: number) => xy({ x: p.x + scale * v.x, y: p.y + scale * v.y });
      const { t, at } = best;
      d = `M${xy(start)} C${step(start, OUT[fromSide], reach * t)} ${step(at, run, -t / 3)} ${xy(at)}` +
        ` C${step(at, run, (1 - t) / 3)} ${step(end, into, reach * (1 - t))} ${xy(end)}`;
    }
    out.push({
      ...link,
      other,
      d,
      head: link.arrow ? `M${f(tip.x)},${f(tip.y)} L${f(base.x + side.x * WING)},${f(base.y + side.y * WING)} L${f(base.x - side.x * WING)},${f(base.y - side.y * WING)} Z` : null,
      label: { x: best.at.x, y: best.at.y, w, h: high, turn: (Math.atan2(run.y, run.x) * 180) / Math.PI },
    });
  }
  return out;
}

export interface Curve {
  d: string;
  head: string | null;
}

/**
 * A curve for each of these links, between the cards as they stand on the tree. `hub` is the claim
 * in hand, where there is one: the links leave it at separate points down its side.
 */
export function drawCurves(hub: string | undefined, links: readonly Link[], boxes: ReadonlyMap<string, Rect>,
  lanes: ReadonlyMap<string, { x0: number; x1: number }>, step: number): Map<string, Curve> {
  const out = new Map<string, Curve>();
  const xy = (p: Pt) => `${f(p.x)},${f(p.y)}`;
  const plans = links.flatMap((link) => {
    const a = boxes.get(link.from);
    const b = boxes.get(link.to);
    if (!a || !b) return [];
    // Cards that stand over one another, in one column or in two essays set one above the other.
    const column = a.x < b.x + b.w + 2 * step && b.x < a.x + a.w + 2 * step;
    const fromSide: Side = column ? "right" : centre(b).x >= centre(a).x ? "right" : "left";
    const toSide: Side = column ? "right" : fromSide === "right" ? "left" : "right";
    return [{ link, a, b, column, fromSide, toSide }];
  });
  // Where several links meet one side of the claim in hand, they are spread down that side in the
  // order of the cards at their other ends.
  const along = new Map<string, number>();
  for (const side of ["left", "right"] as const) {
    const group = plans.filter((p) => (p.link.from === hub && p.fromSide === side) || (p.link.to === hub && p.toSide === side));
    group.sort((p, q) => centre(p.link.from === hub ? p.b : p.a).y - centre(q.link.from === hub ? q.b : q.a).y);
    group.forEach((p, i) => along.set(p.link.key, group.length === 1 ? 0.5 : 0.24 + (0.52 * i) / (group.length - 1)));
  }
  // Arcs beside one column: the longest runs furthest out, so no two cross.
  const arcs = plans.filter((p) => p.column).sort((p, q) => Math.abs(centre(q.a).y - centre(q.b).y) - Math.abs(centre(p.a).y - centre(p.b).y));
  const depth = new Map(arcs.map((p, i) => [p.link.key, arcs.length - 1 - i]));
  for (const { link, a, b, column, fromSide, toSide } of plans) {
    const start = on(a, fromSide, link.from === hub ? along.get(link.key) ?? 0.5 : 0.5);
    const tip = on(b, toSide, link.to === hub ? along.get(link.key) ?? 0.5 : 0.5);
    const into = OUT[toSide];
    const end = link.arrow ? { x: tip.x + into.x * (ARROW - 1), y: tip.y + into.y * (ARROW - 1) } : tip;
    let c1: Pt;
    let c2: Pt;
    if (column) {
      const edge = Math.max(lanes.get(link.from)?.x1 ?? 0, lanes.get(link.to)?.x1 ?? 0, a.x + a.w, b.x + b.w);
      // A cubic with both handles at one x reaches three quarters of the way out to it.
      const far = edge + step * (0.6 + 0.55 * Math.min(depth.get(link.key) ?? 0, 3));
      c1 = { x: start.x + (far - start.x) / 0.75, y: start.y };
      c2 = { x: end.x + (far - end.x) / 0.75, y: end.y };
    } else {
      const reach = Math.max(step * 1.5, Math.abs(end.x - start.x) * 0.45);
      c1 = { x: start.x + OUT[fromSide].x * reach, y: start.y };
      c2 = { x: end.x + into.x * reach, y: end.y };
    }
    const side = { x: -into.y, y: into.x };
    const base = { x: tip.x + into.x * ARROW, y: tip.y + into.y * ARROW };
    out.set(link.key, {
      d: `M${xy(start)} C${xy(c1)} ${xy(c2)} ${xy(end)}`,
      head: link.arrow ? `M${f(tip.x)},${f(tip.y)} L${f(base.x + side.x * WING)},${f(base.y + side.y * WING)} L${f(base.x - side.x * WING)},${f(base.y - side.y * WING)} Z` : null,
    });
  }
  return out;
}
