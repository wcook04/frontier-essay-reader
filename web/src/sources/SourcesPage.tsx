// Every source, in folded groups. The first holds the two essays and what their authors link to in
// their own text. The rest were added for this site, grouped by kind, the most cited first. A row
// names the paragraphs the source is used at; selecting it opens what it contributes, the findings
// that cite it and the notes that cite it. A search shows its matches from every group, open.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CitedRow, EditionId, NoteRef, SourceLocation, SourceRow, Synthesis } from "../api";
import { useCited, useCorpus, useSearchRows, useSources, useSynthesis, useTimeline, type Corpus } from "../corpus";
import { landOn } from "../kept";
import { StatusGlyph, OutGlyph } from "../read/glyphs";
import { evidenceRoute, href, navigate, useRoute, type Route } from "../router";
import { REPORTS, QUESTIONS, EVIDENCE, MAP_EVIDENCE, COPY, PARTY, STATUS, TIMELINE, dayWords, host, passageUrl, plain } from "../words";
import { excerpt, includesTerm, words } from "../SearchPalette";
import { Disclosure } from "../compare/Disclosure";
import { Fold } from "../compare/Fold";
import { closeRow, holdPlace, useEscape, useFolds } from "../compare/place";
import { byPlace, firstWords, isAdded, placeLabels, placeName, provenanceWords, sampleTitles, sourcePageGroups } from "./where";
import "./sources.css";

function matches(row: SourceRow | CitedRow, words: string) {
  if (!words) return true;
  const values = [row.title, host(row.url), row.kind && plain(row.kind), row.party && PARTY[row.party],
    ...(row.map_uses?.flatMap((item) => [item.who, item.title, item.locator]) ?? []),
    "publisher" in row && row.publisher, ...row.notes.flatMap((n) => [n.heading, n.locator])];
  return values.some((v) => v && v.toLowerCase().includes(words));
}

const EDITIONS: EditionId[] = ["amodei", "openai"];

/** Paragraphs named on a closed row, for each essay. */
const PLACES = 3;

export function SourcesPage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const sources = useSources();
  const cited = useCited();
  const synthesis = useSynthesis();
  const requested = route.view === "sources" ? route.source : undefined;
  const selected = requested && (sources?.find((row) => row.reference_id === requested)?.id ?? requested);
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();

  const groups = useMemo(() => {
    if (!sources || !cited) return [];
    const { linked, added } = sourcePageGroups(sources, cited, (sid) => {
      const side = corpus.editionOf(sid);
      return side ? corpus.editions[side].position.get(sid)! + (side === "openai" ? 1e6 : 0) : Infinity;
    });
    return [{ id: "linked", name: EVIDENCE.linkedGroup, rows: linked }, ...added]
      .map((group) => ({ ...group, all: group.rows, rows: group.rows.filter((row) => matches(row, term)) }))
      .filter((group) => group.rows.length > 0);
  }, [sources, cited, corpus, term]);
  const folds = useFolds("sources");
  const group = selected && groups.find((each) => each.rows.some((row) => row.id === selected))?.id;
  const visible = !!group && (!!term || folds.isOpen(group));

  // An address opens its source's group and brings the source into view once. A source opened by
  // hand is already where the reader is looking.
  const settled = useRef<string>(undefined);
  useEffect(() => {
    if (!selected || !groups.length || !synthesis || settled.current === selected) return;
    if (!group) return setQuery("");
    if (!visible) return folds.set(group, true);
    settled.current = selected;
    const node = document.getElementById(`src-${selected}`);
    if (!node) return;
    landOn(node);
    const top = node.getBoundingClientRect().top;
    if (top < 110 || top > window.innerHeight * 0.4) node.scrollIntoView({ block: "start", behavior: "instant" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, group, visible, groups, synthesis]);

  const show = (id: string | undefined) => {
    settled.current = id;
    navigate({ view: "sources", source: id });
  };
  const press = (id: string) => (selected === id ? closeRow(`src-${id}`, () => show(undefined)) : holdPlace(document.getElementById(`src-${id}`), () => show(id)));
  const lastFold = term ? undefined : folds.last;
  useEscape(selected && visible ? () => press(selected) : lastFold ? () => closeRow(`sg-${lastFold}`, () => folds.set(lastFold, false)) : null, selected && visible ? 1 : 0);

  if (!sources || !synthesis || !cited) return <p className="app-state">Loading the sources</p>;

  const list = (rows: (SourceRow | CitedRow)[]) => (
    <ul className="sgroup__rows">
      {rows.map((row) => <Row key={row.id} row={row} open={row.id === selected} onToggle={() => press(row.id)} corpus={corpus} synthesis={synthesis} />)}
    </ul>
  );
  const groupRow = (each: (typeof groups)[number]) => term ? (
    <section key={each.id} className="sgroup" aria-labelledby={`sg-${each.id}`}>
      <h2 id={`sg-${each.id}`} className="sgroup__title">{each.name}</h2>
      {list(each.rows)}
    </section>
  ) : (
    <Fold key={each.id} id={`sg-${each.id}`} title={each.name} sample={sampleTitles(each.id === "linked" ? each.rows.slice(2) : each.rows)}
      open={folds.isOpen(each.id)} onToggle={() => folds.set(each.id, !folds.isOpen(each.id))}>
      {list(each.rows)}
    </Fold>
  );
  const linked = groups.filter((each) => each.id === "linked");
  const added = groups.filter((each) => each.id !== "linked");

  return (
    <div className="page srcp">
      <h1 className="page__title">Sources</h1>
      <p className="page__lede">{EVIDENCE.intro}</p>
      <div className="page__tools">
        <input className="find" type="search" aria-label="Search the sources" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={EVIDENCE.filter} />
      </div>
      {groups.length === 0 && <p className="srcp__empty">No source matches “{query}”.</p>}
      <div className="srcp__list">{linked.map(groupRow)}</div>
      {added.length > 0 && (
        <div className="srcp__list">
          <p className="srcp__added">{EVIDENCE.addedGroups}</p>
          {added.map(groupRow)}
        </div>
      )}
    </div>
  );
}

/** Only the time is a playback control. The explanation beside it is ordinary prose. */
function Passage({ source, url, locator }: { source: string; url: string; locator: string }) {
  const [label, ...description] = locator.split(" · ");
  return (
    <span className="srcnotes__locator">
      <a className="out" href={passageUrl(source, url, locator)} target="_blank" rel="noopener">{label}<OutGlyph /></a>
      {description.length > 0 && " " + description.join(" · ")}
    </span>
  );
}

/** A note as a link to its sentence, with the place in the essay beside it. */
function NoteLinks({ source, notes, corpus, shared }: { source: string; notes: NoteRef[]; corpus: Corpus; shared?: string }) {
  const route = useRoute();
  const [query, setQuery] = useState("");
  const origin = route.view === "sources" ? route.from : undefined;
  const places = { amodei: placeLabels(corpus.editions.amodei), openai: placeLabels(corpus.editions.openai) };
  const tokens = words(query);
  const rows = useSearchRows(tokens.length > 0);
  const bodies = useMemo(() => {
    const text = new Map<string, string>();
    for (const row of rows ?? []) {
      for (const note of row.notes ?? []) text.set(note.id, [note.text, note.tells].join(" "));
      row.questions.forEach((q, i) => text.set(row.id + "?" + (i + 1), q.a));
    }
    return text;
  }, [rows]);
  const body = (n: NoteRef) => bodies.get(n.use === "question" ? n.sentence_id + "?" + n.number : n.id);
  const fields = (n: NoteRef) => {
    const side = corpus.editionOf(n.sentence_id) ?? "amodei";
    return words([n.heading, n.locator, EVIDENCE.kind[n.use], corpus.short(side), places[side].get(n.sentence_id),
      ...(n.claims ?? []).map((c) => c.title)].join(" ")).join(" ");
  };
  const shown = notes.filter((note) => {
    if (!tokens.length) return true;
    const all = fields(note) + " " + words(body(note) ?? "").join(" ");
    return tokens.every((term) => includesTerm(all, term));
  });
  // Keep the passage that brought you here in sight, even on a long source.
  const from = shown.findIndex((note) => note.id === origin);
  if (from > 0) shown.unshift(...shown.splice(from, 1));
  return (
    <>
      {notes.length > 8 && (
        <label className="srcp__filter srcnotes__filter">
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
            aria-label={EVIDENCE.locate} placeholder={EVIDENCE.find} />
          <span role="status">{EVIDENCE.match(shown.length, notes.length)}</span>
        </label>
      )}
      {!shown.length && tokens.length > 0 && <p role="status">{rows ? EVIDENCE.noPassages : EVIDENCE.loading}</p>}
      <ul className="srcnotes">
        {shown.map((note) => {
          const side = corpus.editionOf(note.sentence_id) ?? "amodei";
          return (
            <li key={note.id} data-origin={origin === note.id ? "" : undefined}>
              <span className="srcnotes__place">{origin === note.id && `${EVIDENCE.from} · `}{EVIDENCE.kind[note.use]} · {corpus.short(side)} {places[side].get(note.sentence_id)}</span>
              <a href={href(evidenceRoute(side, note))} title={firstWords(corpus.editions[side].text(note.sentence_id))}>
                {note.heading}<span className="srcnotes__arrow" aria-hidden="true"> →</span>
              </a>{" "}
              {tokens.length > 0 && body(note) && tokens.some((t) => !includesTerm(fields(note), t)) &&
                <p className="srcnotes__excerpt">{excerpt(body(note)!, tokens)}</p>}
              {note.claims?.map((claim) => (
                <a key={claim.id} className="srcnotes__locator" href={href({ view: "map", claim: claim.id, panel: "evidence", note: note.id })}>
                  {EVIDENCE.onMap(claim.title)}
                </a>
              ))}
              {note.url && note.locator && note.locator !== shared && (
                <Passage source={source} url={note.url} locator={note.locator} />
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** The last part of an address, for a source the research recorded no title for. */
function addressWords(url: string): string {
  try {
    const { pathname } = new URL(url);
    const tail = decodeURIComponent(pathname).replace(/\/+$/, "").split("/").filter(Boolean).slice(-2).join("/");
    return tail ? `${host(url)}/${tail}` : host(url);
  } catch {
    return url;
  }
}

function PublishedArguments({ row, at }: { row: SourceRow | CitedRow; at?: SourceLocation }) {
  const route = useRoute();
  const origin = route.view === "sources" ? route.voice : undefined;
  const items = row.map_uses?.filter((item) => !at || at.case_ids?.includes(item.id))
    .sort((a, b) => Number(b.id === origin) - Number(a.id === origin));
  if (!items?.length) return null;
  return (
    <Disclosure className="source-citations source-arguments" key={at ? "at" : "all"} initial={!!at || items[0].id === origin || (!row.notes.length && !row.event_ids?.length)}
      label={MAP_EVIDENCE.arguments(items.length)}>
      <ul className="srcnotes">
        {items.map((item) => (
          <li key={item.id} data-origin={origin === item.id ? "" : undefined}>
            <span className="srcnotes__place">
              {origin === item.id && `${EVIDENCE.from} · `}{MAP_EVIDENCE.sides[item.side]}
            </span>
            <strong>{item.who}</strong>
            <a className="srcnotes__locator" href={href({ view: "map", claim: item.claim, panel: "evidence", voice: item.id })}>
              {origin === item.id ? `${MAP_EVIDENCE.sourceReturn} · ${item.title}` : MAP_EVIDENCE.onMap(item.title)}
            </a>
            {item.clips?.filter(({ clip }) => !at || ("second" in at && clip.start <= at.second && at.second < clip.end))
              .map((clip) => (
                <a key={clip.url} className="out srcnotes__locator" href={clip.url} target="_blank" rel="noopener">
                  {MAP_EVIDENCE.play(clip.locator)}{" "}<OutGlyph />
                </a>
              )) ?? <span className="srcnotes__locator">{item.locator}</span>}
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}

function Events({ ids, source, at, shared }: { ids: string[]; source: string; at?: SourceLocation; shared?: string }) {
  const timeline = useTimeline();
  const route = useRoute();
  if (!timeline) return null;
  const events = timeline.events.filter((event) => ids.includes(event.id)).reverse();
  // One event may have a lab report, a recording and an independent review.
  // Credit only the passage actually cited from this document.
  const citations = events.flatMap((event) =>
    (timeline.compared_in[event.id] ?? []).flatMap((point) =>
      point.citations.flatMap((item) => {
        const index = item.source_index;
        if (timeline.source_ids[event.id][index] !== source ||
          (at && !at.events.some((ref) => ref.event_id === event.id && ref.source_index === index))) return [];
        const origin = route.view === "sources" && route.event === event.id &&
          route.row === point.id && route.ref === index + 1;
        const pair = origin && route.pair && item.pair_ids?.includes(route.pair) ? route.pair : undefined;
        return [{ event, item, point, origin, pair, ref: index + 1, link: event.sources[index] }];
      }))).sort((a, b) => Number(b.origin) - Number(a.origin));
  // A focused clip already links to its dated passage. Keep separate events and
  // any other extracts that overlap this time, including those with no comparison.
  const otherEvents = !at ? events : events.filter((event) => at.events.some((ref) =>
    ref.event_id === event.id && !citations.some((c) => c.event.id === event.id && c.ref === ref.source_index + 1)));
  return (
    <section className="source-events">
      {citations.length > 0 && (
        <Disclosure className="source-citations" key={at ? "at" : "all"} initial={!!at || citations[0].origin} label={EVIDENCE.inComparisons(citations.length)}>
          <ul className="srcnotes">
            {citations.map(({ event, item, point, origin, pair, ref, link }) => (
              <li key={event.id + ":" + point.id + ":" + ref + ":" + item.edition} data-origin={origin ? "" : undefined}>
                <span className="srcnotes__place">{origin && `${EVIDENCE.from} · `}{point.title}</span>
                <p>{item.text}</p>
                <div className="sdetail__links">
                  <a title={event.title} href={href({ view: "timeline", event: event.id, row: point.id, ref, pair })}>
                    {origin ? EVIDENCE.returnToRecord : EVIDENCE.timeline} · {dayWords(event.start)}
                  </a>
                  {item.pair_ids?.map((id) => (
                    <a key={id} href={href({ view: "compare", row: point.id, pair: id })}>
                      {EVIDENCE.compareLink(timeline.pair_labels[id])}
                    </a>
                  ))}
                </div>
                {(!shared || shared !== link.locator || at?.url !== link.url) && (
                  <Passage source={source} url={link.url} locator={link.locator || link.title || EVIDENCE.linked} />
                )}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      {otherEvents.length > 0 && <h3 className="sdetail__h">{EVIDENCE.timeline} ({otherEvents.length})</h3>}
      <ul className="srcnotes">
        {otherEvents.map((event) => (
          <li key={event.id}>
            <span className="srcnotes__place">{event.planned && EVIDENCE.planned}{dayWords(event.start)}</span>
            <a href={href({ view: "timeline", event: event.id })}>{event.title}</a>
            {at?.events.filter((ref) => ref.event_id === event.id &&
              !citations.some((c) => c.event.id === event.id && c.ref === ref.source_index + 1)
            ).map(({ source_index: index }) => (
              (!shared || event.sources[index].locator !== shared || event.sources[index].url !== at.url) &&
                <Passage source={source} key={index} url={event.sources[index].url} locator={event.sources[index].locator || EVIDENCE.linked} />
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Keep a dozen nearby pages or times visible, including the selected one. */
function LocationChoice({ row, places, at, all, video }: { row: string; places: SourceLocation[]; at?: SourceLocation; all: string; video: boolean }) {
  const [whole, setWhole] = useState(false);
  const FIRST = 12;
  const index = at ? places.indexOf(at) : -1;
  const start = Math.max(0, Math.min(index - Math.floor(FIRST / 2), places.length - FIRST));
  const list = whole || places.length <= FIRST + 2 ? places : places.slice(start, start + FIRST);
  return (
    <nav className="locs" aria-label={video ? EVIDENCE.chooseTime : EVIDENCE.choosePage}>
      <a href={href(locationRoute(row))} aria-current={at ? undefined : "true"}>{all}</a>
      {list.map((p) => (
        <a key={locationNumber(p)} className="num" href={href(locationRoute(row, p))} aria-current={p === at ? "true" : undefined}
          title={locationLabel(p)}>
          {"page" in p ? p.page : EVIDENCE.time(p.second)}
        </a>
      ))}
      {list.length < places.length && (
        <button type="button" className="locs__all" onClick={() => setWhole(true)}>{EVIDENCE.showAll(places.length)}</button>
      )}
    </nav>
  );
}

const locationNumber = (at: SourceLocation) => "page" in at ? at.page : at.second;
const locationLabel = (at: SourceLocation) => "page" in at ? EVIDENCE.page(at.page) : EVIDENCE.time(at.second);
const locationRoute = (source: string, at?: SourceLocation): Route =>
  ({ view: "sources", source, ...(at && ("page" in at ? { page: at.page } : { second: at.second })) });

/** A source retains the full catalogue view unless the reader asks for just one location. */
function Locations({ row, children }: { row: SourceRow | CitedRow; children: ReactNode }) {
  const route = useRoute();
  const corpus = useCorpus();
  const places = row.locations;
  if (route.view !== "sources" || !places?.length) return <>{children}</>;
  const video = "second" in places[0];
  const all = video ? EVIDENCE.allTimes : EVIDENCE.allPages;
  const at = places.find((p) => "page" in p ? p.page === route.page : p.second === route.second);
  const from = route.from && row.notes.find((n) => n.id === route.from);
  // For a video, an earlier extract may overlap the one the reader followed.
  // Only its own starting second is the return point.
  const origin = from ? places.find((p) => "page" in p ? p.page === from.pdf_page : p.second === from.clip?.start)
    : places.find((p) => p.events.some((e) => e.event_id === route.event && e.source_index + 1 === route.ref));
  const notes = at ? row.notes.filter((n) => at.note_ids.includes(n.id)) : [];
  const ids = [...new Set(at?.events.map((e) => e.event_id))];
  const samePage = !video && notes.length > 1 && notes.every((n) => n.url === at?.url && n.locator === notes[0].locator);
  const shared = at && (video || samePage) ? notes.find((n) => n.url === at.url)?.locator : undefined;
  return <>
    <div className="source-locations">
      <LocationChoice row={row.id} places={places} at={at} all={all} video={video} />
      {at ? <>
        <a className="out" href={at.url} title={shared} target="_blank" rel="noopener">
          {video ? EVIDENCE.playTime(locationLabel(at)) : EVIDENCE.openPage}<OutGlyph />
        </a>
        {video && shared && <span className="source-locations__summary">{shared.replace(/^[0-9:]+–[0-9:]+ · /, "")}</span>}
      </> : origin ? <a href={href(locationRoute(row.id, origin))}>
        {"page" in origin ? EVIDENCE.seePage(origin.page) : EVIDENCE.seeTime(locationLabel(origin))}
      </a> : <span>{video ? EVIDENCE.timeHelp : EVIDENCE.pageHelp}</span>}
      {row.notes.some((note) => note.use === "question" && (note.clip || note.pdf_page)) &&
        <a className="source-locations__guide" href={href({ view: "questions", source: row.id })}>
          {video ? QUESTIONS.recording : QUESTIONS.report}<span className="srcnotes__arrow" aria-hidden="true"> →</span>
        </a>}
    </div>
    {at ? (
      <div id={`srcd-${row.id}`} className="sdetail sdetail--location" key={locationNumber(at)}>
        {notes.length > 0 && <section>
          <h3 className="sdetail__h">{EVIDENCE.here} ({notes.length})</h3>
          {shared && !video && <a className="out srcnotes__locator" href={at.url} target="_blank" rel="noopener">
            {shared}{"\u00a0"}<OutGlyph />
          </a>}
          <NoteLinks source={row.id} notes={notes} corpus={corpus} shared={shared} />
        </section>}
        {ids.length > 0 && <Events ids={ids} source={row.id} at={at} shared={shared} />}
        <PublishedArguments row={row} at={at} />
      </div>
    ) : children}
  </>;
}

/** One source: its title opens the original, and the rest of the row opens what the site has on it. */
function Row({ row, open, onToggle, corpus, synthesis }: { row: SourceRow | CitedRow; open: boolean; onToggle(): void; corpus: Corpus; synthesis: Synthesis }) {
  const full = "linked_by" in row ? row : undefined;
  const added = !full || isAdded(full);
  const publisher = "publisher" in row && row.publisher ? row.publisher : host(row.url);
  const about = full ? plain(full.kind) : row.party && PARTY[row.party].toLowerCase();
  return (
    <li id={`src-${row.id}`} className={"srow" + (full ? "" : " srow--cited")} data-open={open ? "" : undefined} data-added={added ? "" : undefined}>
      <div
        className="srow__line"
        onClick={(event) => {
          // The row opens the detail; its links and button keep their own action.
          if (!(event.target as Element).closest("a, button")) onToggle();
        }}
      >
        <button type="button" className="srow__more" aria-expanded={open} aria-controls={open ? `srcd-${row.id}` : undefined}
          aria-label={`${open ? EVIDENCE.close : EVIDENCE.more}: ${row.title || addressWords(row.url)}`} onClick={onToggle}>
          <span className="dis__mark" aria-hidden="true" />
        </button>
        <div className="srow__main">
          <a className="out srow__title" href={row.url} target="_blank" rel="noopener">
            {row.title || addressWords(row.url)}
            <OutGlyph />
          </a>
          <span className="srow__meta">
            <span>{publisher}</span>
            {about && <span>{about}</span>}
            {row.date && <span>{dayWords(row.date)}</span>}
            {full && !added && <span>{provenanceWords(full, corpus.short)}</span>}
          </span>
        </div>
        <span className="srow__places">
          {EDITIONS.map((side) => {
            const essay = corpus.editions[side];
            const all = byPlace(essay, row.sentence_ids.filter((sid) => essay.position.has(sid)));
            if (!all.length) return null;
            return (
              <span key={side} className="ev__side">
                <span className="ev__essay" data-essay={side}>{corpus.short(side)}</span>
                {all.slice(0, PLACES).map(({ sid, label, count }) => (
                  <a key={sid} href={href({ view: "read", edition: side, sentence: sid, pane: "notes" })} aria-label={placeName(corpus.short(side), essay, sid)} title={`${count > 1 ? `${count} sentences, from: ` : ""}${firstWords(essay.text(sid))}`}>
                    {label}
                  </a>
                ))}
                {all.length > PLACES && <span title={TIMELINE.morePassages(all.length - PLACES)}>+{all.length - PLACES}</span>}
              </span>
            );
          })}
        </span>
      </div>
      {open && (
        <Locations row={row}>
          {full ? <Detail row={full} corpus={corpus} synthesis={synthesis} /> : (
            <div id={`srcd-${row.id}`} className="sdetail sdetail--cited">
              <PublishedArguments row={row} />
              {row.event_ids?.length && <Events ids={row.event_ids} source={row.id} />}
              <h3 className="sdetail__h">{EVIDENCE.uses} ({row.notes.length})</h3>
              <NoteLinks source={row.id} notes={row.notes} corpus={corpus} />
            </div>
          )}
        </Locations>
      )}
    </li>
  );
}

function Detail({ row, corpus, synthesis }: { row: SourceRow; corpus: Corpus; synthesis: Synthesis }) {
  const report = REPORTS.find((guide) => guide.article === row.id || guide.supplement?.source === row.id
    || (guide.sections && guide.source === row.id))
    ?? REPORTS.find((guide) => guide.collection?.some(([, items]) => items.some(([id]) => id === row.id)));
  const findings = row.finding_ids.map((id) => synthesis.findings[id]).filter(Boolean);
  const copy = row.status ? COPY[row.status] : undefined;
  // One link per paragraph or note, Amodei's first, each to the first sentence it covers there.
  const sentenceLinks = (sids: string[]) =>
    (["amodei", "openai"] as EditionId[]).flatMap((edition) => {
      const essay = corpus.editions[edition];
      const mine = sids.filter((sid) => essay.position.has(sid)).sort((a, b) => essay.position.get(a)! - essay.position.get(b)!);
      return byPlace(essay, mine).map(({ sid, label, count }) => (
        <a
          key={sid}
          href={href({ view: "read", edition, sentence: sid, pane: "notes" })}
          title={`${count > 1 ? `${count} sentences, from: ` : ""}${firstWords(essay.text(sid))}`}
        >
          {corpus.short(edition)} {label}
        </a>
      ));
    });
  const cited = row.citations.map((c) => c.sentence_id);
  return (
    <div id={`srcd-${row.id}`} className="sdetail">
      <div className="sdetail__about">
        {report && (
          <a href={href({ view: "questions", source: report.source, answers: true })}>
            {report.collection ? QUESTIONS.collectionGuide : report.post ? QUESTIONS.postGuide : QUESTIONS.report}<span className="srcnotes__arrow" aria-hidden="true"> →</span>
          </a>
        )}
        <PublishedArguments row={row} />
        {row.event_ids?.length && <Events ids={row.event_ids} source={row.id} />}
        {row.note && <p className="sdetail__note">{row.note}</p>}
        <dl className="sdetail__facts">
          {row.locator && (
            <>
              <dt>Part consulted</dt>
              <dd>{row.locator}</dd>
            </>
          )}
          {copy && (
            <>
              <dt>Copy read</dt>
              <dd>
                {copy}
                {row.evidence_url && (
                  <>
                    {": "}
                    <a className="out" href={row.evidence_url} target="_blank" rel="noopener">
                      the copy consulted ({host(row.evidence_url)})
                      <OutGlyph />
                    </a>
                  </>
                )}
              </dd>
            </>
          )}
          {cited.length > 0 && (
            <>
              <dt>Linked in</dt>
              <dd className="sdetail__links">{sentenceLinks(cited)}</dd>
            </>
          )}
        </dl>
      </div>
      <div className="sdetail__findings">
        {findings.length > 0 && <h3 className="sdetail__h">{EVIDENCE.places} ({findings.length})</h3>}
        {findings.length === 0 &&
          (row.mentioned_in.length > 0 ? (
            <p className="sdetail__none sdetail__links">Named in the notes on {sentenceLinks(row.mentioned_in)}</p>
          ) : (
            !row.notes.length && !row.map_uses?.length && !row.event_ids?.length && !cited.length && <p className="sdetail__none">{EVIDENCE.noUses}</p>
          ))}
        <ul className="sdetail__list">
          {findings.map((finding) => {
            const here = finding.sources.find((s) => s.id === row.id);
            return (
              <li key={finding.id} className="sfind">
                <p className="sfind__status">
                  <StatusGlyph status={finding.status} /> {STATUS[finding.status].label}
                </p>
                <p className="sfind__text">{finding.text}</p>
                {here?.locator && <p className="sfind__where">Part of this source: {here.locator}</p>}
                <p className="sdetail__links">
                  <span className="sfind__covers">Covers</span> {sentenceLinks(finding.sentence_ids)}
                </p>
              </li>
            );
          })}
        </ul>
        {row.notes.length > 0 && (
          <>
            <h3 className="sdetail__h sdetail__h--notes">{EVIDENCE.uses} ({row.notes.length})</h3>
            <NoteLinks source={row.id} notes={row.notes} corpus={corpus} />
          </>
        )}
      </div>
    </div>
  );
}
