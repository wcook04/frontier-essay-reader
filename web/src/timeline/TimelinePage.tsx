// Every dated event the research recorded for the two essays, newest first. The strip at the top has
// one bar per month, grouped by year, and jumps to that month. A crowded year is listed under
// month headings. Each event names its sources and links to the sentences it bears on; the dots
// beside it are those sentences' topics.

import { useEffect, useMemo } from "react";
import type { DatedEvent, EventKind, EventPoint, Followup } from "../api";
import { useCorpus, useTimeline } from "../corpus";
import { href, navigate, type Route } from "../router";
import { byPlace, firstWords, placeLabels, plural, sentenceLabel } from "../sources/where";
import { EVENT_KIND, MONTHS, MAP_COMPARE, TIMELINE, dayKey, dayWords } from "../words";
import { EventRow, SentenceReading } from "./EventRow";
import { words } from "../SearchPalette";
import "./timeline.css";

const KINDS = Object.keys(EVENT_KIND) as EventKind[];
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A year with more events than this is listed under month headings. */
const CROWDED = 24;
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
const monthOf = (event: DatedEvent) => event.start.slice(5, 7);

const normalize = (value: string) => words(value).join(" ");

function searchable(event: DatedEvent, sourceDates: string[], point?: EventPoint, note?: Followup) {
  const indices = note?.source_indices ?? event.sources.map((_, i) => i);
  const dates = [event.start, event.end, ...(note ? [] : [event.public]), ...(point ? point.citations.map((item) => item.source_date) : indices.map((i) => sourceDates[i]))]
    .filter(Boolean).flatMap((date) => [date, dayWords(date)]);
  return normalize([event.title, event.actor, note?.title, note?.text ?? event.text, note ? "" : event.limit, ...dates,
    ...indices.flatMap((i) => [event.sources[i].title, event.sources[i].locator]),
    ...(point?.citations.map((item) => item.text) ?? [])].join(" "));
}

export function TimelinePage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const doc = useTimeline();
  const selected = route.view === "timeline" ? route.event : undefined;
  const filter = route.view === "timeline" ? route.sentence : undefined;
  const row = route.view === "timeline" ? route.row : undefined;
  const ref = route.view === "timeline" ? route.ref : undefined;
  const requested = route.view === "timeline" ? route.pair : undefined;
  const { points, pair } = useMemo(() => {
    const byEvent = new Map<string, EventPoint>();
    if (!row || !doc) return { points: byEvent };
    for (const [id, uses] of Object.entries(doc.compared_in)) {
      const point = uses.find((item) => item.id === row);
      if (point) byEvent.set(id, point);
    }
    // An unrelated comparison in an old link must not hide the named event.
    if (selected && !byEvent.has(selected)) byEvent.clear();
    if (requested) {
      const linked = new Map<string, EventPoint>();
      for (const [id, point] of byEvent) {
        const citations = point.citations.filter((item) => item.pair_ids?.includes(requested));
        if (citations.length) linked.set(id, { ...point, citations });
      }
      // A stale link must never substitute another citation for the one
      // requested. Keep the broader comparison if it still has that source.
      const includesPassage = !selected || linked.get(selected)?.citations.some((item) => !ref || item.source_index + 1 === ref);
      if (linked.size && includesPassage) return { points: linked, pair: requested };
    }
    return { points: byEvent };
  }, [doc, row, selected, requested, ref]);
  const point = points.values().next().value;
  const chosen = selected && doc?.events.find((event) => event.id === selected);
  const sentence = filter && corpus.editionOf(filter) && (!chosen || chosen.sentences.includes(filter) || chosen.context.includes(filter)) ? filter : undefined;
  const kind = route.view === "timeline" ? route.kind : undefined;
  const query = route.view === "timeline" ? route.find ?? "" : "";
  const filterBy = (find: string, kind?: EventKind) => {
    if (route.view === "timeline") navigate({ ...route, find, kind, event: undefined, ref: undefined }, { replace: true });
  };
  // An event can bear on either essay. The sentence in the address says which one the reader came from.
  const home = (sentence && corpus.editionOf(sentence)) || "amodei";
  const essay = corpus.editions[home];
  const SIDES = ["amodei", "openai"] as const;

  const eventsInScope = useMemo(() => (doc?.events ?? []).filter((event) =>
    (!sentence || event.sentences.includes(sentence) || event.context.includes(sentence)) &&
    (!points.size || points.has(event.id))), [doc, sentence, points]);

  // The second chronology has one entry per event. A hearing can precede
  // its recording by days, and a report can describe a future target.
  const notes = doc?.followups;
  const accounts = useMemo(() => eventsInScope.filter((event) => notes?.[event.id])
    .sort((a, b) => notes![a.id].date.localeCompare(notes![b.id].date)), [eventsInScope, notes]);
  const later = !!(route.view === "timeline" && route.later && !point && accounts.length &&
    (!chosen || notes?.[chosen.id]));
  const scope = later ? accounts : eventsInScope;

  // Keep dates, recording locations and PDF page labels searchable. The
  // buttons count matches within this sentence or comparison, before kind.
  const matches = useMemo(() => {
    const phrase = normalize(query);
    if (!phrase) return scope;
    const precise = /\d[:.]\d/.test(phrase);
    return scope.filter((event) => {
      const note = sentence && !later && doc?.event_readings?.[event.id]?.[sentence];
      let text = searchable(event, doc?.source_dates?.[event.id] ?? [], points.get(event.id), later ? notes?.[event.id] : undefined);
      if (note) text += " " + normalize(note);
      return precise ? ` ${text} `.includes(` ${phrase} `) : text.includes(phrase);
    });
  }, [scope, points, query, doc, later, notes, sentence]);
  const shown = useMemo(() => matches.filter((event) => !kind || event.kind === kind).reverse(), [matches, kind]);

  const years = useMemo(() => {
    const out = new Map<string, DatedEvent[]>();
    for (const event of shown) {
      const year = (later ? notes![event.id].date : event.start).slice(0, 4);
      out.set(year, [...(out.get(year) ?? []), event]);
    }
    return [...out];
  }, [shown, later, notes]);

  const counts = useMemo(() => {
    const out = new Map<EventKind, number>();
    for (const event of matches) out.set(event.kind, (out.get(event.kind) ?? 0) + 1);
    return out;
  }, [matches]);

  // A linked event is always in the list: drop a filter that hides it, then bring it into view.
  useEffect(() => {
    if (!selected || !doc) return;
    if (!shown.some((event) => event.id === selected)) {
      if (route.view === "timeline") navigate({ ...route, kind: undefined, find: undefined }, { replace: true });
    }
    // A filter edited after opening an event should still be able to hide it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, doc, later]);
  const visible = shown.some((event) => event.id === selected);
  useEffect(() => {
    if (!visible || !selected) return;
    const node = document.getElementById(`ev-${selected}`);
    if (!node) return;
    const box = node.getBoundingClientRect();
    if (box.top < 110 || box.top > window.innerHeight * 0.6) node.scrollIntoView({ block: "start", behavior: "instant" });
  }, [selected, visible, ref, row, pair, later]);

  if (!doc) return <p className="app-state">{TIMELINE.loading}</p>;

  const open = (id: string) => navigate({ view: "timeline", later, find: query, kind, sentence, row: point?.id, pair, event: selected === id ? undefined : id }, { replace: true });
  const most = Math.max(1, ...years.flatMap(([, events]) => MONTHS.map((_, m) => events.filter((event) => Number(monthOf(event)) === m + 1).length)));
  const essayDay = doc.essays.amodei;
  const essayYear = essayDay.slice(0, 4);
  const places = placeLabels(essay);

  /** A month heading before the first event of each month, in a crowded year. */
  const heading = (year: string, events: DatedEvent[], event: DatedEvent, previous?: DatedEvent) => {
    if (events.length <= CROWDED || (previous && monthOf(previous) === monthOf(event))) return null;
    const month = monthOf(event);
    return (
      <h3 key={`m-${month}`} id={`m-${year}-${month}`} className="tlp__month">
        {month ? MONTHS[Number(month) - 1] : "Month not recorded"}
      </h3>
    );
  };

  return (
    <div className="page tlp">
      <h1 className="page__title">Timeline</h1>
      {point ? (
        <div className="tlp__scope tlp__scope--comparison">
          <strong>{point.title}{pair && `: ${doc.pair_labels[pair]}`}</strong>
          <span>{pair ? TIMELINE.forLink(shown.length, scope.length) : TIMELINE.filtered(shown.length, scope.length)}</span>
          <a className="comparison-link" href={href({ view: "compare", row: point.id, pair })}>{pair ? MAP_COMPARE.pair : MAP_COMPARE.open}</a>
          <a className="comparison-link" href={href({ view: "map", row: point.id, pair })}>{MAP_COMPARE.map}</a>
          {pair && <a href={href({ view: "timeline", row: point.id, event: selected, ref })}>{TIMELINE.whole}</a>}
          <a href={href({ view: "timeline" })}>{TIMELINE.all}</a>
        </div>
      ) : <p className="page__lede">
        {later ? TIMELINE.afterIntro(dayWords(essayDay), dayWords(doc.as_of))
          : TIMELINE.intro(doc.events.length, dayWords(doc.as_of))}
      </p>}

      {sentence && essay.position.has(sentence) && (
        <p className="tlp__scope">
          {TIMELINE.sentenceScope(shown.length, later, places.get(sentence)!, firstWords(essay.text(sentence), 14))}
          <a href={href({ view: "read", edition: home, sentence, pane: "timeline", event: chosen ? selected : undefined })}>{TIMELINE.back}</a>
          <a href={href({ view: "timeline" })}>{TIMELINE.all}</a>
        </p>
      )}

      {sentence && !later && (
        <SentenceReading doc={doc} sentence={sentence} events={shown}
          onJump={(id) => selected === id ? jump(`ev-${id}`) : open(id)} />
      )}

      {/* One line: which dates the list follows, the kind of event, and a search. */}
      <div className="tlp__tools">
        {!point && accounts.length > 0 && (
          <nav className="tlp__mode" aria-label={TIMELINE.choose}>
            <a aria-current={!later ? "page" : undefined} href={href({ view: "timeline", sentence, event: selected })}>
              {TIMELINE.byEvent}
            </a>
            <a aria-current={later ? "page" : undefined}
              href={href({ view: "timeline", later: true, sentence, event: selected && notes?.[selected] ? selected : undefined })}>
              {TIMELINE.later}
            </a>
          </nav>
        )}
        <div className="tlp__kinds" role="group" aria-label="Kind of event">
          <button type="button" aria-pressed={!kind} onClick={() => filterBy(query)}>
            {TIMELINE.allKinds} <span className="count">{matches.length}</span>
          </button>
          {KINDS.filter((each) => each === kind || counts.get(each)).map((each) => (
            <button key={each} type="button" aria-pressed={kind === each} onClick={() => filterBy(query, kind === each ? undefined : each)}>
              {EVENT_KIND[each]}
            </button>
          ))}
        </div>
        <input className="tlp__filter" type="search" aria-label={TIMELINE.search} value={query} onChange={(e) => filterBy(e.target.value, kind)} placeholder={later ? TIMELINE.laterFilter : TIMELINE.filter} />
      </div>

      {!later && <nav className="tlp__years" aria-label="Jump to a year or a month">
        {years.map(([year, events]) => (
          <div key={year} className="tlp__yr">
            <div className="tlp__months">
              {MONTHS.map((name, m) => {
                const month = String(m + 1).padStart(2, "0");
                const n = events.filter((event) => monthOf(event) === month).length;
                // The address holds the route, so each jump is done by hand.
                return n ? (
                  <button key={name} type="button" className="tlp__bar" style={{ height: `${Math.max(3, Math.round((n / most) * 40))}px` }} title={`${name} ${year}: ${plural(n, "event")}`} aria-label={`${name} ${year}, ${plural(n, "event")}`} onClick={() => jump(events.length > CROWDED ? `m-${year}-${month}` : `y-${year}`)} />
                ) : (
                  <span key={name} className="tlp__bar tlp__bar--none" />
                );
              }).reverse()}
            </div>
            <button type="button" className="tlp__yrname" onClick={() => jump(`y-${year}`)} title={`${plural(events.length, "event")} in ${year}`}>
              <span className="num">{year}</span>
            </button>
          </div>
        ))}
      </nav>}

      {shown.length === 0 && <p className="tlp__empty">{later ? TIMELINE.emptyLater : TIMELINE.empty}</p>}

      {years.map(([year, events]) => {
        if (later) return (
          <section key={year} className="tlp__year tlp__year--later" aria-labelledby={`yh-${year}`}>
            <h2 id={`yh-${year}`} className="tlp__y num">{year}</h2>
            <div className="tlp__rows">
              {events.map((event) => {
                const note = notes![event.id];
                const sid = sentence ?? note.sentence_id;
                const side = sid && corpus.editionOf(sid);
                return (
                  <EventRow key={event.id} id={`ev-${event.id}`} event={event} followup={note} sentence={sentence}
                    contextual={!!sentence && event.context.includes(sentence)}
                    underYear open={selected === event.id} onOpen={() => open(event.id)}
                    aside={
                      <span className="ev__places">
                        {side && sid ? (
                          <a href={href({ view: "read", edition: side, sentence: sid, pane: "timeline", event: event.id })}
                            title={firstWords(corpus.editions[side].text(sid))}>
                            {TIMELINE.read(corpus.short(side), sentenceLabel(corpus.editions[side], sid))}
                          </a>
                        ) : TIMELINE.contextOnly}
                      </span>
                    } />
                );
              })}
            </div>
          </section>
        );
        const before = events.filter((event) => year !== essayYear || dayKey(event.start) <= dayKey(essayDay));
        const after = events.filter((event) => !before.includes(event));
        const row = (event: DatedEvent) => {
          const tones = [...new Set(event.sentences.map((sid) => corpus.editions[corpus.editionOf(sid) ?? "amodei"].marks.get(sid)?.topic_ids[0]).filter(Boolean))].slice(0, 4);
          const sides = SIDES.map((side) => ({ side, ids: event.sentences.filter((sid) => corpus.editionOf(sid) === side) })).filter((each) => each.ids.length > 0);
          return (
            <EventRow
              sentence={sentence}
              key={event.id}
              id={`ev-${event.id}`}
              event={event}
              contextual={!!sentence && event.context.includes(sentence)}
              point={points.get(event.id)}
              pair={pair}
              passage={selected === event.id ? ref : undefined}
              underYear
              open={selected === event.id}
              onOpen={() => open(event.id)}
              aside={
                <span className="ev__places">
                  {tones.map((tone) => (
                    <span key={tone} className="topic__dot" style={{ background: `var(--tone-${tone})` }} title={corpus.topic(tone!).label} />
                  ))}
                  {sides.map(({ side, ids }) => (
                    <span key={side} className="ev__side">
                      {side === "openai" && <span className="ev__essay" data-essay="openai">{corpus.short(side)}</span>}
                      {byPlace(corpus.editions[side], ids)
                        .slice(0, side === "openai" ? 2 : 4)
                        .map(({ sid, label, count }) => (
                          <a key={sid} href={href({ view: "read", edition: side, sentence: sid, pane: "timeline", event: event.id })} title={`${count > 1 ? `${count} sentences, from: ` : ""}${firstWords(corpus.editions[side].text(sid))}`}>
                            {label}
                          </a>
                        ))}
                    </span>
                  ))}
                </span>
              }
            >
              {selected === event.id && [event.sentences, event.context].map((ids, group) =>
                SIDES.map((side) => {
                  const edition = corpus.editions[side];
                  const places = ids.filter((sid) => edition.position.has(sid))
                    .sort((a, b) => edition.position.get(a)! - edition.position.get(b)!);
                  if (!places.length) return null;
                  return (
                    <p key={side + group} className="ev__more ev__sentences">
                      {group ? TIMELINE.relatedTo(corpus.short(side)) : TIMELINE.appliesTo(corpus.short(side))}
                      {places.map((sid) => (
                        <a key={sid} href={href({ view: "read", edition: side, sentence: sid, pane: "timeline", event: event.id })}
                          title={firstWords(edition.text(sid), 24)}>
                          {sentenceLabel(edition, sid)}
                        </a>
                      ))}
                    </p>
                  );
                }),
              )}
            </EventRow>
          );
        };
        return (
          <section key={year} id={`y-${year}`} className="tlp__year" aria-labelledby={`yh-${year}`}>
            <h2 id={`yh-${year}`} className="tlp__y num">{year}</h2>
            <div className="tlp__rows">
              {after.map((event, index) => [heading(year, events, event, after[index - 1]), row(event)])}
              {year === essayYear && !kind && !query.trim() && (
                <p className="stl__essay stl__essay--page">
                  <span className="num">{dayWords(essayDay)}</span> Both essays are published
                </p>
              )}
              {before.map((event, index) => [heading(year, events, event, index ? before[index - 1] : after[after.length - 1]), row(event)])}
            </div>
          </section>
        );
      })}
    </div>
  );
}
