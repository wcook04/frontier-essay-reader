// The tour's pure parts: which step comes next when some cannot be shown, which element a step
// rings, where its card goes and the line between two lit things. Tested in logic.test.ts; the
// component (Tour.tsx) only measures the page and draws.

import type { Side, TourStep } from "./steps";

/**
 * The step `by` places on from `index` (1 forward, -1 back), passing over every step `skip` says
 * cannot be shown. Null when there is none in that direction: going forward that ends the tour,
 * going back it stays where it is.
 */
export function stepFrom(steps: readonly TourStep[], index: number, by: 1 | -1, skip: (step: TourStep) => boolean = () => false): number | null {
  for (let next = index + by; next >= 0 && next < steps.length; next += by) {
    if (!skip(steps[next])) return next;
  }
  return null;
}

/** The first step that can be shown, or null when none can. */
export const firstStep = (steps: readonly TourStep[], skip?: (step: TourStep) => boolean): number | null => stepFrom(steps, -1, 1, skip);

/**
 * The element a step rings: for each selector in order, the first match that is on screen, else the
 * first match that is drawn at all. `drawn` and `onScreen` are the page's measurements.
 */
export function pickTarget<T>(selectors: readonly string[], query: (selector: string) => readonly T[], drawn: (el: T) => boolean, onScreen: (el: T) => boolean): T | null {
  for (const selector of selectors) {
    const found = query(selector).filter(drawn);
    if (found.length) return found.find(onScreen) ?? found[0];
  }
  return null;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Placed {
  left: number;
  top: number;
  side: Side | "over" | "centre";
  /** How far along the card's edge its pointer sits (pixels from the card's left or top), under the middle of the thing. */
  caret: number;
  /** The card covers none of the other lit things. */
  clear: boolean;
}

const EDGE = 12;
const GAP = 16;
/** The pointer keeps this far from the card's corners. */
const CORNER = 22;

const overlap = (a: Box, b: Box) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

/**
 * Where the card goes: on the first of the step's sides with room where it covers none of `avoid`
 * (the other things the step lights), else the first with room. It is centred on the middle of its
 * thing (the part of it in the window), kept inside the window and under the top bar (`top`), with
 * its pointer under that middle. With no side free it sits inside its subject at the foot; with no
 * subject, in the middle of the window.
 */
export function placeCard(
  box: Box | null,
  card: { width: number; height: number },
  view: { width: number; height: number; top: number },
  sides: readonly Side[],
  avoid: readonly Box[] = [],
): Placed {
  const { width: w, height: h } = card;
  const within = (value: number, low: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));
  const top = view.top + EDGE;
  if (!box) return { left: Math.round((view.width - w) / 2), top: Math.round(within((view.height - h) / 2, top, view.height - h - EDGE)), side: "centre", caret: 0, clear: true };
  const right = box.left + box.width;
  const bottom = box.top + box.height;
  // The middle of the part of the thing that is in the window.
  const midX = (Math.max(box.left, 0) + Math.min(right, view.width)) / 2;
  const midY = (Math.max(box.top, view.top) + Math.min(bottom, view.height)) / 2;
  const x = within(midX - w / 2, EDGE, view.width - w - EDGE);
  const y = within(midY - h / 2, top, view.height - h - EDGE);
  const at: Record<Side, { left: number; top: number } | false> = {
    below: bottom + GAP + h <= view.height - EDGE && { left: x, top: bottom + GAP },
    above: box.top - GAP - h >= top && { left: x, top: box.top - GAP - h },
    left: box.left - GAP - w >= EDGE && { left: box.left - GAP - w, top: y },
    right: right + GAP + w <= view.width - EDGE && { left: right + GAP, top: y },
  };
  const unlit = (where: { left: number; top: number }) => !avoid.some((other) => overlap({ ...where, width: w, height: h }, other));
  // Beside its thing the card may slide up or down, to keep off another lit thing at that level.
  for (const each of ["left", "right"] as const) {
    const where = at[each];
    if (!where || unlit(where)) continue;
    const tries = avoid
      .flatMap((other) => [other.top + other.height + GAP, other.top - GAP - h])
      .filter((to) => to >= Math.max(top, box.top - h / 2) && to <= Math.min(view.height - h - EDGE, bottom - h / 2))
      .sort((a, b) => Math.abs(a - y) - Math.abs(b - y));
    const slid = tries.map((to) => ({ left: where.left, top: to })).find(unlit);
    if (slid) at[each] = slid;
  }
  const clear = (each: Side) => {
    const where = at[each];
    return !!where && unlit(where);
  };
  const free = sides.find(clear);
  const side = free ?? sides.find((each) => at[each]);
  const where = (side && at[side]) || { left: x, top: within(bottom - h - GAP, top, view.height - h - EDGE) };
  const along = side === "left" || side === "right" ? within(midY - where.top, CORNER, h - CORNER) : within(midX - where.left, CORNER, w - CORNER);
  return { left: Math.round(where.left), top: Math.round(where.top), side: side ?? "over", caret: Math.round(along), clear: !!free || !avoid.some((other) => overlap({ ...where, width: w, height: h }, other)) };
}

/**
 * The line from one lit thing to another, as an SVG path of right angles: out of the side of `from`
 * that faces `to`, across the gap between them, and into the facing side of `to`. Side by side it
 * leaves and arrives level with the middle of `from` where `to` reaches that far; one above the
 * other it runs straight down or up. Null when the two overlap or touch.
 */
export interface Link {
  d: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
  /** Where a label on the line is centred, and the length of the straight run it sits on. */
  label: { x: number; y: number; room: number };
}

export function linkPath(from: Box, to: Box): Link | null {
  const within = (value: number, low: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));
  const r = (n: number) => Math.round(n);
  const fromRight = from.left + from.width;
  const toRight = to.left + to.width;
  const fromBottom = from.top + from.height;
  const toBottom = to.top + to.height;
  const PAD = 18;
  if (fromRight + 8 <= to.left || toRight + 8 <= from.left) {
    const forward = fromRight <= to.left;
    const x0 = forward ? fromRight : from.left;
    const x1 = forward ? to.left : toRight;
    const y0 = from.top + from.height / 2;
    const y1 = within(y0, to.top + PAD, toBottom - PAD);
    const mid = (x0 + x1) / 2;
    const d = y0 === y1 ? `M${r(x0)} ${r(y0)}H${r(x1)}` : `M${r(x0)} ${r(y0)}H${r(mid)}V${r(y1)}H${r(x1)}`;
    // The label goes on the longer level run: the whole line when it is straight, else its second half.
    const run = y0 === y1 ? { x: (x0 + x1) / 2, room: Math.abs(x1 - x0) } : { x: (mid + x1) / 2, room: Math.abs(x1 - mid) };
    return { d, start: { x: r(x0), y: r(y0) }, end: { x: r(x1), y: r(y1) }, label: { x: r(run.x), y: r(y1), room: r(run.room) } };
  }
  if (fromBottom + 8 <= to.top || toBottom + 8 <= from.top) {
    const down = fromBottom <= to.top;
    const y0 = down ? fromBottom : from.top;
    const y1 = down ? to.top : toBottom;
    const x0 = from.left + from.width / 2;
    const x1 = within(x0, to.left + PAD, toRight - PAD);
    const mid = (y0 + y1) / 2;
    const d = x0 === x1 ? `M${r(x0)} ${r(y0)}V${r(y1)}` : `M${r(x0)} ${r(y0)}V${r(mid)}H${r(x1)}V${r(y1)}`;
    return { d, start: { x: r(x0), y: r(y0) }, end: { x: r(x1), y: r(y1) }, label: { x: r(x1), y: r((mid + y1) / 2), room: r(Math.abs(y1 - mid)) } };
  }
  return null;
}

/** The key a step answers to: forward, back, close, or none of the tour's. */
export function keyAction(key: string): "next" | "back" | "close" | null {
  if (key === "Escape") return "close";
  if (key === "ArrowRight" || key === "ArrowDown" || key === "PageDown") return "next";
  if (key === "ArrowLeft" || key === "ArrowUp" || key === "PageUp") return "back";
  return null;
}
