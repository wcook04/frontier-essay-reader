// The Timeline page's list, cut into the groups it is folded into: what is still planned, then the
// months of a crowded year and the other years whole, newest first.

import type { DatedEvent } from "../api";
import { dayKey, MONTHS } from "../words";

export interface Span {
  /** "planned", "2026-12" or "2025". */
  key: string;
  title: string;
  events: DatedEvent[];
}

/** A year with more events than this is folded by month. */
const CROWDED = 60;

export const PLANNED = "planned";

/** Announced for a day after the research stops. A plan whose day has passed stays among the events. */
export const isAhead = (event: DatedEvent, asOf: string) => event.planned && dayKey(event.start) > dayKey(asOf);

/** From here back, the years with few events share one group. */
const FEW = 10;

interface Options {
  /** The date an event is listed under. */
  dateOf?: (event: DatedEvent) => string;
  /** Put the sparse early years together. */
  gather?: boolean;
}

/** `events` newest first. */
export function spansOf(events: DatedEvent[], asOf: string, { dateOf = (event) => event.start, gather = false }: Options = {}): Span[] {
  const ahead = events.filter((event) => isAhead(event, asOf) && dateOf(event) === event.start);
  const rest = events.filter((event) => !ahead.includes(event));
  const years = new Map<string, DatedEvent[]>();
  for (const event of rest) {
    const year = dateOf(event).slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), event]);
  }
  const spans: Span[] = [];
  // The next planned date first, because that is the one a reader is waiting for.
  if (ahead.length) spans.push({ key: PLANNED, title: "", events: [...ahead].reverse() });
  const list = [...years];
  let cut = list.length;
  while (gather && cut > 0 && list[cut - 1][1].length < FEW) cut -= 1;
  if (list.length - cut < 2) cut = list.length;
  for (const [year, inYear] of list.slice(0, cut)) {
    if (inYear.length <= CROWDED) {
      spans.push({ key: year, title: year, events: inYear });
      continue;
    }
    for (const event of inYear) {
      const month = dateOf(event).slice(5, 7);
      const key = month ? `${year}-${month}` : year;
      const last = spans[spans.length - 1];
      if (last?.key === key) last.events.push(event);
      else spans.push({ key, title: month ? `${MONTHS[Number(month) - 1]} ${year}` : `${year}, no month recorded`, events: [event] });
    }
  }
  if (cut < list.length) {
    const year = list[cut][0];
    spans.push({ key: `to-${year}`, title: `${year} and earlier`, events: list.slice(cut).flatMap(([, inYear]) => inYear) });
  }
  return spans;
}

/** The group an event is in. */
export const spanWith = (spans: Span[], id: string | undefined) => spans.find((span) => span.events.some((event) => event.id === id))?.key;
