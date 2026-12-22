// Where everything stands in the Timeline page's picture: pure functions of the events and the
// essays, so a test can check the drawing against the data without a browser.
//
// Time runs left to right from the day both essays were published. A day next to that day is drawn
// far wider than a day years away: the distance is the logarithm of the days between, the same on
// both sides, so three weeks before and three weeks after take the same room. There is no break in it.

import type { DatedEvent, Edition, EditionId, TimelineDoc } from "../api";
import { MONTHS, TIME_PICTURE, dayKey, dayShort } from "../words";

/** Days since 1 January 1970. A month or a year stands for its first day. */
export function dayNumber(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year, (month || 1) - 1, day || 1) / 864e5;
}

/** The first day after the day, month or year that is named. */
export function dayAfter(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  if (!month) return Date.UTC(year + 1, 0, 1) / 864e5;
  return day ? dayNumber(iso) + 1 : Date.UTC(year, month, 1) / 864e5;
}

/** How soon the scale starts to close up, in days from the essays. */
const NEAR = 4;
const bend = (days: number) => Math.sign(days) * Math.log(1 + Math.abs(days) / NEAR);

export interface Scale {
  /** The place of a moment, in days since 1970. */
  x(day: number): number;
  from: number;
  to: number;
  essays: number;
}

/** From the start of `first`'s year to the end of the month of `last`, across `width`. */
export function scaleOf(first: string, last: string, essays: string, width: number): Scale {
  const origin = dayNumber(essays);
  const from = dayNumber(first.slice(0, 4));
  const to = dayAfter(last.slice(0, 7));
  const [lo, hi] = [bend(from - origin), bend(to - origin)];
  return { x: (day) => ((bend(day - origin) - lo) / (hi - lo)) * width, from, to, essays: origin };
}

export interface Mark {
  event: DatedEvent;
  x: number;
  /** Nought stands on the time line. */
  row: number;
  /** Only a month or a year is recorded, with no day. */
  vague: boolean;
  /** The whole time it covers, where that is more than one day. */
  over?: { x: number; w: number };
}

/** A column takes this many marks more than the one beside it before a mark moves over. */
const SPILL = 3;

/**
 * Every event is one mark at its own date, on top of the ones it would otherwise cover. What ran for
 * weeks stands at its first day, and what has only a month or a year stands in the middle of it. The
 * marks stand in columns one mark wide, counted from the essays' day. Where two crowded days share a column, some
 * marks stand in the next one, so no column says more happened on a day than did: a mark is never
 * further than one column from its date, and never on the wrong side of the essays.
 */
export function stack(events: readonly DatedEvent[], scale: Scale, width: number, gap: number): Mark[] {
  const step = width + gap;
  const line = scale.x(scale.essays);
  const heights = new Map<number, number>();
  const height = (column: number) => heights.get(column) ?? 0;
  return events.map((event) => {
    const vague = event.start.length < 10;
    const [from, day] = [scale.x(dayNumber(event.start)), scale.x(dayAfter(event.start))];
    const to = event.end && event.end !== event.start ? scale.x(dayAfter(event.end)) : day;
    const at = ((from + day) / 2 - line) / step;
    let column = Math.floor(at);
    const beside = at - column < 0.5 ? column - 1 : column + 1;
    const sameSide = Math.sign(beside + 0.5) === Math.sign(column + 0.5);
    if (sameSide && height(beside) + SPILL <= height(column)) column = beside;
    const row = height(column);
    heights.set(column, row + 1);
    return { event, vague, row, x: Math.max(0, line + column * step + gap / 2), over: vague || to > day ? { x: from, w: to - from } : undefined };
  });
}

export interface Tick {
  x: number;
  label?: string;
  /** A year, a month or a day. */
  size: 0 | 1 | 2;
}

/**
 * The time line's own marks: every year, then every month of the essays' year, then every day of the
 * weeks around them. They close up towards the left, which is how the change of scale shows. Names
 * go to the years and months first, wherever there is room for `em` pixels a letter.
 */
export function ticks(scale: Scale, asOf: string, em: number, taken: readonly [number, number][]): Tick[] {
  const near = new Date(scale.essays * 864e5);
  const [year, month] = [near.getUTCFullYear(), near.getUTCMonth()];
  const day = (y: number, m = 0, d = 1) => Date.UTC(y, m, d) / 864e5;
  const out: (Tick & { rank: number })[] = [];
  const last = new Date(scale.to * 864e5).getUTCFullYear();
  const first = new Date(scale.from * 864e5).getUTCFullYear();
  const add = (at: number, label: string, size: Tick["size"], rank: number) => {
    if (at >= scale.from && at <= scale.to && at !== scale.essays) out.push({ x: scale.x(at), label, size, rank });
  };
  // Far from the essays the years stand closer than a mark can show, so only the tens are drawn.
  for (let y = first; y <= last; y += 1)
    if (y === first || y % 10 === 0 || scale.x(day(y + 1)) - scale.x(day(y)) > 3)
      add(day(y), String(y), 0, y === first || (y >= year - 2 && y <= year) ? 1 : y % 10 === 0 ? 2 : y > year || y < year - 6 ? 9 : 3);
  for (let m = 1; m < 12; m += 1) add(day(year, m), MONTHS[m].slice(0, 3), 1, m % 3 === 0 ? 4 : 5);
  const end = dayNumber(asOf);
  for (let d = day(year, month); d <= end; d += 1) {
    const date = new Date(d * 864e5);
    if (date.getUTCDate() === 1) continue;
    const week = Math.abs(d - scale.essays) % 7 === 0;
    if (!week && d !== end && Math.abs(scale.x(d + 1) - scale.x(d)) < 3) continue;
    add(d, `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()].slice(0, 3)}`, 2, d === end ? 0 : week ? 6 : 9);
  }
  const used: [number, number][] = [...taken];
  const named = new Set<Tick>();
  for (const tick of [...out].sort((a, b) => a.rank - b.rank || b.x - a.x)) {
    if (tick.rank > 6) continue;
    const half = (tick.label!.length * em) / 2;
    const [from, to] = [Math.max(0, tick.x - half), Math.max(2 * half, tick.x + half)];
    if (used.some(([a, b]) => from < b + 1.6 * em && a < to + 1.6 * em)) continue;
    used.push([from, to]);
    named.add(tick);
  }
  return out.map((tick) => ({ x: tick.x, size: tick.size, label: named.has(tick) ? tick.label : undefined }));
}

export interface Stroke {
  sid: string;
  /** The sentence's own length, in characters. */
  chars: number;
  /** Its place along the essay, in units of one sentence, with the breaks between paragraphs and sections counted in. */
  at: number;
}

/** The breaks between sentences, in units of one sentence. */
const BREAK = { paragraph: 0.9, section: 3.4 };

/** An essay as its sentences in order, each at its place, with the breaks where they really fall. */
export function strip(edition: Pick<Edition, "sections" | "footnotes" | "marks">): { strokes: Stroke[]; units: number } {
  const strokes: Stroke[] = [];
  let at = 0;
  const add = (sids: readonly string[]) => {
    for (const sid of sids) {
      const row = edition.marks.get(sid)!;
      strokes.push({ sid, chars: row.end - row.start, at });
      at += 1;
    }
    at += BREAK.paragraph;
  };
  edition.sections.forEach((section, i) => {
    if (i) at += BREAK.section - BREAK.paragraph;
    section.blocks.forEach((block) => add(block.sentence_ids));
  });
  if (edition.footnotes.length) at += BREAK.section - BREAK.paragraph;
  edition.footnotes.forEach((note) => add(note.sentence_ids));
  return { strokes, units: at - BREAK.paragraph };
}

const f = (n: number) => Math.round(n * 10) / 10;

/**
 * A thread that leaves a sentence and arrives at an event upright. The further it has to go, the
 * higher it runs, so the threads of one sentence or one event nest inside each other and each can be
 * followed; `room` is the longest one can be.
 */
export function thread(x1: number, y1: number, x2: number, y2: number, room: number): string {
  const level = y1 + (y2 - y1) * (0.92 - 0.72 * Math.sqrt(Math.min(1, Math.abs(x2 - x1) / room)));
  return `M${f(x1)} ${f(y1)}C${f(x1)} ${f(level)} ${f(x2)} ${f(level)} ${f(x2)} ${f(y2)}`;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The nearest of a list to a point, no further than `reach`. */
export function nearest<T extends Box>(items: readonly T[], x: number, y: number, reach: number): T | undefined {
  let best: T | undefined;
  let least = reach;
  for (const item of items) {
    const far = Math.hypot(Math.max(item.x - x, 0, x - item.x - item.w), Math.max(item.y - y, 0, y - item.y - item.h));
    if (far < least) [best, least] = [item, far];
  }
  return best;
}

export interface Drawing {
  narrow: boolean;
  width: number;
  height: number;
  strokes: (Box & { sid: string })[];
  marks: (Box & Pick<Mark, "event" | "vague" | "over">)[];
  /** Every stroke by its sentence and every mark by its event. */
  byId: Map<string, Box>;
  /** Under the sentences. */
  ground: number;
  /** The time line. */
  axis: number;
  /** The day of the essays, and the day the record stops. */
  line: number;
  today: number;
  ticks: Tick[];
  dates: { x: number; label: string; main?: boolean; end?: "start" | "end" }[];
  who: Record<EditionId, { left?: number; right?: number; top: number }>;
  count: { left: number; top: number };
  /** The width left of the essays, where whatever is in hand is named. */
  say: number;
}

/** The gap between the two essays, in units of one sentence. */
const BETWEEN = 7;

/** The whole picture for a window: `rem` is the page's type size, in pixels. */
export function compose(doc: TimelineDoc, amodei: Edition, openai: Edition, width: number, rem: number): Drawing {
  const narrow = width < 58 * rem;
  const last = doc.events.reduce((max, event) => (dayKey(event.start) > dayKey(max) ? event.start : max), doc.as_of);
  const first = doc.events.reduce((min, event) => (dayKey(event.start) < dayKey(min) ? event.start : min), doc.as_of);
  const scale = scaleOf(first, last, doc.essays.amodei, width);
  const line = Math.round(scale.x(scale.essays));

  // Both essays at one scale, along and up, on one line whose middle is the day they were published.
  const essays = { amodei: strip(amodei), openai: strip(openai) };
  const units = essays.amodei.units + BETWEEN + essays.openai.units;
  const span = narrow ? width : 2 * Math.min(line, width - line);
  const from = narrow ? 0 : line - span / 2;
  const pitch = span / units;
  const tall = (narrow ? 2.1 : 2.75) * rem;
  const longest = Math.max(...[...essays.amodei.strokes, ...essays.openai.strokes].map((stroke) => stroke.chars));
  const ground = Math.round(1.5 * rem + tall);
  const thick = Math.max(1, Math.round(pitch * 0.68 * 2) / 2);
  const strokes = (["amodei", "openai"] as const).flatMap((side) =>
    essays[side].strokes.map(({ sid, chars, at }) => {
      const h = Math.max(2, (chars / longest) * tall);
      return { sid, x: Math.round((from + ((side === "openai" ? essays.amodei.units + BETWEEN : 0) + at) * pitch) * 2) / 2, y: ground - h, w: thick, h };
    }));

  const step = narrow ? 4 : Math.round(0.3 * rem);
  const mark = { w: narrow ? 4 : Math.round(0.4 * rem), h: step - 2 };
  const stacked = stack(doc.events, scale, mark.w, narrow ? 1 : 2);
  const rows = Math.max(...stacked.map((each) => each.row)) + 1;
  const stacks = ground + Math.round((narrow ? 1.6 : 2.6) * rem) + rows * step;
  const say = from - 2 * rem;
  // Room above the first decades for the words, which take more lines where they have less width.
  const tight = say < 24 * rem;
  const axis = narrow ? stacks : Math.max(stacks, Math.round((tight ? 14.6 : 11.9) * rem));
  const marks = stacked.map(({ row, ...each }) => ({ ...each, w: mark.w, h: mark.h, y: axis - (row + 1) * step }));

  const em = 0.5 * rem;
  const main = narrow ? dayShort(doc.essays.amodei, true) : TIME_PICTURE.day(doc.essays.amodei);
  const half = (main.length * em) / 2;
  const end = TIME_PICTURE.ahead;
  const marked = ticks(scale, doc.as_of, em, [[line - half, line + half], [width - end.length * em, width]]);
  return {
    narrow, width, strokes, marks, ground, axis, line,
    height: axis + Math.round((narrow ? 4.6 : 1.9) * rem),
    byId: new Map<string, Box>([...strokes.map((each) => [each.sid, each] as const), ...marks.map((each) => [each.event.id, each] as const)]),
    today: scale.x(dayAfter(doc.as_of)),
    ticks: marked,
    dates: [
      ...marked.filter((tick) => tick.label).map((tick) => ({ x: tick.x, label: tick.label!, end: tick.x < 2 * em ? "start" as const : undefined })),
      { x: line, label: main, main: true },
      { x: width, label: end, end: "end" as const },
    ],
    who: { amodei: { left: from, top: 0 }, openai: { right: 0, top: 0 } },
    // On a phone there is no empty time to write in, so this goes under the dates. In a small window
    // it stands clear of the first tall columns.
    count: { left: 0, top: axis + Math.round((narrow ? 1.9 : tight ? -6.5 : -5) * rem) },
    say,
  };
}
