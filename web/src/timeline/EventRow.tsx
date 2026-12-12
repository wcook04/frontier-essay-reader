// One dated event: its date, title and kind are always shown; its text, caveat and sources open
// on a click. The pane and the Timeline page both use it, so an event reads the same in both.

import type { ReactNode } from "react";
import type { DatedEvent, EventPoint } from "../api";
import { OutGlyph } from "../read/glyphs";
import { useTimeline } from "../corpus";
import { href } from "../router";
import { COMPARISON, EVIDENCE, EVENT_KIND, TIMELINE, dayShort, dayWords, host } from "../words";

interface Props {
  event: DatedEvent;
  /** Only within the timeline for a particular sentence. */
  contextual?: boolean;
  point?: EventPoint;
  pair?: string;
  /** A one-based address in the original list, before grouping by document. */
  passage?: number;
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

export function EventRow({ event, contextual, point, pair, passage, open, onOpen, underYear = false, id, aside, children }: Props) {
  const range = event.end && event.end !== event.start ? `${dayWords(event.start)} to ${dayWords(event.end)}` : dayWords(event.start);
  return (
    <article id={id} className="ev" data-open={open ? "" : undefined} data-planned={event.planned ? "" : undefined}>
      <div className="ev__line">
        <button type="button" className="ev__head" aria-expanded={open} onClick={onOpen}>
          <span className="ev__date num">{span(event, underYear)}</span>
          <span className="ev__title">
            {contextual && <span className="ev__whose">{TIMELINE.related} · </span>}{event.title}
          </span>
          <span className="ev__kind">{event.planned ? "Planned" : EVENT_KIND[event.kind]}</span>
        </button>
        {aside}
      </div>
      {open && (
        <div className="ev__body">
          {contextual && <p className="ev__limit">{TIMELINE.contextNote}</p>}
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
          <EventSources event={event} point={point} pair={pair} passage={passage} />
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
function EventSources({ event, point, pair, passage }: Pick<Props, "event" | "point" | "pair" | "passage">) {
  const timeline = useTimeline();
  const ids = timeline?.source_ids[event.id];
  const cited = point?.citations ?? [];
  const positions = new Set(cited.map((item) => item.source_index));
  const groups = new Map<string, DatedEvent["sources"]>();
  event.sources.forEach((source, index) => {
    if (positions.has(index)) return;
    const key = ids?.[index] ?? source.url;
    const group = groups.get(key) ?? [];
    group.push(source);
    groups.set(key, group);
  });
  if (!cited.length) return <SourceGroups groups={groups} indexed={!!ids} />;
  // Put the chosen account first. Different passages of the same document
  // may support different statements, even when both links use the same URL.
  const chosen = (index: number) => index + 1 === passage;
  const entries = [...cited].sort((a, b) =>
    Number(chosen(b.source_index)) - Number(chosen(a.source_index)) || a.source_date.localeCompare(b.source_date));
  return (
    <section className="ev__cited">
      <strong>{TIMELINE.cited}</strong>
      <ul className="ev__sources">
        {entries.map(({ edition, source_index: index, source_date: dated, text, pair_ids }) => {
          const source = event.sources[index];
          const id = ids?.[index];
          return (
            <li key={edition + index} data-chosen={chosen(index) ? "" : undefined}>
              <p>{text}</p>
              {dated && dated !== event.start && <span>{COMPARISON.dated(dayWords(dated))}</span>}
              <a className="out" href={source.url} target="_blank" rel="noopener">
                {source.title || host(source.url)}{source.locator && ` · ${source.locator}`} <OutGlyph />
              </a>
              {id && <a href={href({ view: "sources", source: id, event: event.id, ref: index + 1, row: point?.id, pair })}>{EVIDENCE.open}</a>}
              {timeline && pair_ids?.filter((link) => !pair || link === pair).map((link) => (
                <a className="comparison-link" key={link} href={href({ view: "compare", row: point?.id, pair: link })}>
                  {EVIDENCE.compareLink(timeline.pair_labels[link])}
                </a>
              ))}
            </li>
          );
        })}
      </ul>
      {groups.size > 0 && (
        <details>
          <summary>{TIMELINE.other(event.sources.length - positions.size)}</summary>
          <SourceGroups groups={groups} indexed={!!ids} />
        </details>
      )}
    </section>
  );
}

function SourceGroups({ groups, indexed }: { groups: Map<string, DatedEvent["sources"]>; indexed: boolean }) {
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
            {indexed && <a href={href({
              view: "sources", source: id,
              page: entries.length === 1 ? first.pdf_page : undefined,
              second: entries.length === 1 ? first.clip?.start : undefined,
            })}>{EVIDENCE.open}</a>}
          </li>
        );
      })}
    </ul>
  );
}
