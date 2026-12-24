// Match and display the same field. The question number and the source id are
// retained so a result opens the evidence that actually contains the words.
import { useEffect, useMemo, useRef, useState } from "react";
import type { CitedRow, DatedEvent, Followup, Graph, NoteRef, SearchRow, SourceRow } from "./api";
import { useCited, useCorpus, useGraph, useSearchRows, useSources, useTimeline } from "./corpus";
import { stayInside } from "./keys";
import { useLayer } from "./way/layers";
import { evidenceRoute, navigate, type QuestionKey, type Route } from "./router";
import { QUESTIONS, SEARCH, MAP_EVIDENCE, TIMELINE, dayWords, host } from "./words";

const fold = (text: string) => text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/×/g, "x");
// A time or decimal score is one search term. Retain the original text for display.
const term = /[\p{L}\p{N}]+(?:[.:]\p{N}+)*×?/gu;
const splitTerms = new RegExp(`(${term.source})`, "gu");
// Keep saved searches for the spelling used before OpenAI’s follow-up.
export const words = (text: string) => (text.replace(/\bEIM1\b/gi, "EIM-1").match(term) ?? []).map(fold);

export function includesTerm(terms: string, token: string) {
  return /^\d+(?:[.:]\d+)+$/.test(token) ? ` ${terms} `.includes(` ${token} `) : terms.includes(token);
}

function passage(text: string, label: string, priority: number, ask?: QuestionKey, essay = false) {
  return { text, label, priority, ask, essay, normalized: words(text).join(" ") };
}

type Passage = ReturnType<typeof passage>;
type IndexedSource = SourceRow | CitedRow;
type Entry = { fields: Passage[] } & (
  | { row: SearchRow; question?: QuestionKey }
  | { source: IndexedSource; note?: NoteRef }
  | { event: DatedEvent }
  | { target: Extract<Route, {view: "map" | "compare" | "timeline"}>; key: string; sid?: string; /** Shown above a passage that does not name the claim. */ title?: string }
);

// Words so common that marking them hides the ones the reader is looking for.
const COMMON = new Set("a an and are as at be but by for from has have how in is it its not of on or that the their they this to was what when which who will with would".split(" "));

/** The words of a search worth marking: all but the common ones, unless it has no others. */
export function worthMarking(tokens: string[]): string[] {
  const rare = tokens.filter((token) => !COMMON.has(token));
  return rare.length ? rare : tokens;
}

/** Which words of a text to mark. A term marks the words it begins ("top", "tops"). Only where it
 *  begins none does it mark the words that contain it ("stop"). */
export function marked(parts: string[], tokens: string[]): boolean[] {
  const folded = parts.map((word, i) => (i % 2 === 1 ? fold(word) : ""));
  const out = parts.map(() => false);
  for (const token of worthMarking(tokens)) {
    const begins = folded.some((word) => word.startsWith(token));
    folded.forEach((word, i) => {
      if (word && (begins ? word.startsWith(token) : includesTerm(word, token))) out[i] = true;
    });
  }
  return out;
}

export function excerpt(text: string, tokens: string[], full = false) {
  const parts = text.split(splitTerms);
  const matches = marked(parts, tokens);
  const first = matches.indexOf(true);
  const start = full ? 0 : Math.max(0, first - 15);
  const end = full ? parts.length : Math.min(parts.length, Math.max(start + 56, matches.lastIndexOf(true) + 15));
  return <>
    {start > 0 && "…"}
    {parts.slice(start, end).map((part, i) => matches[start + i] ? <mark key={i}>{part}</mark> : part)}
    {end < parts.length && "…"}
  </>;
}

export function buildSearchIndex(rows: SearchRow[] = [], sources: IndexedSource[] = [], events: DatedEvent[] = [], graph?: Graph, followups: Record<string, Followup> = {}, keyEvents: Record<string, string> = {}) {
  // Keep each question and its answer together. Words in two unrelated
  // answers under one sentence must never lead the reader to the first one.
  const entries: Entry[] = [];
  for (const row of rows) {
    entries.push({ row, fields: [
      passage(row.text, SEARCH.author, 6, undefined, true),
      passage(row.commentary, SEARCH.commentary, 4),
      ...row.terms.map((term) => passage(term, SEARCH.term, 1)),
    ] });
    if (row.check) entries.push({ row, question: "check",
      fields: [passage(row.check.q, QUESTIONS.checks, 3, "check"), passage(row.check.a, QUESTIONS.checks, 2, "check")] });
    row.questions.forEach(({ q, a }, i) => entries.push({ row, question: i + 1,
      fields: [passage(q, SEARCH.question, 3, i + 1), passage(a, SEARCH.answer, 2, i + 1)] }));
  }
  const notes = new Map(rows.flatMap((row) => (row.notes ?? []).map((note) => [note.id, note] as const)));
  const date = (s: IndexedSource) => s.date || ("published" in s && s.published) || "";
  const newest = [...sources].sort((a, b) => date(b).localeCompare(date(a)));
  for (const source of newest) {
    entries.push({ source, fields: [passage(source.title, SEARCH.source, 5)] });
    for (const note of source.notes) {
      const fields: Passage[] = [];
      if (note.use === "note") {
        fields.push(passage(note.heading, SEARCH.note, 3));
        const body = notes.get(note.id);
        if (body) fields.push(passage(body.tells, SEARCH.note, 2), passage(body.text, SEARCH.note, 2));
      }
      if (note.locator) fields.push(passage(note.locator, SEARCH.locator, 1));
      if (fields.length) entries.push({ source, note, fields });
    }
  }
  for (const event of [...events].reverse())
    entries.push({ event, fields: [passage(event.title, SEARCH.event, 4), passage(event.text, SEARCH.event, 2),
      passage(event.limit, SEARCH.event, 2), ...(keyEvents[event.id] ? [passage(keyEvents[event.id], TIMELINE.keyLabel, 2)] : [])] });
  for (const [event, note] of Object.entries(followups)) {
    entries.push({ key: "later-" + event, target: { view: "timeline", later: true, event },
      fields: [passage(note.title, TIMELINE.later, 5), passage(note.text, TIMELINE.later, 3)] });
  }
  if (graph) {
    // A reader may search for the author's phrase, which a claim's title need not repeat.
    const text = new Map(rows.map((row) => [row.id, row.text]));
    for (const [id, claim] of Object.entries(graph.nodes)) {
      entries.push({ target: { view: "map", claim: id }, key: "claim-" + id, sid: claim.sentence_ids[0], title: claim.title,
        fields: [passage(claim.title, SEARCH.claim, 5), passage(claim.text, SEARCH.claim, 3),
          ...claim.sentence_ids.flatMap((sid) => text.has(sid) ? [passage(text.get(sid)!, SEARCH.claim, 5, undefined, true)] : [])] });
      if (claim.assessment) entries.push({
        target: { view: "map", claim: id, panel: "evidence" }, key: "assessment-" + id, sid: claim.sentence_ids[0],
        fields: [passage(claim.assessment.map((part) => part.text).join(" "), MAP_EVIDENCE.assessment, 3)],
      });
      // Keep the attribution and the position together. A single publication
      // may give reasons both to accept and to qualify one claim.
      for (const side of ["for", "against"] as const) {
        for (const voice of claim[side === "for" ? "case_for" : "case_against"] ?? []) {
          const label = MAP_EVIDENCE.title(MAP_EVIDENCE.sides[side], claim.title);
          entries.push({
            target: { view: "map", claim: id, panel: "evidence", voice: voice.id }, key: "voice-" + voice.id,
            fields: [passage(voice.who, label, 4), passage(voice.says, label, 3), passage(voice.locator, label, 1),
              passage(voice.source_title, label, 1), passage(voice.role, label, 1)],
          });
        }
      }
    }
    for (const edge of graph.edges) {
      if (edge.comparison_id) continue;
      entries.push({
        target: { view: "map", panel: "links", claim: edge.from, link: edge.to },
        key: "link-" + edge.from + ">" + edge.to, sid: graph.nodes[edge.from].sentence_ids[0],
        fields: [passage(edge.reads_as, SEARCH.link, 5), ...(edge.commentary ? [passage(edge.commentary, SEARCH.link, 3)] : [])],
      });
    }
    for (const point of graph.comparisons) {
      for (const pair of point.pairs ?? []) {
        entries.push({ target: { view: "compare", row: point.id, pair: pair.id }, key: "pair-" + pair.id,
          fields: [passage(pair.label, SEARCH.pair, 5), passage(pair.reading, SEARCH.pair, 3)] });
        if (pair.test) entries.push({ target: { view: "compare", row: point.id, pair: pair.id, test: true }, key: "test-" + pair.id,
          fields: [passage(pair.test.question, SEARCH.test, 5), passage(pair.test.reason, SEARCH.test, 3)] });
      }
      entries.push({ target: { view: "compare", row: point.id }, key: "point-" + point.id,
        fields: [passage(point.title, SEARCH.comparison, 5), passage(point.crux, SEARCH.comparison, 4),
          ...Object.values(point.answer).map((text) => passage(text, SEARCH.comparison, 3)),
          ...Object.values(point.said_elsewhere ?? {}).map((said) => passage(said.text, SEARCH.comparison, 2))] });
      // Keep dates, figures and locators on their own account. Two sources
      // for the same comparison need not agree, even about the date.
      for (const item of point.elsewhere) {
        const ref = (item.source_index ?? 0) + 1;
        entries.push({ key: `record-${point.id}-${item.event_id}-${ref}-${item.edition}`,
          target: { view: "timeline", row: point.id, event: item.event_id, ref,
            pair: item.pair_ids?.length === 1 ? item.pair_ids[0] : undefined },
          fields: [passage(item.text, SEARCH.outside, 2),
            ...(item.locator ? [passage(item.locator, SEARCH.locator, 1)] : [])] });
      }
    }
  }
  return entries;
}

export function findMatches(index: Entry[], tokens: string[]) {
  if (!tokens.length) return [];
  const phrase = tokens.join(" ");
  return index.flatMap((entry) => {
    // Prefer a contiguous phrase. If the terms are split between a question
    // and its answer, show both parts and open that question.
    const candidates = entry.fields.filter((field) => tokens.some((token) => includesTerm(field.normalized, token)));
    const score = (field: Passage) => (field.normalized.includes(phrase) ? 10 : 0) + field.priority;
    const direct = candidates.filter((field) => tokens.every((token) => includesTerm(field.normalized, token)));
    const best = direct.sort((a, b) => score(b) - score(a))[0];
    if (best) return [{ entry, fields: [best], score: score(best), ask: best.ask }];
    const pending = new Set(tokens);
    const fields = candidates.filter((field) => {
      const count = pending.size;
      for (const word of pending) if (includesTerm(field.normalized, word)) pending.delete(word);
      return count !== pending.size;
    });
    return pending.size ? [] : [{ entry, fields, score: 0, ask: fields.find((field) => field.ask)?.ask }];
  }).sort((a, b) => b.score - a.score).slice(0, 24);
}

export function SearchPalette({ onClose }: { onClose(): void }) {
  const corpus = useCorpus();
  const rows = useSearchRows(true);
  const sources = useSources();
  const cited = useCited();
  const timeline = useTimeline();
  const graph = useGraph();
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useLayer(true, onClose, { modal: true });
  const index = useMemo(() => buildSearchIndex(rows, [...(sources ?? []), ...(cited ?? [])], timeline?.events, graph, timeline?.followups, timeline?.key_events), [rows, sources, cited, timeline, graph]);
  const tokens = useMemo(() => words(query), [query]);
  const hits = useMemo(() => findMatches(index, tokens), [index, tokens]);
  const active = hits[at] ? `result-${at}` : undefined;
  useEffect(() => {
    if (active) document.getElementById(active)?.scrollIntoView({ block: "nearest" });
  }, [active, query]);
  const open = (i: number) => {
    const hit = hits[i];
    if (!hit) return;
    onClose();
    const { entry } = hit;
    if ("target" in entry) navigate(entry.target);
    else if ("event" in entry) navigate({ view: "timeline", event: entry.event.id });
    else if ("row" in entry) navigate({ view: "read", edition: entry.row.edition_id, sentence: entry.row.id, pane: "notes", ask: hit.ask });
    else if (entry.note) navigate(evidenceRoute(corpus.editionOf(entry.note.sentence_id)!, entry.note));
    else navigate({ view: "sources", source: entry.source.id });
  };
  return (
    <dialog ref={dialog} className="sheet search" onClose={onClose} onClick={(event) => event.target === dialog.current && onClose()} onKeyDown={(event) => stayInside(event, dialog.current)} aria-label={SEARCH.prompt}>
      <div className="search__top">
      <input
        className="search__field" type="search" role="combobox" aria-autocomplete="list"
        aria-expanded={!!hits.length} aria-controls={hits.length ? "search-results" : undefined} aria-activedescendant={active}
        placeholder={SEARCH.prompt} aria-label={SEARCH.prompt}
        autoFocus value={query}
        onChange={(event) => { setAt(0); setQuery(event.target.value); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && hits.length) setAt((n) => Math.min(hits.length - 1, n + 1));
          else if (event.key === "ArrowUp") setAt((n) => Math.max(0, n - 1));
          else if (event.key === "Enter") open(at);
          else return;
          event.preventDefault();
        }}
      />
      <button type="button" className="control search__close" onClick={onClose}>{SEARCH.close}</button>
      </div>
      {!hits.length ? (
        <p className="search__note" role="status">{!tokens.length ? SEARCH.help : rows && sources && cited && timeline && graph ? SEARCH.empty : SEARCH.loading}</p>
      ) : (
        <ul className="search__list" id="search-results" role="listbox" aria-label={SEARCH.matches}>
          {hits.map(({ entry, fields }, i) => (
            <li key={"target" in entry ? entry.key : "row" in entry ? `${entry.row.id}?${entry.question ?? ""}` : "event" in entry ? "event-" + entry.event.id : entry.note?.id ?? "source-" + entry.source.id} role="presentation">
              <button type="button" id={`result-${i}`} className="search__hit" role="option" tabIndex={-1} aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => open(i)}>
                <span className="search__where">
                  {"row" in entry ? <>
                    <strong>{corpus.short(entry.row.edition_id)}</strong>
                    <span className="topic" data-tone={entry.row.topic_ids[0]}>
                      <span className="topic__dot" />{corpus.topic(entry.row.topic_ids[0]).label}
                    </span>
                  </> : "target" in entry ? (
                    <strong>{entry.target.view === "timeline" ? (entry.target.later ? TIMELINE.later : SEARCH.event)
                      : entry.target.view === "map" && entry.target.voice ? MAP_EVIDENCE.voice : entry.sid ? corpus.short(corpus.editionOf(entry.sid)!) : SEARCH.both}</strong>
                  ) : "event" in entry ? (
                    <strong>{entry.event.planned && `${SEARCH.planned} · `}{dayWords(entry.event.start)}</strong>
                  ) : (
                    <strong>{entry.note && `${corpus.short(corpus.editionOf(entry.note.sentence_id)!)} · `}{host(entry.source.url)}</strong>
                  )}
                  {fields[0].label !== TIMELINE.later && fields[0].label}
                </span>
                {"target" in entry && entry.title && entry.title !== fields[0].text && <span className="search__text">{entry.title}</span>}
                {fields.map((field, j) => (
                  <span className={j ? "search__found" : "search__text"} data-essay={field.essay ? "" : undefined} key={j}>
                    {j > 0 && <strong>{field.label} · </strong>}{excerpt(field.text, tokens)}
                  </span>
                ))}
              </button>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  );
}
