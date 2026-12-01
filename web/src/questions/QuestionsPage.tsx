// Every question answered under a sentence, in reading order. A question is a link to its
// sentence with the answer open. The kinds of reader (economics, law, security and so on) are a
// filter: a question with no kind is one any reader would ask.

import { useMemo, useState } from "react";
import type { EditionId, ReaderKind } from "../api";
import { useCorpus, useSearchRows } from "../corpus";
import { href, navigate, type Route } from "../router";
import { placeLabels } from "../sources/where";
import { READER } from "../words";
import "./questions.css";

const KINDS = Object.keys(READER) as Exclude<ReaderKind, "">[];
const SIDES: EditionId[] = ["amodei", "openai"];

interface Asked {
  sid: string;
  edition: EditionId;
  n: number;
  q: string;
  for: ReaderKind;
  topic: string;
}

export function QuestionsPage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const rows = useSearchRows(true);
  const reader = route.view === "questions" ? route.reader : undefined;
  const only = route.view === "questions" ? route.edition : undefined;
  const [query, setQuery] = useState("");

  const all = useMemo<Asked[]>(
    () => (rows ?? []).flatMap((row) => row.questions.map((each, index) => ({ sid: row.id, edition: row.edition_id, n: index + 1, q: each.q, for: each.for, topic: row.topic_ids[0] }))),
    [rows],
  );
  const counts = useMemo(() => {
    const out = new Map<ReaderKind, number>();
    for (const each of all) out.set(each.for, (out.get(each.for) ?? 0) + 1);
    return out;
  }, [all]);
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return all.filter((each) => (!reader || each.for === reader) && (!only || each.edition === only) && (!words || each.q.toLowerCase().includes(words)));
  }, [all, reader, only, query]);

  if (!rows) return <p className="app-state">Loading</p>;
  const go = (next: { reader?: ReaderKind; edition?: EditionId }) => navigate({ view: "questions", reader, edition: only, ...next }, { replace: true });

  return (
    <div className="page qsp">
      <h1 className="page__title">Questions</h1>
      <p className="page__lede">
        {all.length} questions a reader would ask while reading the two essays. Each is answered beside its sentence, and an answer that gives a figure or a date names its source. Select a question to read its answer.
      </p>

      <div className="qsp__tools">
        <div className="seg" role="group" aria-label="Kind of reader">
          <button type="button" className="seg__side" aria-pressed={!reader} onClick={() => go({ reader: undefined })}>
            All <span className="count">{all.length}</span>
          </button>
          {KINDS.filter((kind) => counts.get(kind)).map((kind) => (
            <button key={kind} type="button" className="seg__side" aria-pressed={reader === kind} title={`Questions a reader with a background in ${READER[kind].toLowerCase()} would ask`} onClick={() => go({ reader: reader === kind ? undefined : kind })}>
              {READER[kind]} <span className="count">{counts.get(kind)}</span>
            </button>
          ))}
        </div>
        <div className="seg" role="group" aria-label="Essay">
          <button type="button" className="seg__side" aria-pressed={!only} onClick={() => go({ edition: undefined })}>
            Both essays
          </button>
          {SIDES.map((id) => (
            <button key={id} type="button" className="seg__side" aria-pressed={only === id} onClick={() => go({ edition: only === id ? undefined : id })}>
              {corpus.short(id)}
            </button>
          ))}
        </div>
        <label className="qsp__filter">
          <span>Filter</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="A word in the question" />
        </label>
      </div>

      {shown.length === 0 && <p className="qsp__empty">No question matches.</p>}

      {SIDES.filter((id) => !only || only === id).map((id) => {
        const edition = corpus.editions[id];
        const mine = shown.filter((each) => each.edition === id);
        if (!mine.length) return null;
        const places = placeLabels(edition);
        // Group by the essay's parts, in reading order; the footnotes come last.
        const groups = new Map<string, { title: string; rows: Asked[] }>();
        for (const each of mine) {
          const section = edition.sectionOf(each.sid);
          const key = section?.id ?? "footnotes";
          if (!groups.has(key)) groups.set(key, { title: section?.title ?? "Footnotes", rows: [] });
          groups.get(key)!.rows.push(each);
        }
        return (
          <section key={id} className="qsp__essay">
            <h2 className="page__h2">
              {edition.info.title} <span className="qsp__by">{corpus.short(id)}</span> <span className="count num">{mine.length}</span>
            </h2>
            {[...groups].map(([key, group]) => (
              <div key={key} className="qsp__group">
                <h3 className="qsp__part">{group.title}</h3>
                <ul className="qsp__list">
                  {group.rows.map((each) => (
                    <li key={`${each.sid}?${each.n}`}>
                      <a className="qsp__row" href={href({ view: "read", edition: id, sentence: each.sid, pane: "notes", ask: each.n })} title={edition.text(each.sid)}>
                        <span className="qsp__place num">
                          <span className="topic__dot" data-tone={each.topic} />
                          {places.get(each.sid)}
                        </span>
                        <span className="qsp__q">{each.q}</span>
                        {each.for && <span className="qsp__for">{READER[each.for]}</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
