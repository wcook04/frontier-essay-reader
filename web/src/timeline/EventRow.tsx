// One dated event: its date, title and kind are always shown; its text, caveat and sources open
// on a click. The pane and the Timeline page both use it, so an event reads the same in both.

import type { ReactNode } from "react";
import type { DatedEvent } from "../api";
import { OutGlyph } from "../read/glyphs";
import { useTimeline } from "../corpus";
import { href } from "../router";
import { COMPARISON, EVIDENCE, EVENT_KIND, dayShort, dayWords, host } from "../words";

interface Props {
  event: DatedEvent;
  open: boolean;
  onOpen(): void;
  /** Leave the year out of the date: the row sits under a year heading. */
  underYear?: boolean;
  id?: string;
  /** Shown beside the head whether or not the row is open, for example where the event bears on the essay. */
  aside?: ReactNode;
  /** Shown last in the open row. */
  children?: ReactNode;
}

/** "19 Sep" or "Sep–Nov", for the head of a row. */
function span(event: DatedEvent, underYear: boolean): string {
  const from = dayShort(event.start, !underYear);
  if (!event.end || event.end === event.start) return from;
  const sameYear = event.end.slice(0, 4) === event.start.slice(0, 4);
  // A zero-width space after the dash lets a range take two lines in a narrow date column.
  return `${from}–\u200b${dayShort(event.end, !sameYear)}`;
}

export function EventRow({ event, open, onOpen, underYear = false, id, aside, children }: Props) {
  const range = event.end && event.end !== event.start ? `${dayWords(event.start)} to ${dayWords(event.end)}` : dayWords(event.start);
  return (
    <article id={id} className="ev" data-open={open ? "" : undefined} data-planned={event.planned ? "" : undefined}>
      <div className="ev__line">
        <button type="button" className="ev__head" aria-expanded={open} onClick={onOpen}>
          <span className="ev__date num">{span(event, underYear)}</span>
          <span className="ev__title">{event.title}</span>
          <span className="ev__kind">{event.planned ? "Planned" : EVENT_KIND[event.kind]}</span>
        </button>
        {aside}
      </div>
      {open && (
        <div className="ev__body">
          <p className="ev__text">{event.text}</p>
          {event.limit && (
            <p className="ev__limit">
              <strong>Caveat.</strong> {event.limit}
            </p>
          )}
          <p className="ev__when">
            <span>{range}</span>
            {event.actor && <span>{event.actor}</span>}
            {event.public && <span>On the public record from {dayWords(event.public)}</span>}
          </p>
          <EventSources event={event} />
          <EventComparisons event={event} />
          {children}
        </div>
      )}
    </article>
  );
}

function EventComparisons({ event }: { event: DatedEvent }) {
  const points = useTimeline()?.compared_in[event.id];
  if (!points?.length) return null;
  return (
    <div className="ev__comparisons">
      <strong>{COMPARISON.usedIn}</strong>
      {points.map(({ id, title }) =>
        <a className="comparison-link" key={id} href={href({ view: "compare", row: id })}>{title}</a>)}
    </div>
  );
}

/** Keep every page or clip, but name a document only once per event. */
function EventSources({ event }: { event: DatedEvent }) {
  const ids = useTimeline()?.source_ids[event.id];
  const groups = new Map<string, DatedEvent["sources"]>();
  event.sources.forEach((source, index) => {
    const key = ids?.[index] ?? source.url;
    const group = groups.get(key) ?? [];
    group.push(source);
    groups.set(key, group);
  });
  return (
    <ul className="ev__sources">
      {[...groups].map(([id, entries]) => {
        const first = entries[0];
        const title = first.title || host(first.url);
        return (
          <li key={id}>
            {entries.length === 1 ? (
              <>
                <a className="out" href={first.url} target="_blank" rel="noopener">{title} <OutGlyph /></a>
                {first.locator && <span>{first.locator}</span>}
              </>
            ) : (
              <>
                <strong>{title}</strong>
                {entries.map((source, index) => (
                  <a className="out ev__passage" key={index} href={source.url} target="_blank" rel="noopener">
                    {source.locator || source.title || EVIDENCE.linked}{"\u00a0"}<OutGlyph />
                  </a>
                ))}
              </>
            )}
            {ids && <a href={href({ view: "sources", source: id })}>{EVIDENCE.open}</a>}
          </li>
        );
      })}
    </ul>
  );
}
