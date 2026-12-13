// What the two essays assume you already know, as a short list.
//
// Each piece of background is one row: its title and its first sentence. Selecting the row opens
// the whole piece and the sentences in the essays where it matters. The pieces for a newcomer come
// first, then the pieces for people who know one field, each with the field's name at the end of
// its row. Last, each essay's argument in ten sentences, behind a row of its own.
//
// The glossary is a page of its own (glossary/GlossaryPage.tsx).

import { useEffect, useState, type ReactNode } from "react";
import type { EditionId, PrimerDoc } from "../api";
import { useCorpus, usePrimer } from "../corpus";
import { href, type Route } from "../router";
import { Where, SIDES } from "../sources/Places";
import { PRIMER_FOR } from "../words";
import "./background.css";

/** A piece's first sentence, and the rest of it. */
function lead(text: string): [string, string] {
  const cut = text.match(/^(.+?[.?!])\s+(?=[A-Z‘“])/);
  return cut ? [cut[1], text.slice(cut[0].length)] : [text, ""];
}

const Mark = ({ open }: { open: boolean }) => (
  <svg className="bg__mark" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
    <path d={open ? "M2.5 6h7" : "M2.5 6h7M6 2.5v7"} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

function Row({ id, title, first, tag, essay, open, onToggle, children }: { id: string; title: string; first: string; tag?: string; /** The essay a row of ten sentences is of. */ essay?: EditionId; open: boolean; onToggle(): void; children: ReactNode }) {
  return (
    <li className="bg__row" id={id} data-open={open ? "" : undefined}>
      <button type="button" className="bg__head" aria-expanded={open} onClick={onToggle}>
        <span className="bg__title">{title}</span>
        <span className="bg__first" data-numbered={essay ? "" : undefined}>
          {first}
        </span>
        {tag && (
          <span className="bg__tag" data-essay={essay}>
            {tag}
          </span>
        )}
        <Mark open={open} />
      </button>
      {open && <div className="bg__body">{children}</div>}
    </li>
  );
}

export function BackgroundPage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const primer = usePrimer();
  const wanted = route.view === "background" && route.piece !== undefined ? `piece-${route.piece}` : null;
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set(wanted ? [wanted] : []));
  useEffect(() => {
    if (wanted) setOpen(new Set([wanted]));
  }, [wanted]);
  // A linked piece is brought into view once, when the page has its rows.
  useEffect(() => {
    if (wanted && primer) document.getElementById(wanted)?.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!primer]);

  if (!primer) return <p className="app-state">Loading</p>;
  const toggle = (id: string) => () =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const pieces = primer.pieces.map((piece, index) => ({ piece, id: `piece-${index}` }));
  const everyone = pieces.filter(({ piece }) => piece.for === "newcomer");
  const fields = primer.readers.filter((reader) => reader !== "newcomer");
  const byField = fields.flatMap((reader) => pieces.filter(({ piece }) => piece.for === reader));
  const essays = SIDES.filter((id) => primer.in_ten[id]?.length);

  const piece = ({ piece, id }: { piece: PrimerDoc["pieces"][number]; id: string }, tag?: string) => {
    const [first, rest] = lead(piece.text);
    return (
      <Row key={id} id={id} title={piece.title} first={first} tag={tag} open={open.has(id)} onToggle={toggle(id)}>
        {rest && <p className="bg__text">{rest}</p>}
        <p className="where-line">
          <span className="where-line__lead">Matters at</span> <Where ids={piece.sentences.map((each) => each.id)} />
        </p>
      </Row>
    );
  };

  return (
    <div className="page bg">
      <h1 className="page__title">Background</h1>
      <p className="page__lede">
        What the two essays assume you already know, in short pieces. Select a line to read the whole piece and to see where it matters in each essay. Every term the site defines is in the <a href={href({ view: "glossary" })}>glossary</a>.
      </p>

      <h2 className="bg__h">
        Before you read <span className="count num">{everyone.length}</span>
      </h2>
      <ol className="bg__list">{everyone.map((each) => piece(each))}</ol>

      {byField.length > 0 && (
        <>
          <h2 className="bg__h">
            If you know one of these fields <span className="count num">{byField.length}</span>
          </h2>
          <ol className="bg__list bg__list--tagged">{byField.map((each) => piece(each, PRIMER_FOR[each.piece.for as keyof typeof PRIMER_FOR]))}</ol>
        </>
      )}

      {essays.length > 0 && (
        <>
          <h2 className="bg__h">Each argument in ten sentences</h2>
          <ol className="bg__list bg__list--tagged">
            {essays.map((id) => {
              const lines = primer.in_ten[id]!;
              return (
                <Row key={id} id={`ten-${id}`} title={corpus.editions[id].info.title} first={lines[0]} tag={corpus.short(id)} essay={id} open={open.has(`ten-${id}`)} onToggle={toggle(`ten-${id}`)}>
                  <ol className="bg__ten" start={2}>
                    {lines.slice(1).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ol>
                  <p className="where-line bg__links">
                    <a href={href({ view: "read", edition: id, pane: "notes" })}>Read the essay</a>
                    <a href={href({ view: "map" })}>Each claim on the reasoning map</a>
                    <a href={href({ view: "compare" })}>Where the essays differ and where they agree</a>
                  </p>
                </Row>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
