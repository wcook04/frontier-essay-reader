// Search both essays: the authors' sentences first, then the explanation beside each sentence and
// the questions answered under it. A hit found outside the author's words shows where it was found.
// The index is fetched when the palette first opens.

import { useEffect, useMemo, useRef, useState } from "react";
import { useCorpus, useSearchRows } from "./corpus";
import { navigate } from "./router";

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

export function SearchPalette({ onClose }: { onClose(): void }) {
  const corpus = useCorpus();
  const rows = useSearchRows(true);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const hits = useMemo(() => {
    const tokens = words(query);
    if (!rows || !tokens.length) return [];
    const phrase = tokens.join(" ");
    const scored: { score: number; index: number }[] = [];
    rows.forEach((row, index) => {
      const author = words(row.text).join(" ");
      const note = words(`${row.commentary} ${row.questions.map((each) => each.q).join(" ")} ${row.terms.join(" ")}`).join(" ");
      if (!tokens.every((token) => author.includes(token) || note.includes(token))) return;
      scored.push({ score: author.includes(phrase) ? 2 : note.includes(phrase) ? 1 : 0, index });
    });
    return scored.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 14).map(({ index }) => rows[index]);
  }, [rows, query]);
  useEffect(() => setAt(0), [query]);
  // For a hit whose words are not all in the author's sentence: the question that has them, or the start of the explanation.
  const found = (row: (typeof hits)[number]): string => {
    const tokens = words(query);
    const author = words(row.text).join(" ");
    if (tokens.every((token) => author.includes(token))) return "";
    const asked = row.questions.find((each) => tokens.some((token) => each.q.toLowerCase().includes(token)));
    if (asked) return asked.q;
    const start = row.commentary.split(/(?<=[.?!])\s/)[0];
    return start;
  };
  const open = (index: number) => {
    const hit = hits[index];
    if (!hit) return;
    onClose();
    navigate({ view: "read", edition: hit.edition_id, sentence: hit.id, pane: "notes" });
  };
  return (
    <dialog ref={dialog} className="sheet search" onClose={onClose} onClick={(event) => event.target === dialog.current && onClose()} aria-label="Search both essays">
      <input
        className="search__field"
        type="search"
        placeholder="Search both essays and their notes"
        aria-label="Search both essays and their notes"
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") setAt((n) => Math.min(hits.length - 1, n + 1));
          else if (event.key === "ArrowUp") setAt((n) => Math.max(0, n - 1));
          else if (event.key === "Enter") open(at);
          else return;
          event.preventDefault();
        }}
      />
      {query.trim() === "" ? (
        <p className="search__note">Type a word or a phrase. Matches in the essays come first, then matches in the explanations and questions.</p>
      ) : hits.length === 0 ? (
        <p className="search__note">{rows ? "No sentence or note has all of those words." : "Loading the index"}</p>
      ) : (
        <ul className="search__list" role="listbox" aria-label="Matching sentences">
          {hits.map((hit, index) => (
            <li key={hit.id} role="presentation">
              <button type="button" className="search__hit" role="option" aria-selected={index === at} onMouseEnter={() => setAt(index)} onClick={() => open(index)}>
                <span className="search__where">
                  <strong>{corpus.short(hit.edition_id)}</strong>
                  <span className="topic" data-tone={hit.topic_ids[0]}>
                    <span className="topic__dot" />
                    {corpus.topic(hit.topic_ids[0]).label}
                  </span>
                </span>
                <span className="search__text">{hit.text}</span>
                {found(hit) && <span className="search__found">{found(hit)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  );
}
