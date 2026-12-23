// Every dated event the research recorded for the two essays, newest first, folded by month and, for
// the earlier years, by year. What is planned for after the research stopped waits in one row at the
// top. Each event names its sources and links to the sentences it bears on.

import { useEffect, useMemo, useRef, useState } from "react";
import { Fold } from "../compare/Fold";
import { closeRow, holdPlace, useEscape, useFolds } from "../compare/place";
import type { DatedEvent, EventKind, EventPoint, Followup } from "../api";
import { useCorpus, useTimeline } from "../corpus";
import { usePhone } from "../phone";
import { landOn } from "../kept";
import { href, navigate, type Route } from "../router";
import { byPlace, firstWords, placeLabels, placeName, plural, sentenceLabel } from "../sources/where";
import { EVENT_KIND, MAP_COMPARE, TIMELINE, dayKey, dayShort, dayWords } from "../words";
import { Close } from "./Close";
import { EventRow } from "./EventRow";
import { Picture } from "./Picture";
import { PLANNED, spansOf, spanWith, type Span } from "./spans";
import { words } from "../SearchPalette";
import "./timeline.css";

const KINDS = Object.keys(EVENT_KIND) as EventKind[];
/** Paragraphs named beside a closed event, for each essay. The open event lists them all. */
const PLACES = 3;
const SIDES = ["amodei", "openai"] as const;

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
  const keys = doc?.key_events;
  const keyOnly = !!(route.view === "timeline" && route.keyOnly && keys);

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
      if (keys?.[event.id]) text += " " + normalize(keys[event.id]);
      return precise ? ` ${text} `.includes(` ${phrase} `) : text.includes(phrase);
    });
  }, [scope, points, query, doc, later, notes, sentence, keys]);
  // Both totals describe the same search, kind and date order.
  const allMatches = useMemo(() => matches.filter((event) => !kind || event.kind === kind).reverse(), [matches, kind]);
  const keyMatches = useMemo(() => allMatches.filter((event) => keys?.[event.id]), [allMatches, keys]);
  const shown = keyOnly ? keyMatches : allMatches;

  const counts = useMemo(() => {
    const out = new Set<EventKind>();
    for (const event of matches) if (!keyOnly || keys?.[event.id]) out.add(event.kind);
    return out;
  }, [matches, keys, keyOnly]);

  // The whole list is folded. A sentence, a comparison, a search or a kind makes a short list, and
  // that is shown open.
  const whole = !keyOnly && !later && !sentence && !point && !query.trim() && !kind;
  const spans = useMemo(() => doc ? spansOf(shown, doc.as_of, {
    gather: whole,
    dateOf: later ? (event) => notes![event.id].date : undefined,
  }) : [], [doc, shown, later, notes, whole]);
  const latest = spans.find((span) => span.key !== PLANNED)?.key;
  // On a phone the folded list is the picture: a bar for each month, newest first, and the essays' day among them.
  const small = usePhone();
  const most = Math.max(1, ...spans.map((each) => each.events.length));
  const folds = useFolds("timeline");
  const inOpenSpan = (span: Span) => !whole || folds.isOpen(span.key, !small && span.key === latest);

  // A sentence has one event its note is about. It starts open in its place in the list.
  const [left, setLeft] = useState<string>();
  const sentenceLead = sentence && !later && left !== sentence ? doc?.sentence_readings?.[sentence]?.event_id : undefined;
  const opened = selected ?? (shown.some((event) => event.id === sentenceLead) ? sentenceLead : undefined);

  // A linked event is always in the list: drop a filter that hides it, then bring it into view.
  useEffect(() => {
    if (!selected || !doc) return;
    if (chosen && route.view === "timeline" && !shown.includes(chosen)) {
      navigate({ ...route, keyOnly: keyOnly && !!keys?.[selected],
        kind: kind === chosen.kind ? kind : undefined, find: matches.includes(chosen) ? query : undefined }, { replace: true });
    }
    // A filter edited after opening an event should still be able to hide it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, doc, later, keyOnly]);
  const span = spanWith(spans, selected);
  const visible = spans.some((each) => each.key === span && inOpenSpan(each));
  // An address brings its event into view once. An event opened by hand is already where the reader is looking.
  const address = [selected, ref, row, pair, later, keyOnly].join();
  const settled = useRef<string>(undefined);
  useEffect(() => {
    if (!selected || !span || settled.current === address) return;
    if (!visible) return folds.set(span, true);
    settled.current = address;
    const node = document.getElementById(`ev-${selected}`);
    if (!node) return;
    landOn(node);
    const top = node.getBoundingClientRect().top;
    if (top < 110 || top > window.innerHeight * 0.4) node.scrollIntoView({ block: "start", behavior: "instant" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, span, visible, address]);

  const listRoute = { view: "timeline", keyOnly, later, find: query, kind, sentence, row: point?.id, pair } as const;
  const show = (id: string | undefined) => {
    settled.current = [id, undefined, point?.id, pair, later, keyOnly].join();
    if (sentence) setLeft(sentence);
    navigate({ ...listRoute, event: id }, { replace: true });
  };
  const press = (id: string) => (opened === id ? closeRow(`ev-${id}`, () => show(undefined)) : holdPlace(document.getElementById(`ev-${id}`), () => show(id)));
  const lastFold = whole && folds.last && spans.some((each) => each.key === folds.last) ? folds.last : undefined;
  useEscape(opened ? () => closeRow(`ev-${opened}`, () => show(undefined)) : lastFold ? () => closeRow(`tl-${lastFold}`, () => folds.set(lastFold, false)) : null, opened ? 1 : 0);

  if (!doc) return <p className="app-state">{TIMELINE.loading}</p>;

  const essayDay = doc.essays.amodei;
  const lead = whole && !selected ? doc.lead : undefined;
  const featured = lead && shown.find((event) => event.id === lead.event_id);
  const places = placeLabels(essay);
  // The essays' own date goes before the first event that is not later than it.
  const firstBefore = later || kind || query.trim() ? undefined
    : shown.find((event) => !(spans[0]?.key === PLANNED && spans[0].events.includes(event)) && dayKey(event.start) <= dayKey(essayDay))?.id;
  const marker = (underYear: boolean) => (
    <p key="essays" className="stl__essay stl__essay--page">
      <span className="num">{underYear ? dayShort(essayDay, false) : dayWords(essayDay)}</span> {TIMELINE.bothPublished}
    </p>
  );

  const eventRow = (event: DatedEvent, underYear: boolean) => {
    const isOpen = opened === event.id;
    const common = {
      id: `ev-${event.id}`, event, sentence, underYear, open: isOpen, onOpen: () => press(event.id),
      reason: keys?.[event.id], keyOnly,
      contextual: !!sentence && event.context.includes(sentence),
      close: <Close onClose={() => press(event.id)} />,
    };
    if (later) {
      const note = notes![event.id];
      const sid = sentence ?? note.sentence_id;
      const side = sid && corpus.editionOf(sid);
      return (
        <EventRow key={event.id} {...common} followup={note} aside={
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
    }
    const sides = SIDES.map((side) => ({ side, ids: event.sentences.filter((sid) => corpus.editionOf(sid) === side) })).filter((each) => each.ids.length > 0);
    return (
      <EventRow key={event.id} {...common} point={points.get(event.id)} pair={pair} passage={isOpen ? ref : undefined}
        aside={
          <span className="ev__places">
            {sides.map(({ side, ids }) => {
              const all = byPlace(corpus.editions[side], ids);
              return (
                <span key={side} className="ev__side">
                  <span className="ev__essay" data-essay={side}>{corpus.short(side)}</span>
                  {all.slice(0, PLACES).map(({ sid, label, count }) => (
                    <a key={sid} href={href({ view: "read", edition: side, sentence: sid, pane: "timeline", event: event.id })} aria-label={placeName(corpus.short(side), corpus.editions[side], sid)} title={`${count > 1 ? `${count} sentences, from: ` : ""}${firstWords(corpus.editions[side].text(sid))}`}>
                      {label}
                    </a>
                  ))}
                  {all.length > PLACES && <span title={TIMELINE.morePassages(all.length - PLACES)}>+{all.length - PLACES}</span>}
                </span>
              );
            })}
          </span>
        }
      >
        {isOpen && [event.sentences, event.context].map((ids, group) =>
          SIDES.map((side) => {
            const edition = corpus.editions[side];
            const places = ids.filter((sid) => edition.position.has(sid))
              .sort((a, b) => edition.position.get(a)! - edition.position.get(b)!);
            if (!places.length) return null;
            return (
              <p key={side + group} className="ev__more ev__sentences">
                <strong>{group ? TIMELINE.relatedTo(corpus.short(side)) : TIMELINE.appliesTo(corpus.short(side))}</strong>
                {places.map((sid) => (
                  <a key={sid} href={href({ view: "read", edition: side, sentence: sid, pane: "timeline", event: event.id })}
                    aria-label={placeName(corpus.short(side), edition, sid)} title={firstWords(edition.text(sid), 24)}>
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

  const aheadTitle = (events: DatedEvent[]) => {
    const years = new Set(events.map((event) => event.start.slice(0, 4)));
    return TIMELINE.ahead(events.length, years.size === 1 ? [...years][0] : null, dayWords(doc.as_of));
  };

  return (
    <div className="page tlp">
      <div className="tlp__heading">
        <h1 className="page__title">{TIMELINE.title}</h1>
        {keys && (
          <nav className="tlp__mode tlp__selection" aria-label={TIMELINE.selection}>
            <a href={href({ ...listRoute, keyOnly: false })} aria-current={!keyOnly ? "page" : undefined}>
              {TIMELINE.allEvents} <span className="num">{allMatches.length}</span>
            </a>
            <a href={href({ ...listRoute, keyOnly: true })} aria-current={keyOnly ? "page" : undefined}>
              {TIMELINE.keyEvents} <span className="num">{keyMatches.length}</span>
            </a>
          </nav>
        )}
      </div>
      {point ? (
        <div className="tlp__scope tlp__scope--comparison">
          <strong>{point.title}{pair && `: ${doc.pair_labels[pair]}`}</strong>
          <span>{pair ? TIMELINE.forLink(shown.length, scope.length) : TIMELINE.filtered(shown.length, scope.length)}</span>
          <a className="comparison-link" href={href({ view: "compare", row: point.id, pair })}>{pair ? MAP_COMPARE.pair : MAP_COMPARE.open}</a>
          <a className="comparison-link" href={href({ view: "map", row: point.id, pair })}>{MAP_COMPARE.map}</a>
          {pair && <a href={href({ view: "timeline", row: point.id, event: selected, ref })}>{TIMELINE.whole}</a>}
          <a href={href({ view: "timeline" })}>{TIMELINE.all}</a>
        </div>
      ) : sentence && essay.position.has(sentence) ? (
        <div className="tlp__scope">
          <span>{TIMELINE.sentenceScope(shown.length, later, `${corpus.short(home)} ${places.get(sentence)!}`)}</span>
          <q>{firstWords(essay.text(sentence), 24)}</q>
          <a href={href({ view: "read", edition: home, sentence, pane: "timeline", event: chosen ? selected : undefined })}>{TIMELINE.back}</a>
          <a href={href({ view: "timeline" })}>{TIMELINE.all}</a>
        </div>
      ) : lead && featured ? (
        <div className="tlp__scope tlp__lead">
          <a className="tlp__headline" href={href({ view: "timeline", event: featured.id })}>
            <time className="num" dateTime={featured.start}>{TIMELINE.keyEvent(dayWords(featured.start))}</time>
            <strong>{featured.title} <span aria-hidden="true">→</span></strong>
          </a>
          <p>{doc.event_readings?.[featured.id]?.[lead.sentence_id]}{" "}
            <a className="comparison-link" href={href({ view: "compare", row: lead.comparison_id })}>{MAP_COMPARE.open}</a>
          </p>
        </div>
      ) : <p className="page__lede">
        {later ? TIMELINE.afterIntro(dayWords(essayDay), dayWords(doc.as_of), !small && shown.length > 0) : keyOnly ? TIMELINE.keyIntro : TIMELINE.intro(dayWords(doc.as_of))}
      </p>}

      {/* One line: which dates the list follows, the kind of event, and a search. */}
      <div className="page__tools">
        <input className="tlp__filter find" type="search" aria-label={TIMELINE.search} value={query} onChange={(e) => filterBy(e.target.value, kind)} placeholder={later ? TIMELINE.laterFilter : TIMELINE.filter} />
        {!point && accounts.length > 0 && (
          <nav className="tlp__mode" aria-label={TIMELINE.choose}>
            <a aria-current={!later ? "page" : undefined} href={href({ ...listRoute, later: false, event: selected })}>
              {TIMELINE.byEvent}
            </a>
            <a aria-current={later ? "page" : undefined}
              href={href({ ...listRoute, later: true, event: selected && notes?.[selected] ? selected : undefined })}>
              {TIMELINE.later}
            </a>
          </nav>
        )}
        {(counts.size > 1 || kind) && (
          <div className="picks" role="group" aria-label={TIMELINE.kindFilter}>
            <button type="button" aria-pressed={!kind} onClick={() => filterBy(query)}>{TIMELINE.allKinds}</button>
            {KINDS.filter((each) => each === kind || counts.has(each)).map((each) => (
              <button key={each} type="button" aria-pressed={kind === each} onClick={() => filterBy(query, kind === each ? undefined : each)}>
                {TIMELINE.kinds[each]}
              </button>
            ))}
          </div>
        )}
      </div>

      {small ? whole && <p className="tlp__axis">{TIMELINE.axis}</p> : shown.length > 0 && <Picture doc={doc} shown={shown} event={selected} featured={featured} sentence={sentence} whole={shown.length === doc.events.length} onClose={() => show(undefined)}
        keyOnly={keyOnly} to={(id) => ({ ...listRoute, event: id })} />}

      {shown.length === 0 && <p className="tlp__empty" role="status">{keyOnly ? TIMELINE.noKeys : later ? TIMELINE.emptyLater : TIMELINE.empty}</p>}

      <div className="tlp__list">
        {spans.map((span) => {
          const title = span.key === PLANNED ? (small && whole ? TIMELINE.planned : aheadTitle(span.events)) : span.title;
          const oneYear = /^\d{4}/.test(span.key);
          const at = span.events.findIndex((event) => event.id === firstBefore);
          const rows = (
            <div className="tlp__rows">
              {span.events.map((event, index) => [index === at && (index > 0 || !whole) && marker(true), eventRow(event, oneYear)])}
            </div>
          );
          return [
            at === 0 && whole && marker(false),
            whole ? (
              <Fold key={span.key} id={`tl-${span.key}`} title={title} sample={small ? <><i className="tlp__bar" style={{ width: `${(100 * span.events.length) / most}%` }} data-ahead={span.key === PLANNED ? "" : undefined} /><b className="num">{span.events.length}</b></>
                  : span.key === PLANNED ? undefined : plural(span.events.length, "event")}
                open={inOpenSpan(span)} onToggle={() => folds.set(span.key, !inOpenSpan(span))}>
                {rows}
              </Fold>
            ) : (
              <section key={span.key} className={"tlp__year" + (later ? " tlp__year--later" : "")} aria-labelledby={`yh-${span.key}`}>
                <h2 id={`yh-${span.key}`} className="tlp__y num">{title}</h2>
                {rows}
              </section>
            ),
          ];
        })}
      </div>
    </div>
  );
}
