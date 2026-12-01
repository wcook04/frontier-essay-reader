// Every term the site defines, on one page.
//
// A term's row gives the definition the page shows over the text. Selecting the row opens the
// longer account, the source, any meaning that holds at one place only, and every sentence where
// the term is marked, so each use can be read in its place. The address holds the open term.

import { useEffect, useMemo, useRef, useState } from "react";
import type { GlossaryEntry } from "../api";
import { useCorpus } from "../corpus";
import { OutGlyph } from "../read/glyphs";
import { href, navigate, type Route } from "../router";
import { placeLabels } from "../sources/where";
import { Where, SIDES } from "../sources/Places";
import { TERM_GROUPS, host } from "../words";
import { useGlossary } from "./gloss";
import "./glossary.css";

function Term({ id, entry, open, onToggle }: { id: string; entry: GlossaryEntry; open: boolean; onToggle(): void }) {
  const corpus = useCorpus();
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (open) row.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const local = Object.entries(entry.local ?? {});
  const edition = (sid: string) => SIDES.find((side) => corpus.editions[side].marks.has(sid))!;
  return (
    <li ref={row} className="gl__row" data-open={open ? "" : undefined} id={`term-${id}`}>
      <button type="button" className="gl__head" aria-expanded={open} onClick={onToggle}>
        <span className="gl__label">{entry.label}</span>
        <span className="gl__def">{entry.definition}</span>
      </button>
      {open && (
        <div className="gl__body">
          {entry.more && <p>{entry.more}</p>}
          {local.length > 0 && (
            <ul className="gl__local">
              {local.map(([where, text]) => {
                const sid = where.split("/")[0];
                const side = edition(sid);
                const answer = where.includes("/a") ? Number(where.split("/a")[1]) : undefined;
                return (
                  <li key={where}>
                    <a href={href({ view: "read", edition: side, sentence: sid, pane: "notes", ask: answer })} title={corpus.editions[side].text(sid)}>
                      {corpus.short(side)} {placeLabels(corpus.editions[side]).get(sid)}
                    </a>{" "}
                    {text}
                  </li>
                );
              })}
            </ul>
          )}
          {(entry.places?.length ?? 0) > 0 && (
            <p className="where-line">
              <span className="where-line__lead">Used at</span> <Where ids={entry.places!} />
            </p>
          )}
          {entry.source && (
            <p className="gl__source">
              <a className="out" href={entry.source.url} target="_blank" rel="noopener">
                {entry.source.title || host(entry.source.url)}
                <OutGlyph />
              </a>
              {entry.locator && <span>{entry.locator}</span>}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

export function GlossaryPage({ route }: { route: Route }) {
  const glossary = useGlossary();
  const wanted = route.view === "glossary" ? route.term : undefined;
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(wanted ?? null);
  useEffect(() => setOpen(wanted ?? null), [wanted]);

  const entries = useMemo(
    () => Object.entries(glossary ?? {}).sort(([, a], [, b]) => a.label.localeCompare(b.label, "en", { sensitivity: "base" })),
    [glossary],
  );
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    const kinds = TERM_GROUPS.find((each) => each.id === group)?.kinds;
    return entries.filter(
      ([id, entry]) =>
        id === open ||
        ((!kinds || kinds.includes(entry.kind ?? "term")) && (!words || entry.label.toLowerCase().includes(words) || entry.forms.some((form) => form.toLowerCase().includes(words)) || entry.definition.toLowerCase().includes(words))),
    );
  }, [entries, group, query, open]);

  if (!glossary) return <p className="app-state">Loading</p>;
  const toggle = (id: string) => () => {
    const next = open === id ? null : id;
    setOpen(next);
    navigate({ view: "glossary", term: next ?? undefined }, { replace: true });
  };

  return (
    <div className="page glp">
      <h1 className="page__title">
        Glossary <span className="count num">{entries.length}</span>
      </h1>
      <p className="page__lede">
        Every term, person, organisation, law and document the site defines. In the essays and the notes, a dotted line under a word marks one of these. Point at the word to read its definition where you are, or select a row here to see every sentence that uses it.
      </p>
      <div className="glp__tools">
        <div className="seg" role="group" aria-label="Kind of entry">
          <button type="button" className="seg__side" aria-pressed={!group} onClick={() => setGroup(null)}>
            All
          </button>
          {TERM_GROUPS.map((each) => (
            <button key={each.id} type="button" className="seg__side" aria-pressed={group === each.id} onClick={() => setGroup(group === each.id ? null : each.id)}>
              {each.label} <span className="count">{entries.filter(([, entry]) => each.kinds.includes(entry.kind ?? "term")).length}</span>
            </button>
          ))}
        </div>
        <label className="glp__filter">
          <span>Filter</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="A word or a name" />
        </label>
      </div>
      {shown.length === 0 && <p className="glp__empty">No term matches.</p>}
      <ul className="gl">
        {shown.map(([id, entry]) => (
          <Term key={id} id={id} entry={entry} open={open === id} onToggle={toggle(id)} />
        ))}
      </ul>
    </div>
  );
}
