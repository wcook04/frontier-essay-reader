import { describe, expect, it } from "vitest";
import type { DatedEvent, Edition, TimelineDoc } from "../api";
import { compose, dayAfter, dayNumber, nearest, scaleOf, stack, strip, thread, ticks } from "./layout";

const event = (id: string, start: string, more: Partial<DatedEvent> = {}) => ({ id, start, end: "", planned: false, sentences: [], ...more }) as DatedEvent;
const many = (day: string, count: number) => Array.from({ length: count }, (_, i) => event(`${day}/${i}`, day));
const ESSAYS = "2026-11-30";
const scale = scaleOf("1962-10-10", "2027-08-02", ESSAYS, 1392);

/** An essay of paragraphs, each given as the lengths of its sentences. */
const essay = (name: string, sections: number[][][]): Edition => {
  const marks = new Map();
  const built = sections.map((blocks, s) => ({
    blocks: blocks.map((lengths, b) => ({
      sentence_ids: lengths.map((length, i) => {
        const sid = `${name}${s}.${b}.${i}`;
        marks.set(sid, { start: 0, end: length });
        return sid;
      }),
    })),
  }));
  return { sections: built, footnotes: [], marks } as unknown as Edition;
};

describe("the time scale", () => {
  const x = (iso: string) => scale.x(dayNumber(iso));
  it("runs one way, from the first year to the last month, with no break", () => {
    expect(scale.x(scale.from)).toBe(0);
    expect(scale.x(scale.to)).toBeCloseTo(1392);
    let before = -1;
    for (let day = scale.from; day <= scale.to; day += 1) {
      expect(scale.x(day)).toBeGreaterThan(before);
      before = scale.x(day);
    }
  });
  it("gives the three weeks since the essays the same room as the three weeks before", () => {
    expect(x("2026-12-21") - x(ESSAYS)).toBeCloseTo(x(ESSAYS) - x("2026-11-09"));
  });
  it("draws a day narrower the further it is from the essays", () => {
    const day = (iso: string) => scale.x(dayNumber(iso) + 1) - x(iso);
    expect(day("2026-11-30")).toBeGreaterThan(day("2026-12-10"));
    expect(day("2026-11-01")).toBeGreaterThan(day("2025-11-01"));
  });
  it("knows where a day, a month and a year end", () => {
    expect(dayAfter("2026-02")).toBe(dayNumber("2026-03-01"));
    expect(dayAfter("2026-12")).toBe(dayNumber("2027-01-01"));
    expect(dayAfter("2011")).toBe(dayNumber("2012-01-01"));
    expect(dayAfter("2026-12-31")).toBe(dayNumber("2027-01-01"));
  });
});

describe("the events on it", () => {
  const events = [event("old", "1962-10-10"), ...many("2025-03-01", 9), ...many("2026-11-29", 6), ...many(ESSAYS, 15), ...many("2026-12-10", 14), ...many("2026-12-11", 9),
    event("month", "2026-12"), event("weeks", "2026-06-04", { end: "2026-09-04" }), event("ahead", "2027-07-01", { planned: true })];
  it.each([[6, 2], [7, 2], [4, 1]])("draws every event once and none over another (%i pixels wide)", (w, gap) => {
    const marks = stack(events, scale, w, gap);
    expect(marks.map((mark) => mark.event.id)).toEqual(events.map((each) => each.id));
    for (const [i, a] of marks.entries()) for (const b of marks.slice(0, i)) {
      expect(a.row === b.row && a.x < b.x + w && b.x < a.x + w, `${a.event.id} covers ${b.event.id}`).toBe(false);
    }
  });
  it("keeps a mark within a column of its day and on its own side of the essays", () => {
    const w = 7;
    for (const { event: { start }, x } of stack(events, scale, w, 2)) {
      const middle = (scale.x(dayNumber(start)) + scale.x(dayAfter(start))) / 2;
      expect(Math.abs(x + w / 2 - middle)).toBeLessThanOrEqual(1.5 * 9);
      if (start < ESSAYS) expect(x + w).toBeLessThanOrEqual(scale.x(scale.essays));
      else expect(x).toBeGreaterThanOrEqual(scale.x(scale.essays));
    }
  });
  it("does not add two crowded days together", () => {
    const marks = stack(many("2026-12-10", 14).concat(many("2026-12-11", 9)), scale, 7, 2);
    expect(Math.max(...marks.map((mark) => mark.row)) + 1).toBeLessThan(16);
  });
  it("knows the whole month of an event with no day, and the whole of what ran for weeks", () => {
    const marks = new Map(stack(events, scale, 6, 2).map((mark) => [mark.event.id, mark]));
    const covers = (id: string, from: string, to: string) => {
      const over = marks.get(id)!.over!;
      expect(over.x).toBeCloseTo(scale.x(dayNumber(from)));
      expect(over.x + over.w).toBeCloseTo(scale.x(dayNumber(to)));
    };
    covers("month", "2026-12-01", "2027-01-01");
    covers("weeks", "2026-06-04", "2026-09-05");
    expect(marks.get("month")!.vague).toBe(true);
    expect(marks.get("weeks")!.vague).toBe(false);
    expect(marks.get("old")!.over).toBeUndefined();
  });
});

describe("the dates under it", () => {
  const named = ticks(scale, "2026-12-21", 8, [[840, 1060]]).filter((tick) => tick.label);
  it("names the first year, this year and the day the record stops", () => {
    expect(named.map((tick) => tick.label)).toEqual(expect.arrayContaining(["1962", "2026", "21 Dec"]));
  });
  it("keeps the names apart, and clear of the essays' own", () => {
    const at = named.map(({ x, label }) => [Math.max(0, x - label!.length * 4), Math.max(label!.length * 8, x + label!.length * 4)]).sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < at.length; i += 1) expect(at[i][0]).toBeGreaterThan(at[i - 1][1]);
    expect(at.some(([from, to]) => from < 1060 && to > 840)).toBe(false);
  });
});

describe("the whole picture", () => {
  const amodei = essay("a", [[[100, 50], [80]], [[200]]]);
  const openai = essay("o", [[[100]]]);
  const doc = { as_of: "2026-12-21", essays: { amodei: ESSAYS, openai: ESSAYS }, events: [event("e", "2024-05-01"), event("f", "2026-12-02")] } as unknown as TimelineDoc;
  it("draws both essays in order and at one scale", () => {
    expect(strip(amodei).strokes.map((stroke) => stroke.at)).toEqual([0, 1, 2.9, 7.3]);
    const { strokes } = compose(doc, amodei, openai, 1392, 16);
    const h = Object.fromEntries(strokes.map((stroke) => [stroke.sid, stroke.h]));
    expect(h["o0.0.0"]).toBeCloseTo(h["a0.0.0"]);
    expect(h["a1.0.0"]).toBeCloseTo(2 * h["a0.0.0"]);
    expect(strokes.map((stroke) => stroke.x)).toEqual([...strokes.map((stroke) => stroke.x)].sort((a, b) => a - b));
  });
  it.each([342, 1000, 1392, 1720])("keeps every mark inside a window %i wide, and the essays over their day", (width) => {
    const drawing = compose(doc, amodei, openai, width, 16);
    for (const { x, y, w, h } of drawing.byId.values()) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(width + 1);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y + h).toBeLessThanOrEqual(drawing.axis);
    }
    const [first, last] = [drawing.strokes[0], drawing.strokes.at(-1)!];
    if (!drawing.narrow) expect(Math.abs((first.x + last.x + last.w) / 2 - drawing.line)).toBeLessThan(width * 0.04);
  });
});

it("finds the nearest mark, and none beyond reach", () => {
  const boxes = [{ x: 0, y: 0, w: 6, h: 3 }, { x: 20, y: 0, w: 6, h: 3 }];
  expect(nearest(boxes, 15, 1, 40)).toBe(boxes[1]);
  expect(nearest(boxes, 200, 1, 40)).toBeUndefined();
});

it("runs a thread to its event, higher the further it goes", () => {
  const level = (d: string) => Number(d.match(/C\S+ (\S+)/)![1]);
  expect(thread(0, 10, 100, 60, 400)).toMatch(/^M0 10C.* 100 60$/);
  expect(level(thread(0, 10, 400, 60, 400))).toBeLessThan(level(thread(0, 10, 50, 60, 400)));
});
