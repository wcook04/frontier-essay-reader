// Where everything stands in the picture of the two essays: pure functions of the corpus, so a test
// can check the drawing against the data without a browser.

import type { Comparison, Edition, EditionId, Stance } from "../api";

export interface Mark {
  sid: string;
  /** The sentence's own length, in characters. */
  chars: number;
  /** Its paragraph, counted from nought through the body and then the footnotes. */
  block: number;
  /** Its place along the essay, in units of one sentence, with the paragraph and section breaks counted in. */
  at: number;
}

export interface Strip {
  marks: Mark[];
  units: number;
  blocks: { from: number; to: number; first: number; last: number }[];
  chars: number;
}

/** The breaks between sentences, in units of one sentence line. */
export const BREAK = { paragraph: 0.9, section: 3.4 };

/** An essay as its sentences in order, each at its place, with the breaks where they really fall. */
export function strip(edition: Edition): Strip {
  const marks: Mark[] = [];
  const blocks: Strip["blocks"] = [];
  let at = 0;
  let n = 0;
  const add = (sids: readonly string[]) => {
    const from = at;
    const first = marks.length;
    for (const sid of sids) {
      const row = edition.marks.get(sid)!;
      marks.push({ sid, chars: row.end - row.start, block: n, at });
      at += 1;
    }
    blocks.push({ from, to: at - 1, first, last: marks.length - 1 });
    n += 1;
    at += BREAK.paragraph;
  };
  edition.sections.forEach((section, i) => {
    if (i) at += BREAK.section - BREAK.paragraph;
    for (const block of section.blocks) add(block.sentence_ids);
  });
  if (edition.footnotes.length) at += BREAK.section - BREAK.paragraph;
  for (const note of edition.footnotes) add(note.sentence_ids);
  return { marks, units: at - 1 - BREAK.paragraph, blocks, chars: marks.reduce((sum, mark) => sum + mark.chars, 0) };
}

/** A point's two lead sentences: the first listed, which is the one that says most on it. */
export const lead = (point: Comparison): Record<EditionId, string | undefined> => ({ amodei: point.sides.amodei[0], openai: point.sides.openai[0] });

/** The groups of points from top to bottom, by how the essays stand. */
export type Kind = "want" | "own" | "one" | "agree";
export const KINDS: readonly Kind[] = ["want", "own", "one", "agree"];
const KIND: Record<Stance, Kind> = { disagree: "want", differently: "own", amodei_only: "one", openai_only: "one", agree: "agree" };
export const kindOf = (stance: Stance): Kind => KIND[stance];

/**
 * The points in their groups, and inside a group in the order Amodei's essay comes to them, so no two
 * threads of one group cross on his side. What only OpenAI proposes follows what only he does. The sentences themselves always keep their order in
 * the text: a crossing says that the essays take two points in opposite orders.
 */
export function ordered(rows: readonly Comparison[], a: Edition, b: Edition): Comparison[] {
  const place = (essay: Edition, sid: string | undefined, goes: boolean) => (goes && sid ? essay.position.get(sid)! : Number.MAX_SAFE_INTEGER);
  const at = (row: Comparison) => {
    const [ends, goes] = [lead(row), reaches(row.stance)];
    return [KINDS.indexOf(kindOf(row.stance)), place(a, ends.amodei, goes.amodei), place(b, ends.openai, goes.openai)];
  };
  return [...rows].sort((p, q) => {
    const [x, y] = [at(p), at(q)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
}

/** The essays a point has a thread to. An essay that doesn't mention the point has none. */
export function reaches(stance: Stance): Record<EditionId, boolean> {
  return { amodei: stance !== "openai_only", openai: stance !== "amodei_only" };
}

const f = (n: number) => Math.round(n * 10) / 10;

/** A line from one point to another, leaving and arriving level. */
export function thread(x1: number, y1: number, x2: number, y2: number, bend = 0.5): string {
  const d = (x2 - x1) * bend;
  return `M${f(x1)} ${f(y1)}C${f(x1 + d)} ${f(y1)} ${f(x2 - d)} ${f(y2)} ${f(x2)} ${f(y2)}`;
}

/** One sentence as it is drawn: `y` is the middle of its line. */
export interface Line {
  sid: string;
  x: number;
  y: number;
  w: number;
}

/** Where the table's words stand, measured from the page: the row's middle and the outer end of each answer. */
export interface Row {
  id: string;
  y: number;
  amodei: number;
  openai: number;
}

export interface Sheet {
  /** Pixels for one sentence down the page, and for one character along it: the same for both essays. */
  pitch: number;
  perChar: number;
  thick: number;
  lines: Record<EditionId, Line[]>;
  at: Record<EditionId, Map<string, number>>;
  /** Where the threads leave each essay. */
  edge: Record<EditionId, number>;
  /** Each point's thread on each side; none where the essay doesn't mention the point. */
  threads: Map<string, Record<EditionId, string | null>>;
}

/** Between a sentence and the start of its thread, the short way it takes to a place of its own, and between a thread's end and the answer. */
const OFF = { line: 5, part: 30, words: 8 };
/** The most room given to threads that leave neighbouring sentences. */
const APART = 9;

/**
 * Heights for threads that leave one essay, in the order of the sentences they leave: each as near its
 * own sentence as it can be with `APART` between neighbours, and none beyond the essay's first or last line.
 */
export function parted(from: readonly number[], top: number, bottom: number, apart = APART): number[] {
  const gap = from.length > 1 ? Math.min(apart, (bottom - top) / (from.length - 1)) : 0;
  // Neighbours too close to stand apart move together, about their own middle.
  const runs: { sum: number; n: number }[] = [];
  from.forEach((y, i) => {
    runs.push({ sum: y - i * gap, n: 1 });
    while (runs.length > 1 && runs.at(-2)!.sum / runs.at(-2)!.n > runs.at(-1)!.sum / runs.at(-1)!.n) {
      const last = runs.pop()!;
      runs.at(-1)!.sum += last.sum;
      runs.at(-1)!.n += last.n;
    }
  });
  const end = bottom - (from.length - 1) * gap;
  return runs.flatMap((run) => Array(run.n).fill(Math.max(top, Math.min(end, run.sum / run.n)))).map((y, i) => y + i * gap);
}

/**
 * Both essays at one scale on the two sides of the table, OpenAI's shorter one level with the middle of
 * Amodei's so its threads spread evenly, and a thread for each point from its lead sentence to its answer.
 * Threads that leave neighbouring sentences part at once, so each can be followed. A thread is level before
 * it reaches the longest answer on its side, so none runs through another point's words.
 */
export function sheet(input: { width: number; top: number; bottom: number; rows: readonly Row[]; points: readonly Comparison[]; strips: Record<EditionId, Strip> }): Sheet {
  const { width, top, bottom, rows, points, strips } = input;
  const pitch = (bottom - top) / strips.amodei.units;
  const thick = Math.max(1.5, Math.round(pitch * 0.55 * 2) / 2);
  const reach = { amodei: Math.min(...rows.map((row) => row.amodei)), openai: Math.max(...rows.map((row) => row.openai)) };
  const longest = (side: EditionId) => Math.max(...strips[side].marks.map((mark) => mark.chars));
  // The longest sentence takes two fifths of the room beside the table.
  const perChar = (Math.min(reach.amodei, width - reach.openai) * 0.4) / Math.max(longest("amodei"), longest("openai"));
  const edge = { amodei: longest("amodei") * perChar, openai: width - longest("openai") * perChar };
  const at = {} as Sheet["at"];
  const from = { amodei: top, openai: top + (strips.amodei.units - strips.openai.units) * pitch * 0.5 };
  const lines = {} as Sheet["lines"];
  for (const side of ["amodei", "openai"] as const) {
    at[side] = new Map(strips[side].marks.map((mark) => [mark.sid, from[side] + mark.at * pitch]));
    lines[side] = strips[side].marks.map((mark) => {
      const w = mark.chars * perChar;
      return { sid: mark.sid, x: side === "amodei" ? edge.amodei - w : edge.openai, y: at[side].get(mark.sid)!, w };
    });
  }
  const threads: Sheet["threads"] = new Map();
  for (const point of points) threads.set(point.id, { amodei: null, openai: null });
  for (const side of ["amodei", "openai"] as const) {
    const sign = side === "amodei" ? 1 : -1;
    const leaving = points.flatMap((point, i) => (reaches(point.stance)[side] ? [{ id: point.id, y: at[side].get(lead(point)[side]!)!, row: rows[i] }] : []))
      .sort((a, b) => a.y - b.y || a.row.y - b.row.y);
    const places = parted(leaving.map((each) => each.y), lines[side][0].y, lines[side].at(-1)!.y);
    leaving.forEach(({ id, y, row }, i) => {
      const x = edge[side] + sign * OFF.line;
      threads.get(id)![side] = `${thread(x, y, x + sign * OFF.part, places[i])}${thread(x + sign * OFF.part, places[i], reach[side] + -sign * OFF.words, row.y).replace(/^M[^C]*/, "")}H${f(row[side] - sign * OFF.words)}`;
    });
  }
  return { pitch, perChar, thick, lines, at, edge, threads };
}

/** A line from each of these sentences, meeting at `near` on the point's row. The first leads, and runs on level to the answer. */
export function fan(drawn: Sheet, side: EditionId, sids: readonly string[], row: Row, near: number): { sid: string; lead: boolean; d: string }[] {
  const sign = side === "amodei" ? 1 : -1;
  const end = f(row[side] - sign * OFF.words);
  return sids.map((sid, i) => ({
    sid, lead: !i, d: thread(drawn.edge[side] + sign * OFF.line, drawn.at[side].get(sid)!, near, row.y, 0.55) + (i ? "" : `H${end}`),
  }));
}

/** The sentence whose line is nearest to a height. */
export function nearest(lines: readonly Line[], y: number): Line {
  return lines.reduce((best, line) => (Math.abs(line.y - y) < Math.abs(best.y - y) ? line : best));
}
