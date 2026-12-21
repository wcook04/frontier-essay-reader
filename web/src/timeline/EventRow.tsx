// One dated event: its date, title and kind are always shown; its text, caveat and sources open
// on a click. The pane and the Timeline page both use it, so an event reads the same in both.

import type { ReactNode } from "react";
import type { DatedEvent, EventPoint, Followup, TimelineDoc } from "../api";
import { OutGlyph } from "../read/glyphs";
import { Disclosure } from "../compare/Disclosure";
import { useCorpus, useTimeline } from "../corpus";
import { href } from "../router";
import { COMPARISON, EVIDENCE, EVENT_KIND, TIMELINE, dayShort, dayWords, host, passageUrl } from "../words";

interface Props {
  event: DatedEvent;
  /** Only within the timeline for a particular sentence. */
  contextual?: boolean;
  sentence?: string;
  followup?: Followup;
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

/** The same event can have a different bearing on two sentences. Keep its date and sources on the row. */
export function SentenceReading({ doc, sentence, events, onJump }: {
  doc: TimelineDoc; sentence: string; events: DatedEvent[]; onJump(id: string): void;
}) {
  const note = doc.sentence_readings?.[sentence];
  const event = note && events.find((row) => row.id === note.event_id);
  if (!note || !event) return null;
  return (
    <div className="ev__quote stl__reading">
      <div className="stl__lead">
        <h3>{event.planned ? TIMELINE.targetDate(span(event, false)) : TIMELINE.reading(span(event, false))}</h3>
        <button type="button" className="textlink" onClick={() => onJump(event.id)} title={event.title}>
          {TIMELINE.seeEvent}<span aria-hidden="true"> ↓</span>
        </button>
      </div>
      <p>{note.text}</p>
    </div>
  );
}

export function EventRow({ event, contextual, sentence, followup, point, pair, passage, open, onOpen, underYear = false, id, aside, children }: Props) {
  const range = event.end && event.end !== event.start ? `${dayWords(event.start)} to ${dayWords(event.end)}` : dayWords(event.start);
  return (
    <article id={id} className="ev" data-open={open ? "" : undefined} data-planned={event.planned ? "" : undefined}>
      <div className="ev__line">
        <button type="button" className="ev__head" aria-expanded={open} onClick={onOpen}>
          <span className="ev__date num">{followup ? dayShort(followup.date, !underYear) : span(event, underYear)}</span>
          <span className="ev__title">
            {contextual && <span className="ev__whose">{TIMELINE.related}: </span>}{followup?.title ?? event.title}
          </span>
          <span className="ev__kind">{event.planned ? TIMELINE.planned : EVENT_KIND[event.kind]}</span>
        </button>
        {aside}
      </div>
      {open && (
        <div className="ev__body">
          {sentence && <Connection event={event} sentence={sentence} contextual={contextual} />}
          {followup ? (
            <LaterReading event={event} note={followup} sentence={sentence} range={range} />
          ) : (
            <>
              <p className="ev__text">{event.text}</p>
              {event.limit && (
                <p className="ev__limit">
                  <strong>Caveat.</strong> {event.limit}
                </p>
              )}
              <p className="ev__when">
                <span>{range}</span>
                {event.actor && <span>{event.actor}</span>}
                {event.public && event.public !== event.start && <span>{TIMELINE.publicFrom(dayWords(event.public))}</span>}
              </p>
              <EventSources event={event} point={point} pair={pair} passage={passage} />
              <LaterLink event={event} sentence={sentence} />
              <EventComparisons event={event} />
              {children}
            </>
          )}
        </div>
      )}
    </article>
  );
}

function Connection({ event, sentence, contextual }: { event: DatedEvent; sentence: string; contextual?: boolean }) {
  const note = useTimeline()?.event_readings?.[event.id]?.[sentence];
  if (!note) return contextual ? <p className="ev__limit">{TIMELINE.contextNote}</p> : null;
  return <p className="ev__connection"><strong>{contextual ? TIMELINE.related : TIMELINE.bearing}.</strong> {note}</p>;
}

function LaterLink({ event, sentence }: Pick<Props, "event" | "sentence">) {
  const note = useTimeline()?.followups?.[event.id];
  return note ? (
    <p className="ev__more">
      <a href={href({ view: "timeline", later: true, event: event.id, sentence })}>
        {TIMELINE.laterLink(dayWords(note.date), note.title)}
      </a>
    </p>
  ) : null;
}

function LaterReading({ event, note, sentence, range }: Pick<Props, "event" | "sentence"> & { note: Followup; range: string }) {
  const corpus = useCorpus();
  const sid = sentence ?? note.sentence_id;
  const side = sid && corpus.editionOf(sid);
  return (
    <>
      <p className="ev__text">{note.text}</p>
      {sid && side && (
        <p className="ev__quote">
          <a href={href({ view: "read", edition: side, sentence: sid, pane: "timeline", event: event.id })}>
            {corpus.short(side)}: “{corpus.editions[side].text(sid)}”<span aria-hidden="true"> →</span>
          </a>
        </p>
      )}
      <EventSources event={event} followup={note} />
      <SharedPassages event={event} note={note} />
      <p className="ev__more">
        <a href={href({ view: "timeline", event: event.id, sentence })}>
          {TIMELINE.eventOn(event.planned ? TIMELINE.target : TIMELINE.event, range, event.title)}
        </a>
      </p>
    </>
  );
}

/** A shared document can contain unrelated findings. Match on the passage
 * itself before linking a reading to a specific pair of claims. */
function SharedPassages({ event, note }: { event: DatedEvent; note: Followup }) {
  const timeline = useTimeline();
  const links = new Map<string, string>();
  for (const point of timeline?.compared_in[event.id] ?? []) {
    for (const item of point.citations) {
      if (!note.source_indices.includes(item.source_index)) continue;
      for (const pair of item.pair_ids) links.set(pair, point.id);
    }
  }
  if (!timeline || !links.size) return null;
  return (
    <div className="ev__comparisons">
      <strong>{TIMELINE.samePassage}</strong>
      {[...links].map(([pair, row]) => {
        const label = timeline.pair_labels[pair];
        return (
          <span className="ev__pair" key={pair}>
            <a className="comparison-link" href={href({ view: "compare", row, pair })}>{EVIDENCE.compareLink(label)}</a>
            <a className="comparison-link" href={href({ view: "map", row, pair })} aria-label={TIMELINE.mapTitle(label)}>{TIMELINE.mapLink}</a>
          </span>
        );
      })}
    </div>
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
function EventSources({ event, point, pair, passage, followup }: Pick<Props, "event" | "point" | "pair" | "passage" | "followup">) {
  const timeline = useTimeline();
  const ids = timeline?.source_ids[event.id];
  const cited = point?.citations ?? [];
  const positions = new Set(cited.map((item) => item.source_index));
  const groups = new Map<string, SourceGroup>();
  const indices = followup?.source_indices ?? event.sources.map((_, i) => i);
  for (const index of indices) {
    if (positions.has(index)) continue;
    const source = event.sources[index];
    const id = ids?.[index];
    const date = timeline?.source_dates?.[event.id]?.[index];
    const key = JSON.stringify([id ?? source.url, date, source.revised_on]);
    const group = groups.get(key) ?? { id, date, entries: [] };
    group.entries.push(source);
    groups.set(key, group);
  }
  if (!cited.length) return <SourceGroups groups={groups} />;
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
              <span className="ev__src">
                <a className="out" href={passageUrl(id, source.url, source.locator)} target="_blank" rel="noopener">
                  {source.title || host(source.url)}<OutGlyph />
                </a>
                {source.locator && <>{" "}{source.locator}</>}
              </span>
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
        <Disclosure className="ev__others" label={TIMELINE.other(event.sources.length - positions.size)}>
          <SourceGroups groups={groups} />
        </Disclosure>
      )}
    </section>
  );
}

interface SourceGroup {
  id?: string;
  date?: string;
  entries: DatedEvent["sources"];
}

function SourceGroups({ groups }: { groups: Map<string, SourceGroup> }) {
  return (
    <ul className="ev__sources">
      {[...groups].map(([key, { id, date, entries }]) => {
        const first = entries[0];
        const title = first.title || host(first.url);
        return (
          <li key={key}>
            {date && <span className="num">{first.revised_on ? TIMELINE.revised(dayWords(date)) : dayWords(date)}</span>}
            {entries.length === 1 ? (
              <>
                <a className="out" href={passageUrl(id, first.url, first.locator)} target="_blank" rel="noopener">{title} <OutGlyph /></a>
                {first.locator && <span>{first.locator}</span>}
              </>
            ) : (
              <>
                <strong>{title}</strong>
                {entries.map((source, index) => (
                  <a className="out ev__passage" key={index} href={passageUrl(id, source.url, source.locator)} target="_blank" rel="noopener">
                    {source.locator || source.title || EVIDENCE.linked}{"\u00a0"}<OutGlyph />
                  </a>
                ))}
              </>
            )}
            {id && <a href={href({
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
