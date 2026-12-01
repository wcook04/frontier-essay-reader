// What to know before reading, and every term the site defines.
//
// The first part is short pieces of background: what a newcomer needs before the first sentence,
// then a few pieces for people who know one field (machine learning, security, economics) and
// want the rest. Each piece links the sentences where it matters.
//
// The second part is the glossary. A term's row gives the definition the page shows over the
// text, and opens to the longer account, the source, any meaning that holds at one place only,
// and every sentence where the term is marked, so each use can be read in its place.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Edition, EditionId, GlossaryEntry } from "../api";
import { useCorpus, usePrimer } from "../corpus";
import { useGlossary } from "../glossary/gloss";
import { OutGlyph } from "../read/glyphs";
import { href, navigate, type Route } from "../router";
import { placeLabels } from "../sources/where";
import { PRIMER_FOR, TERM_GROUPS, host } from "../words";
import "./background.css";

const SIDES: EditionId[] = ["amodei", "openai"];

/** Sentences as links to their places, grouped by essay: "Amodei ¶3, ¶5. OpenAI ¶2." */
function Where({ ids }: { ids: readonly string[] }) {
  const corpus = useCorpus();
  const side = (edition: Edition) => {
    const labels = placeLabels(edition);
    const mine = ids.filter((id) => edition.marks.has(id));
    // One link a paragraph: the first sentence of each place.
    const first = new Map<string, string>();
    for (const id of mine) if (!first.has(labels.get(id) ?? id)) first.set(labels.get(id) ?? id, id);
    return [...first];
  };
  return (
    <>
      {SIDES.map((id) => {
        const edition = corpus.editions[id];
        const places = side(edition);
        if (!places.length) return null;
        return (
          <span key={id} className="bg__where">
            <span className="bg__essay">{corpus.short(id)}</span>
            {places.map(([label, sid]) => (
              <a key={sid} href={href({ view: "read", edition: id, sentence: sid, pane: "notes" })} title={edition.text(sid)}>
                {label}
              </a>
            ))}
          </span>
        );
      })}
    </>
  );
}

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
            <p className="gl__places">
              <span className="gl__lead">Used at</span> <Where ids={entry.places!} />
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

export function BackgroundPage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const primer = usePrimer();
  const glossary = useGlossary();
  const wanted = route.view === "background" ? route.term : undefined;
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

  if (!primer || !glossary) return <p className="app-state">Loading</p>;
  const everyone = primer.pieces.filter((piece) => piece.for === "newcomer");
  const fields = primer.readers.filter((reader) => reader !== "newcomer" && primer.pieces.some((piece) => piece.for === reader));
  const toggle = (id: string) => () => {
    const next = open === id ? null : id;
    setOpen(next);
    navigate({ view: "background", term: next ?? undefined }, { replace: true });
  };

  return (
    <div className="page bg">
      <h1 className="page__title">Background</h1>
      <p className="page__lede">
        The two essays were written for people who already follow AI policy. This page is what they assume you know: each argument in ten sentences, {everyone.length} short pieces to read first, and every term the site defines, with each sentence where it is used.
      </p>

      {SIDES.some((id) => primer.in_ten[id]) && (
        <>
          <h2 className="page__h2">What each essay argues, in ten sentences</h2>
          <div className="bg__args">
            {SIDES.filter((id) => primer.in_ten[id]).map((id) => (
              <section key={id}>
                <h3 className="bg__reader">
                  <a href={href({ view: "read", edition: id, pane: "notes" })}>{corpus.editions[id].info.title}</a>
                </h3>
                <ol className="bg__ten">
                  {primer.in_ten[id]!.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
          <p className="bg__note">
            These follow the <a href={href({ view: "map" })}>reasoning map</a>, which shows each claim and what it rests on. Where the two arguments meet is on the <a href={href({ view: "compare" })}>Compare</a> page.
          </p>
        </>
      )}

      <h2 className="page__h2">Before you read</h2>
      <ol className="bg__pieces">
        {everyone.map((piece) => (
          <li key={piece.title} className="bg__piece">
            <h3 className="bg__title">{piece.title}</h3>
            <p className="bg__text">{piece.text}</p>
            <p className="bg__foot">
              <span className="gl__lead">Matters at</span> <Where ids={piece.sentences.map((each) => each.id)} />
            </p>
          </li>
        ))}
      </ol>

      <h2 className="page__h2">If you know one of these fields</h2>
      <p className="bg__note">Pieces written for people who work in one field and want what the others would tell them.</p>
      {fields.map((reader) => (
        <section key={reader} className="bg__field">
          <h3 className="bg__reader">{PRIMER_FOR[reader as keyof typeof PRIMER_FOR]}</h3>
          <ol className="bg__pieces">
            {primer.pieces
              .filter((piece) => piece.for === reader)
              .map((piece) => (
                <li key={piece.title} className="bg__piece">
                  <h4 className="bg__title">{piece.title}</h4>
                  <p className="bg__text">{piece.text}</p>
                  <p className="bg__foot">
                    <span className="gl__lead">Matters at</span> <Where ids={piece.sentences.map((each) => each.id)} />
                  </p>
                </li>
              ))}
          </ol>
        </section>
      ))}

      <h2 className="page__h2" id="glossary">
        Glossary <span className="count num">{entries.length}</span>
      </h2>
      <p className="bg__note">A dotted line under a word in the essays or in the explanations marks one of these. Point at the word to read its definition where you are.</p>
      <div className="qsp__tools">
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
        <label className="qsp__filter">
          <span>Filter</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="A word or a name" />
        </label>
      </div>
      {shown.length === 0 && <p className="qsp__empty">No term matches.</p>}
      <ul className="gl">
        {shown.map(([id, entry]) => (
          <Term key={id} id={id} entry={entry} open={open === id} onToggle={toggle(id)} />
        ))}
      </ul>
    </div>
  );
}
