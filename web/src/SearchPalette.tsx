// Match and display the same field. The question number and the source id are
// retained so a result opens the evidence that actually contains the words.
import { useEffect, useMemo, useRef, useState } from "react";
import type { CitedRow, DatedEvent, NoteRef, SearchRow, SourceRow } from "./api";
import { useCited, useCorpus, useSearchRows, useSources, useTimeline } from "./corpus";
import { evidenceRoute, navigate } from "./router";
import { SEARCH, dayWords, host } from "./words";

export const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

function passage(text: string, label: string, priority: number, ask?: number) {
  return { text, label, priority, ask, normalized: words(text).join(" ") };
}

type Passage = ReturnType<typeof passage>;
type IndexedSource = SourceRow | CitedRow;
type Entry = { fields: Passage[] } & (
  | { row: SearchRow }
  | { source: IndexedSource; note?: NoteRef }
  | { event: DatedEvent }
);

function excerpt(text: string, tokens: string[]) {
  const parts = text.split(/([\p{L}\p{N}]+)/gu);
  const matches = parts.map((word, i) => i % 2 === 1 && tokens.some((token) => word.toLowerCase().includes(token)));
  const first = matches.indexOf(true);
  const start = Math.max(0, first - 15);
  const end = Math.min(parts.length, Math.max(start + 56, matches.lastIndexOf(true) + 15));
  return <>
    {start > 0 && "…"}
    {parts.slice(start, end).map((part, i) => matches[start + i] ? <mark key={i}>{part}</mark> : part)}
    {end < parts.length && "…"}
  </>;
}

export function buildSearchIndex(rows: SearchRow[] = [], sources: IndexedSource[] = [], events: DatedEvent[] = []) {
  const entries: Entry[] = rows.map((row) => ({
    row,
    fields: [
      passage(row.text, SEARCH.author, 6),
      passage(row.commentary, SEARCH.commentary, 4),
      ...row.questions.flatMap(({ q, a }, i) => [passage(q, SEARCH.question, 3, i + 1), passage(a, SEARCH.answer, 2, i + 1)]),
      ...row.terms.map((term) => passage(term, SEARCH.term, 1)),
    ],
  }));
  const date = (s: IndexedSource) => s.date || ("published" in s && s.published) || "";
  const newest = [...sources].sort((a, b) => date(b).localeCompare(date(a)));
  for (const source of newest) {
    entries.push({ source, fields: [passage(source.title, SEARCH.source, 5)] });
    for (const note of source.notes)
      if (note.use === "note") entries.push({ source, note, fields: [passage(note.heading, SEARCH.note, 3)] });
  }
  for (const event of [...events].reverse())
    entries.push({ event, fields: [passage(event.title, SEARCH.event, 4)] });
  return entries;
}

export function findMatches(index: Entry[], tokens: string[]) {
  if (!tokens.length) return [];
  const phrase = tokens.join(" ");
  return index.flatMap((entry) => {
    // Prefer a contiguous phrase. If the terms are split between a question
    // and its answer, show both parts and open that question.
    const candidates = entry.fields.filter((field) => tokens.some((token) => field.normalized.includes(token)));
    const score = (field: Passage) => (field.normalized.includes(phrase) ? 10 : 0) + field.priority;
    const direct = candidates.filter((field) => tokens.every((token) => field.normalized.includes(token)));
    const best = direct.sort((a, b) => score(b) - score(a))[0];
    if (best) return [{ entry, fields: [best], score: score(best), ask: best.ask }];
    const pending = new Set(tokens);
    const fields = candidates.filter((field) => {
      const count = pending.size;
      for (const word of pending) if (field.normalized.includes(word)) pending.delete(word);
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
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const index = useMemo(() => buildSearchIndex(rows, [...(sources ?? []), ...(cited ?? [])], timeline?.events), [rows, sources, cited, timeline]);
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
    if ("event" in entry) navigate({ view: "timeline", event: entry.event.id });
    else if ("row" in entry) navigate({ view: "read", edition: entry.row.edition_id, sentence: entry.row.id, pane: "notes", ask: hit.ask });
    else if (entry.note) navigate(evidenceRoute(corpus.editionOf(entry.note.sentence_id)!, entry.note));
    else navigate({ view: "sources", source: entry.source.id });
  };
  return (
    <dialog ref={dialog} className="sheet search" onClose={onClose} onClick={(event) => event.target === dialog.current && onClose()} aria-label={SEARCH.prompt}>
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
      {!hits.length ? (
        <p className="search__note" role="status">{!tokens.length ? SEARCH.help : rows && sources && cited && timeline ? SEARCH.empty : SEARCH.loading}</p>
      ) : (
        <ul className="search__list" id="search-results" role="listbox" aria-label={SEARCH.matches}>
          {hits.map(({ entry, fields }, i) => (
            <li key={"row" in entry ? entry.row.id : "event" in entry ? "event-" + entry.event.id : entry.note?.id ?? "source-" + entry.source.id} role="presentation">
              <button type="button" id={`result-${i}`} className="search__hit" role="option" tabIndex={-1} aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => open(i)}>
                <span className="search__where">
                  {"row" in entry ? <>
                    <strong>{corpus.short(entry.row.edition_id)}</strong>
                    <span className="topic" data-tone={entry.row.topic_ids[0]}>
                      <span className="topic__dot" />{corpus.topic(entry.row.topic_ids[0]).label}
                    </span>
                  </> : "event" in entry ? (
                    <strong>{entry.event.planned && `${SEARCH.planned} · `}{dayWords(entry.event.start)}</strong>
                  ) : (
                    <strong>{entry.note && `${corpus.short(corpus.editionOf(entry.note.sentence_id)!)} · `}{host(entry.source.url)}</strong>
                  )}
                  {fields[0].label}
                </span>
                {fields.map((field, j) => (
                  <span className={j ? "search__found" : "search__text"} key={j}>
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
