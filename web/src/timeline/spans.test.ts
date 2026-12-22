import { describe, expect, it } from "vitest";
import type { DatedEvent } from "../api";
import { isAhead, PLANNED, spansOf, spanWith } from "./spans";

const event = (id: string, start: string, planned = false) => ({ id, start, planned }) as DatedEvent;
const many = (prefix: string, start: string, count: number) => Array.from({ length: count }, (_, i) => event(`${prefix}${i}`, start));

describe("the Timeline page's groups", () => {
  const list = [
    event("later", "2027-06", true), event("next", "2027-01", true),
    event("overdue", "2026-12-15", true), ...many("dec", "2026-12-10", 40), ...many("nov", "2026-11-02", 30),
    ...many("y25-", "2025-03-01", 12), event("y22", "2022-05-01"), event("y62", "1962"),
  ];
  it("keeps what is ahead apart, the nearest first, and a passed plan among the events", () => {
    const spans = spansOf(list, "2026-12-21", { gather: true });
    expect(spans[0]).toMatchObject({ key: PLANNED, events: [{ id: "next" }, { id: "later" }] });
    expect(spanWith(spans, "overdue")).toBe("2026-12");
    expect(isAhead(event("same-month", "2026-12", true), "2026-12-21")).toBe(false);
  });
  it("cuts a crowded year by month and gathers the sparse early years", () => {
    const spans = spansOf(list, "2026-12-21", { gather: true });
    expect(spans.map((span) => span.title)).toEqual(["", "December 2026", "November 2026", "2025", "2022 and earlier"]);
    expect(spans.flatMap((span) => span.events)).toHaveLength(list.length);
  });
  it("names each year of a short list", () => {
    const spans = spansOf(list.slice(-2), "2026-12-21");
    expect(spans.map((span) => span.title)).toEqual(["2022", "1962"]);
  });
  it("groups by another date when it is given one", () => {
    const spans = spansOf([event("hearing", "2026-11-02")], "2026-12-21", { dateOf: () => "2026-12-19" });
    expect(spans[0].key).toBe("2026");
  });
});
