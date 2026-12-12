// Every dated event the research recorded for the two essays, newest first. The strip at the top has
// one bar per month, grouped by year, and jumps to that month. A crowded year is listed under
// month headings. Each event names its sources and links to the sentences it bears on; the dots
// beside it are those sentences' topics.

import { useEffect, useMemo, useState } from "react";
import type { DatedEvent, EventKind, EventPoint } from "../api";
import { useCorpus, useTimeline } from "../corpus";
import { href, navigate, type Route } from "../router";
import { byPlace, firstWords, placeLabels, plural } from "../sources/where";
import { EVENT_KIND, MONTHS, MAP_COMPARE, TIMELINE, dayKey, dayWords } from "../words";
import { EventRow } from "./EventRow";
import { words } from "../SearchPalette";
import "./timeline.css";

const KINDS = Object.keys(EVENT_KIND) as EventKind[];
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A year with more events than this is listed under month headings. */
const CROWDED = 24;
const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
const monthOf = (event: DatedEvent) => event.start.slice(5, 7);

const normalize = (value: string) => words(value).join(" ");

function searchable(event: DatedEvent, point?: EventPoint) {
  const dates = [event.start, event.end, event.public, ...(point?.citations.map((item) => item.source_date) ?? [])]
    .filter(Boolean).flatMap((date) => [date, dayWords(date)]);
  return normalize([event.title, event.actor, event.text, event.limit, ...dates,
    ...event.sources.flatMap((source) => [source.title, source.locator]),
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
  const [kind, setKind] = useState<EventKind | null>(null);
  const [query, setQuery] = useState("");
  // An event can bear on either essay. The sentence in the address says which one the reader came from.
  const home = (sentence && corpus.editionOf(sentence)) || "amodei";
  const essay = corpus.editions[home];
  const SIDES = ["amodei", "openai"] as const;

  const scope = useMemo(() => (doc?.events ?? []).filter((event) =>
    (!sentence || event.sentences.includes(sentence) || event.context.includes(sentence)) &&
    (!points.size || points.has(event.id))), [doc, sentence, points]);

  // Keep dates, recording locations and PDF page labels searchable. The
  // buttons count matches within this sentence or comparison, before kind.
  const matches = useMemo(() => {
    const phrase = normalize(query);
    if (!phrase) return scope;
    const precise = /\d[:.]\d/.test(phrase);
    return scope.filter((event) => {
      const text = searchable(event, points.get(event.id));
      return precise ? ` ${text} `.includes(` ${phrase} `) : text.includes(phrase);
    });
  }, [scope, points, query]);
  const shown = useMemo(() => matches.filter((event) => !kind || event.kind === kind).reverse(), [matches, kind]);

  const years = useMemo(() => {
    const out = new Map<string, DatedEvent[]>();
    for (const event of shown) out.set(event.start.slice(0, 4), [...(out.get(event.start.slice(0, 4)) ?? []), event]);
    return [...out];
  }, [shown]);

  const counts = useMemo(() => {
    const out = new Map<EventKind, number>();
    for (const event of matches) out.set(event.kind, (out.get(event.kind) ?? 0) + 1);
    return out;
  }, [matches]);

  // A linked event is always in the list: drop a filter that hides it, then bring it into view.
  useEffect(() => {
    if (!selected || !doc) return;
    if (!shown.some((event) => event.id === selected)) {
      setKind(null);
      setQuery("");
    }
    // A filter edited after opening an event should still be able to hide it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, doc]);
  const visible = shown.some((event) => event.id === selected);
  useEffect(() => {
    if (!visible || !selected) return;
    const node = document.getElementById(`ev-${selected}`);
    if (!node) return;
    const box = node.getBoundingClientRect();
    if (box.top < 110 || box.top > window.innerHeight * 0.6) node.scrollIntoView({ block: "start", behavior: "instant" });
  }, [selected, visible, ref, row, pair]);

  if (!doc) return <p className="app-state">Loading the timeline</p>;

  const open = (id: string) => navigate({ view: "timeline", sentence, row: point?.id, pair, event: selected === id ? undefined : id }, { replace: true });
  const most = Math.max(1, ...years.flatMap(([, events]) => MONTHS.map((_, m) => events.filter((event) => Number(monthOf(event)) === m + 1).length)));
  const essayDay = doc.essays.amodei;
  const essayYear = essayDay.slice(0, 4);
  const first = doc.events[0]?.start.slice(0, 4);
  const last = doc.events[doc.events.length - 1]?.start.slice(0, 4);
  const places = placeLabels(essay);

  /** A month heading before the first event of each month, in a crowded year. */
  const heading = (year: string, events: DatedEvent[], event: DatedEvent, previous?: DatedEvent) => {
    if (events.length <= CROWDED || (previous && monthOf(previous) === monthOf(event))) return null;
    const month = monthOf(event);
    const n = events.filter((each) => monthOf(each) === month).length;
    return (
      <h3 key={`m-${month}`} id={`m-${year}-${month}`} className="tlp__month">
        {month ? MONTHS[Number(month) - 1] : "Month not recorded"} <span className="count num">{n}</span>
      </h3>
    );
  };

  return (
    <div className="page tlp">
      <h1 className="page__title">Timeline</h1>
      {point ? (
        <div className="tlp__scope tlp__scope--comparison">
          <strong>{point.title}{pair && ` · ${doc.pair_labels[pair]}`}</strong>
          <span>{pair ? TIMELINE.forLink(shown.length, scope.length) : TIMELINE.filtered(shown.length, scope.length)}</span>
          <a className="comparison-link" href={href({ view: "compare", row: point.id, pair })}>{pair ? MAP_COMPARE.pair : MAP_COMPARE.open}</a>
          <a className="comparison-link" href={href({ view: "map", row: point.id, pair })}>{MAP_COMPARE.map}</a>
          {pair && <a href={href({ view: "timeline", row: point.id, event: selected, ref })}>{TIMELINE.whole}</a>}
          <a href={href({ view: "timeline" })}>{TIMELINE.all}</a>
        </div>
      ) : <p className="page__lede">
        {TIMELINE.intro(doc.events.length, first, last, dayWords(doc.as_of))}
      </p>}

      {sentence && essay.position.has(sentence) && (
        <p className="tlp__scope">
          Showing the {plural(shown.length, "event")} on the subject of {places.get(sentence)}: “{firstWords(essay.text(sentence), 14)}”{" "}
          <a href={href({ view: "read", edition: home, sentence, pane: "timeline", event: chosen ? selected : undefined })}>Back to the sentence</a>
          <a href={href({ view: "timeline" })}>{TIMELINE.all}</a>
        </p>
      )}

      <div className="tlp__tools">
        <div className="seg" role="group" aria-label="Kind of event">
          <button type="button" className="seg__side" aria-pressed={kind === null} onClick={() => setKind(null)}>
            All <span className="count">{matches.length}</span>
          </button>
          {KINDS.filter((each) => each === kind || counts.get(each)).map((each) => (
            <button key={each} type="button" className="seg__side" aria-pressed={kind === each} onClick={() => setKind(kind === each ? null : each)}>
              {EVENT_KIND[each]} <span className="count">{counts.get(each) ?? 0}</span>
            </button>
          ))}
        </div>
        <label className="tlp__filter">
          <span>Filter</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={TIMELINE.filter} />
        </label>
      </div>

      <nav className="tlp__years" aria-label="Jump to a year or a month">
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
              <span className="num">{year}</span> <span className="count num">{events.length}</span>
            </button>
          </div>
        ))}
      </nav>

      {shown.length === 0 && <p className="tlp__empty">No event matches.</p>}

      {years.map(([year, events]) => {
        const before = events.filter((event) => year !== essayYear || dayKey(event.start) <= dayKey(essayDay));
        const after = events.filter((event) => !before.includes(event));
        const row = (event: DatedEvent) => {
          const tones = [...new Set(event.sentences.map((sid) => corpus.editions[corpus.editionOf(sid) ?? "amodei"].marks.get(sid)?.topic_ids[0]).filter(Boolean))].slice(0, 4);
          const sides = SIDES.map((side) => ({ side, ids: event.sentences.filter((sid) => corpus.editionOf(sid) === side) })).filter((each) => each.ids.length > 0);
          return (
            <EventRow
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
                      {side === "openai" && <span className="ev__whose">OpenAI</span>}
                      {byPlace(corpus.editions[side], ids)
                        .slice(0, side === "openai" ? 3 : 5)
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
              {sides.map(({ side, ids }) => (
                <p key={side} className="ev__more">
                  Bears on{" "}
                  {byPlace(corpus.editions[side], ids).map(({ sid, label }) => (
                    <a key={sid} href={href({ view: "read", edition: side, sentence: sid, pane: "timeline", event: event.id })} title={firstWords(corpus.editions[side].text(sid))}>
                      {label}
                    </a>
                  ))}{" "}
                  of {corpus.short(side)}’s essay
                </p>
              ))}
            </EventRow>
          );
        };
        return (
          <section key={year} id={`y-${year}`} className="tlp__year" aria-labelledby={`yh-${year}`}>
            <h2 id={`yh-${year}`} className="tlp__y num">
              {year} <span className="count">{events.length}</span>
            </h2>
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
