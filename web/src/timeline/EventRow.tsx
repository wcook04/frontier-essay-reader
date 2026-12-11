// One dated event: its date, title and kind are always shown; its text, caveat and sources open
// on a click. The pane and the Timeline page both use it, so an event reads the same in both.

import type { ReactNode } from "react";
import type { DatedEvent } from "../api";
import { OutGlyph } from "../read/glyphs";
import { EVENT_KIND, dayShort, dayWords, host } from "../words";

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
          <ul className="ev__sources">
            {event.sources.map((source) => (
              <li key={source.url + source.locator}>
                <a className="out" href={source.url} target="_blank" rel="noopener">
                  {source.title || host(source.url)}
                  <OutGlyph />
                </a>
                {source.locator && <span>{source.locator}</span>}
              </li>
            ))}
          </ul>
          {children}
        </div>
      )}
    </article>
  );
}
