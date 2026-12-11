// Every source, with who put it in front of the reader: the essays' authors linked some in their
// own text, and the rest were found in research for this site. Each row shows where in each essay
// the source is used; selecting a row opens what it contributes, the findings that cite it and
// the notes that cite it. Sources that only a note beside one sentence cites come last, by site.

import { useEffect, useMemo, useState } from "react";
import type { CitedRow, EditionId, NoteRef, SourceRow, Synthesis } from "../api";
import { useCited, useCorpus, useSources, useSynthesis, type Corpus } from "../corpus";
import { StatusGlyph, OutGlyph } from "../read/glyphs";
import { href, navigate, type Route } from "../router";
import { COPY, PARTY, STATUS, dayWords, host, plain } from "../words";
import { Strip } from "./Strip";
import { byPlace, firstWords, inGroups, isAdded, placeLabels, plural, provenanceWords, type Provenance } from "./where";
import "./sources.css";

const EDITIONS: EditionId[] = ["amodei", "openai"];
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function rank(row: SourceRow): number {
  return row.essay_of ? 0 : row.linked_by.length ? 1 : 2;
}

export function SourcesPage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const sources = useSources();
  const cited = useCited();
  const synthesis = useSynthesis();
  const selected = route.view === "sources" ? route.source : undefined;
  const [show, setShow] = useState<Provenance>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => {
    const rows = sources ?? [];
    return {
      all: rows.length,
      amodei: rows.filter((r) => r.linked_by.includes("amodei")).length,
      openai: rows.filter((r) => r.linked_by.includes("openai")).length,
      added: rows.filter(isAdded).length + (cited?.length ?? 0),
      cited: cited?.length ?? 0,
      both: rows.filter((r) => r.linked_by.length === 2).length,
      essays: rows.filter((r) => r.essay_of).length,
    };
  }, [sources, cited]);

  const shownCited = useMemo(() => {
    if (!cited || (show !== "all" && show !== "added")) return [];
    const words = query.trim().toLowerCase();
    if (!words) return cited;
    return cited.filter((row) => `${row.title} ${row.publisher} ${host(row.url)} ${row.notes.map((note) => note.heading).join(" ")}`.toLowerCase().includes(words));
  }, [cited, show, query]);

  const shown = useMemo(() => {
    if (!sources) return [];
    const words = query.trim().toLowerCase();
    return sources
      .filter((row) => (show === "all" ? true : show === "added" ? isAdded(row) : row.linked_by.includes(show)))
      .filter((row) => !words || `${row.title} ${host(row.url)} ${plain(row.kind)}`.toLowerCase().includes(words))
      .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
  }, [sources, show, query]);

  // A deep-linked source is always visible: widen the switch and clear the filter if they hide it.
  useEffect(() => {
    if (!selected || !sources) return;
    if (!shown.some((row) => row.id === selected)) {
      setShow("all");
      setQuery("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, sources]);

  useEffect(() => {
    if (!selected || !sources) return;
    const node = document.getElementById(`src-${selected}`);
    if (!node) return;
    const box = node.getBoundingClientRect();
    if (box.top < 60 || box.top > window.innerHeight * 0.6) node.scrollIntoView({ block: "start", behavior: reduced() ? "auto" : "smooth" });
  }, [selected, sources]);

  if (!sources || !synthesis || !cited) return <p className="app-state">Loading the sources</p>;

  const choices: { id: Provenance; label: string; n: number }[] = [
    { id: "all", label: "All", n: counts.all + counts.cited },
    { id: "amodei", label: "Linked by Amodei", n: counts.amodei },
    { id: "openai", label: "Linked by OpenAI", n: counts.openai },
    { id: "added", label: "Added for this site", n: counts.added },
  ];

  return (
    <div className="page srcp">
      <h1 className="page__title">Sources</h1>
      <p className="page__lede">
        Dario Amodei links {plural(counts.amodei, "source")} in his essay. OpenAI links {plural(counts.openai, "source")}
        {counts.both ? (counts.both === counts.openai ? (counts.both === 1 ? ", which Amodei also links" : ", all also linked by Amodei") : `, ${counts.both} of them also linked by Amodei`) : ""}.
        The other {counts.added} were found in research for this site. Of those, {counts.cited} are each cited in a note or an answer beside a
        sentence of either essay, and they come last, listed by site. The list also includes the{" "}
        {counts.essays === 2 ? "two essays" : plural(counts.essays, "essay")} themselves.
      </p>

      <div className="srcp__tools">
        <div className="seg" role="group" aria-label="Who linked the source">
          {choices.map((choice) => (
            <button key={choice.id} type="button" className="seg__side" aria-pressed={show === choice.id} onClick={() => setShow(choice.id)}>
              {choice.label} <span className="count">{choice.n}</span>
            </button>
          ))}
        </div>
        <label className="srcp__filter">
          <span className="srcp__filter-label">Filter</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title, site or kind" />
        </label>
      </div>

      <div className="srcp__list">
        <div className="srow srow--head" aria-hidden="true">
          <span className="srow__main">Source, its site and kind, and who linked it</span>
          <span className="srow__strip srow__strip--amodei">
            <span>Amodei</span>
            <span className="srow__headnote">One tick per sentence, in reading order. A tall tick is a sentence this source is used for.</span>
          </span>
          <span className="srow__strip srow__strip--openai">
            <span>OpenAI</span>
            <span className="srow__headnote">The same, for its {corpus.editions.openai.order.length} sentences</span>
          </span>
        </div>
        {shown.length === 0 && shownCited.length === 0 && <p className="srcp__empty">No source matches “{query}”.</p>}
        {inGroups(shown).map((group) => (
          <section key={group.id} className="sgroup" aria-labelledby={`sg-${group.id}`}>
            <h2 id={`sg-${group.id}`} className="sgroup__title">
              {group.name} <span className="count">{group.rows.length}</span>
            </h2>
            <ul className="sgroup__rows">
              {group.rows.map((row) => (
                <Row key={row.id} row={row} open={row.id === selected} corpus={corpus} synthesis={synthesis} />
              ))}
            </ul>
          </section>
        ))}
        {shownCited.length > 0 && (
          <section className="sgroup" aria-labelledby="sg-cited">
            <h2 id="sg-cited" className="sgroup__title">
              Cited in the notes beside a sentence <span className="count">{shownCited.length}</span>
            </h2>
            <p className="sgroup__note">
              Found in research for this site. Each backs one or more of the notes shown beside a sentence. They are listed by site.
            </p>
            <ul className="sgroup__rows">
              {shownCited.map((row) => (
                <Cited key={row.url} row={row} corpus={corpus} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

/** A note as a link to its sentence, with the place in the essay beside it. */
function NoteLinks({ notes, corpus }: { notes: NoteRef[]; corpus: Corpus }) {
  const places = { amodei: placeLabels(corpus.editions.amodei), openai: placeLabels(corpus.editions.openai) };
  return (
    <ul className="srcnotes">
      {notes.map((note) => {
        const side = corpus.editionOf(note.sentence_id) ?? "amodei";
        return (
          <li key={note.id}>
            <a href={href({ view: "read", edition: side, sentence: note.sentence_id, pane: "notes" })} title={firstWords(corpus.editions[side].text(note.sentence_id))}>
              {note.heading}
            </a>{" "}
            <span className="srcnotes__place">
              {side === "openai" ? "OpenAI " : ""}
              {places[side].get(note.sentence_id)}
            </span>
            {note.url && note.locator && (
              <> · <a className="out" href={note.url} target="_blank" rel="noopener">{note.locator}</a></>
            )}
          </li>
        );
      })}
    </ul>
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

function Cited({ row, corpus }: { row: CitedRow; corpus: Corpus }) {
  const [open, setOpen] = useState(false);
  const sides = (["amodei", "openai"] as const)
    .map((side) => ({ side, essay: corpus.editions[side], ids: row.sentence_ids.filter((sid) => corpus.editionOf(sid) === side) }))
    .filter((each) => each.ids.length > 0);
  return (
    <li className="srow srow--cited" data-open={open ? "" : undefined} data-added="">
      <div
        className="srow__line"
        onClick={(event) => {
          if (!(event.target as Element).closest("a, button")) setOpen(!open);
        }}
      >
        <div className="srow__main">
          <a className="out srow__title" href={row.url} target="_blank" rel="noopener">
            {row.title || addressWords(row.url)}
            <OutGlyph />
          </a>
          <span className="srow__meta">
            <span>{row.publisher || host(row.url)}</span>
            {row.party && <span>{PARTY[row.party].toLowerCase()}</span>}
            {row.date && <span>{dayWords(row.date)}</span>}
            <span>{plural(row.notes.length, "note")}</span>
            <button type="button" className="srow__more" aria-expanded={open} onClick={() => setOpen(!open)}>
              {open ? "Close" : row.notes.length === 1 ? "The note" : "The notes"}
            </button>
          </span>
        </div>
        <div className="srow__strip srow__strip--amodei srow__places">
          {sides.map(({ side, essay, ids }) => (
            <span key={side} className="srow__side">
              {side === "openai" && <span className="srow__whose">OpenAI</span>}
              {byPlace(essay, ids).map(({ sid, label, count }) => (
                <a key={sid} href={href({ view: "read", edition: side, sentence: sid, pane: "notes" })} title={`${count > 1 ? `${count} sentences, from: ` : ""}${firstWords(essay.text(sid))}`}>
                  {label}
                </a>
              ))}
            </span>
          ))}
        </div>
      </div>
      {open && (
        <div className="sdetail sdetail--cited">
          <NoteLinks notes={row.notes} corpus={corpus} />
        </div>
      )}
    </li>
  );
}

function Row({ row, open, corpus, synthesis }: { row: SourceRow; open: boolean; corpus: Corpus; synthesis: Synthesis }) {
  const toggle = () => navigate({ view: "sources", source: open ? undefined : row.id }, { replace: false });
  const provenance = provenanceWords(row, corpus.short);
  const added = isAdded(row);
  return (
    <li id={`src-${row.id}`} className="srow" data-open={open ? "" : undefined} data-added={added ? "" : undefined}>
      <div
        className="srow__line"
        onClick={(event) => {
          // The row body opens the detail; its links and button keep their own action.
          if (!(event.target as Element).closest("a, button")) toggle();
        }}
      >
        <div className="srow__main">
          <a className="out srow__title" href={row.url} target="_blank" rel="noopener">
            {row.title}
            <OutGlyph />
          </a>
          <span className="srow__meta">
            <span>{host(row.url)}</span>
            <span>{plain(row.kind)}</span>
            {row.finding_ids.length > 0 && <span>{plural(row.finding_ids.length, "finding")}</span>}
            {row.notes.length > 0 && <span>{plural(row.notes.length, "note")}</span>}
            <span className="srow__prov" data-added={added ? "" : undefined}>
              {provenance}
            </span>
            <button type="button" className="srow__more" aria-expanded={open} aria-controls={`srcd-${row.id}`} onClick={toggle}>
            {open ? "Close" : "Details"}
          </button>
          </span>
        </div>
        {EDITIONS.map((edition) => (
          <div key={edition} className={`srow__strip srow__strip--${edition}`}>
            <Strip edition={corpus.editions[edition]} editionId={edition} lit={row.sentence_ids} />
          </div>
        ))}
      </div>
      {open && <Detail row={row} corpus={corpus} synthesis={synthesis} />}
    </li>
  );
}

function Detail({ row, corpus, synthesis }: { row: SourceRow; corpus: Corpus; synthesis: Synthesis }) {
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
        <h3 className="sdetail__h">{findings.length ? `Findings that use it (${findings.length})` : "Where it appears"}</h3>
        {findings.length === 0 &&
          (row.mentioned_in.length > 0 ? (
            <p className="sdetail__none sdetail__links">Named in the notes on {sentenceLinks(row.mentioned_in)}</p>
          ) : (
            row.notes.length === 0 && <p className="sdetail__none">Background reading. No finding uses it.</p>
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
            <h3 className="sdetail__h sdetail__h--notes">Notes that cite it ({row.notes.length})</h3>
            <NoteLinks notes={row.notes} corpus={corpus} />
          </>
        )}
      </div>
    </div>
  );
}
