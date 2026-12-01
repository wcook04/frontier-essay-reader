// The pane beside the essay holds one sentence. Its upper part answers one question at a time,
// each a tab that fits without scrolling in the usual case:
//   Context          the sentence explained: what it means and how the thing it describes works,
//                    the questions a reader would ask here with their answers, and related sentences
//   Notes            the research notes, each one fact with its source
//   Sources          the author's own links, and the sources behind the notes and the answers
//   OpenAI on this   what the other essay says on the same point (or "Amodei on this")
// A tab the sentence has nothing for is greyed out. Under the tabs the graph stays in view: the
// claim the sentence makes and the essay's other claims that bear on it.
//
// A name of a source inside a note is a link to that source, and the same source is listed under
// Sources. Auto select and Manual are the Library reader's two states
// (reader/page/ModeSwitch.tsx): Auto follows the sentence on the reading line; selecting holds it.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ClaimNode, Edition, EditionId, Mention, Note, SourceCard, SourceRow, Statement } from "../api";
import { useCorpus, useGraph, useSources, useStatement } from "../corpus";
import { LocalGraph } from "../graph/LocalGraph";
import { href, type PaneView } from "../router";
import { StanceMark } from "../compare/StanceMark";
import { numberWord } from "../sources/where";
import { SentenceTimeline } from "../timeline/SentenceTimeline";
import { byPlace, placeLabels } from "../sources/where";
import { BASIS, BEARS, COPY, PARTY, READER, RELATION, STANCE, dateWords, dayWords, host } from "../words";
import { OutGlyph } from "./glyphs";
import { Words } from "./Words";

export type PaneState = "following" | "preview" | "selected";

interface Props {
  edition: Edition;
  sentence: string | null;
  state: PaneState;
  /** The tab the reader chose. A tab the sentence has nothing for falls back to the explanation. */
  view: PaneView;
  /** A claim opened in the graph, in place of the sentence's own. */
  claim: string | null;
  /** The author's link or footnote mark that was clicked. */
  focus: string | null;
  /** A question to open under the sentence, counted from one: the address named it. */
  ask: number | null;
  onAuto(): void;
  onManual(): void;
  onStep(by: 1 | -1): void;
  onView(view: PaneView): void;
  onSentence(sentence: string, view?: PaneView): void;
  onClaim(claim: string | null): void;
}

const GRAPH_KEY = "fer-graph-7";
/** The least of the pane the graph takes, and under which tabs it is open. It grows into any room
    the tab leaves. Under Context it is open. Under the other tabs it opens by itself ("auto") when
    the tab's content leaves room for it, and waits behind its bar when the tab is full. */
interface GraphPrefs {
  share: number;
  open: Record<PaneView, boolean | "auto">;
}
const GRAPH_DEFAULT: GraphPrefs = { share: 0.24, open: { notes: true, evidence: "auto", timeline: "auto", sources: "auto", compare: "auto" } };
const readGraph = (): GraphPrefs => {
  try {
    const stored = JSON.parse(localStorage.getItem(GRAPH_KEY) ?? "{}") as Partial<GraphPrefs>;
    return { share: Math.min(0.7, Math.max(0.2, Number(stored.share) || GRAPH_DEFAULT.share)), open: { ...GRAPH_DEFAULT.open, ...stored.open } };
  } catch {
    return GRAPH_DEFAULT;
  }
};

/** A note's text with each source it names as a link to that source. */
function Linked({ text, mentions }: { text: string; mentions: readonly Mention[] }) {
  if (!mentions.length) return <>{text}</>;
  const chars = [...text];
  const out: ReactNode[] = [];
  let at = 0;
  for (const mention of mentions) {
    if (mention.start < at) continue;
    out.push(chars.slice(at, mention.start).join(""));
    out.push(
      <a key={mention.start} className="mention" href={mention.url} target="_blank" rel="noopener" title={`${mention.title}, ${host(mention.url)}`}>
        {chars.slice(mention.start, mention.end).join("")}
      </a>,
    );
    at = mention.end;
  }
  out.push(chars.slice(at).join(""));
  return <>{out}</>;
}

/** Sentences as short links to their places: "¶12, ¶14 and note 3". */
function Places({ edition, sentences, onSentence }: { edition: Edition; sentences: readonly string[]; onSentence(id: string): void }) {
  const places = byPlace(edition, [...sentences]);
  return (
    <>
      {places.map(({ sid, label }, index) => (
        <span key={sid}>
          {index > 0 && (index === places.length - 1 ? " and " : ", ")}
          <button type="button" className="textlink" onClick={() => onSentence(sid)} title={edition.text(sid)}>
            {label}
          </button>
        </span>
      ))}
    </>
  );
}

/** One sourced note. Closed, it shows its heading, how it bears on the sentence and whose document it cites. */
function NoteRow({ note, open, onOpen }: { note: Note; open: boolean; onOpen(): void }) {
  const where = note.source_title ?? host(note.url);
  return (
    <article className="snote" data-open={open ? "" : undefined} data-bears={note.bears}>
      <button type="button" className="snote__head" aria-expanded={open} onClick={onOpen}>
        <span className="snote__heading">{note.heading}</span>
        <span className="snote__from">
          <span className="bears" data-bears={note.bears} title={BEARS[note.bears].says}>
            {BEARS[note.bears].label}
          </span>
          <span className="snote__whose">{[note.publisher || host(note.url), PARTY[note.party].toLowerCase(), note.date.slice(0, 4)].filter(Boolean).join("\u00a0· ")}</span>
        </span>
      </button>
      {open && (
        <div className="snote__body">
          <p className="snote__text">{note.text}</p>
          <p className="snote__source">
            <a className="out" href={note.url} target="_blank" rel="noopener">
              {where}
              <OutGlyph />
            </a>
            <span>{note.locator}</span>
            {note.date && <span>{dateWords(note.date)}</span>}
          </p>
        </div>
      )}
    </article>
  );
}

/** A reference row's source, as a short link after its text. */
function From({ row }: { row: { url?: string; source_title?: string } }) {
  if (!row.url) return null;
  return (
    <a className="out refrow__from" href={row.url} target="_blank" rel="noopener" title={row.source_title}>
      {host(row.url)}
      <OutGlyph />
    </a>
  );
}

/** A link to a sentence of either essay, in this essay by selecting it and in the other by opening it. */
function PlaceLink({ edition, sid, to, label, onSentence }: { edition: Edition; sid: string; to: EditionId; label: string; onSentence(id: string): void }) {
  const corpus = useCorpus();
  const there = corpus.editions[to];
  if (to === edition.info.id)
    return (
      <button type="button" className="link__place" onClick={() => onSentence(sid)} title={there.text(sid)}>
        {label}
      </button>
    );
  return (
    <a className="link__place" href={href({ view: "read", edition: to, sentence: sid, pane: "notes" })} title={there.text(sid)}>
      {label}
    </a>
  );
}

/** One row of the pane's list: a line that opens to what is under it. One row is open at a time. */
function Fold({ label, aside, quiet, open, onToggle, children }: { label: ReactNode; aside?: string; quiet?: boolean; open: boolean; onToggle(): void; children: ReactNode }) {
  return (
    <article className="ask" data-open={open ? "" : undefined} data-quiet={quiet ? "" : undefined}>
      <button type="button" className="ask__q" aria-expanded={open} onClick={onToggle}>
        <span className="ask__mark" aria-hidden="true" />
        <span className="ask__text">{label}</span>
        {aside && <span className="ask__for">{aside}</span>}
      </button>
      {open && <div className="ask__a">{children}</div>}
    </article>
  );
}

/**
 * What a reader needs beside the sentence, as one paragraph and one list. The paragraph explains
 * the sentence: what it means, the background it assumes and how the thing it describes works.
 * The list is the questions a reader would ask here, each opening to its answer and the answer's
 * source. Under them, in the same form and in grey: the names, numbers and terms in the sentence,
 * the author's footnote, the sentences to read with this one, and what the other essay says.
 */
function Context({ edition, statement, focus, ask, onSentence, onOther }: { edition: Edition; statement: Statement; focus: string | null; ask: number | null; onSentence(id: string): void; onOther(): void }) {
  const corpus = useCorpus();
  const reading = statement.reading;
  const ref = statement.reference;
  const footnotes = statement.references.filter((each) => each.kind === "footnote" && each.footnote);
  // The open row: "q2" a question, "ref" names and terms, a footnote's id, "with", or "other".
  const [row, setRow] = useState<string | null>(null);
  useEffect(() => {
    // A footnote mark clicked in the essay opens its footnote here; a question named in the address opens its answer.
    setRow(footnotes.find((each) => each.id === focus)?.id ?? (ask ? `q${ask - 1}` : null));
  }, [statement.id, focus, ask]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id: string) => () => setRow(row === id ? null : id);
  // A term the research defines for this sentence replaces the glossary's entry of the same name.
  const terms = [
    ...ref.terms.map((each) => ({ label: each.term, definition: each.definition, row: each as { url?: string; source_title?: string } })),
    ...statement.terms.filter((each) => !ref.terms.some((term) => term.term.toLowerCase() === each.label.toLowerCase())).map((each) => ({ label: each.label, definition: each.definition, row: {} })),
  ];
  const name = corpus.short(edition.info.id);
  const there = corpus.other(edition.info.id);
  const other = corpus.editions[there];
  const questions = reading?.questions ?? [];
  const connects = reading?.connects ?? [];
  // A place is a paragraph. Two sentences of one paragraph, or one in the paragraph being read, are told apart in words.
  const joinLabel = (link: { sentence_id: string; edition_id: EditionId }): string => {
    const home = corpus.editions[link.edition_id];
    const labels = placeLabels(home);
    const label = labels.get(link.sentence_id) ?? "";
    const prefix = link.edition_id === edition.info.id ? "" : `${corpus.short(link.edition_id)} `;
    if (link.edition_id === edition.info.id) {
      const step = (edition.position.get(link.sentence_id) ?? 0) - (edition.position.get(statement.id) ?? 0);
      if (step === 1) return "Next sentence";
      if (step === -1) return "Previous sentence";
    }
    const shared = connects.filter((each) => each.edition_id === link.edition_id && labels.get(each.sentence_id) === label).length > 1;
    const here = link.edition_id === edition.info.id && labels.get(statement.id) === label;
    if (!shared && !here) return prefix + label;
    const nth = home.order.filter((sid) => labels.get(sid) === label).indexOf(link.sentence_id) + 1;
    return `${prefix}${label}, sentence ${nth}`;
  };
  const linked = reading?.other_essay;
  // "Names, numbers and terms", naming only what this sentence has.
  const kinds = [ref.who.length > 0 && "names", ref.numbers.length > 0 && "numbers", ref.precedents.length > 0 && "precedents", terms.length > 0 && "terms"].filter((each): each is string => !!each);
  const refLabel = kinds.length ? `${kinds.slice(0, -1).join(", ")}${kinds.length > 1 ? " and " : ""}${kinds[kinds.length - 1]}`.replace(/^./, (c) => c.toUpperCase()) : "";
  return (
    <div className="view context">
      <p className="context__lead">{reading?.commentary ?? reading?.explains ?? <Linked text={statement.annotation.reader_context} mentions={statement.annotation.mentions.reader_context} />}</p>
      {reading?.caveat && (
        <p className="context__caveat">
          <span className="context__caveat-lead">Keep in mind</span> {reading.caveat}
        </p>
      )}
      <section className="asks" aria-label="Questions a reader would ask here, and more on the sentence">
        {questions.map((item, index) => (
          <Fold key={item.q} label={item.q} aside={item.for ? READER[item.for] : undefined} open={row === `q${index}`} onToggle={toggle(`q${index}`)}>
            <p>{item.a}</p>
            {item.source && (
              <p className="snote__source">
                <a className="out" href={item.source.url} target="_blank" rel="noopener">
                  {item.source.title}
                  <OutGlyph />
                </a>
                <span>{item.locator}</span>
                <span>{[item.source.publisher, item.source.date && dateWords(item.source.date)].filter(Boolean).join(", ")}</span>
              </p>
            )}
          </Fold>
        ))}
        {refLabel && (
          <Fold quiet label={refLabel} open={row === "ref"} onToggle={toggle("ref")}>
            <dl className="refrows">
              {ref.who.map((each) => (
                <div key={`who:${each.name}`} className="refrow">
                  <dt>{each.name}</dt>
                  <dd>
                    {each.what} <From row={each} />
                  </dd>
                </div>
              ))}
              {ref.numbers.map((each) => (
                <div key={`n:${each.quantity}${each.counts}`} className="refrow">
                  <dt>{each.quantity}</dt>
                  <dd>
                    {each.counts}. {each.context} <From row={each} />
                  </dd>
                </div>
              ))}
              {ref.precedents.map((each) => (
                <div key={`p:${each.name}`} className="refrow">
                  <dt>{each.name}</dt>
                  <dd>
                    {each.how_it_works} <From row={each} />
                  </dd>
                </div>
              ))}
              {terms.map((each) => (
                <div key={`t:${each.label}`} className="refrow">
                  <dt>{each.label}</dt>
                  <dd>
                    {each.definition} <From row={each.row} />
                  </dd>
                </div>
              ))}
            </dl>
          </Fold>
        )}
        {footnotes.map((each) => (
          <Fold key={each.id} quiet label={`${name}’s footnote ${each.label}`} open={row === each.id} onToggle={toggle(each.id)}>
            <button type="button" className="quote extras__note" data-tone={edition.marks.get(each.footnote!.sentence_ids[0])?.topic_ids[0]} onClick={() => onSentence(each.footnote!.sentence_ids[0])} title="Open the notes on this footnote">
              {each.footnote!.segments.map((segment) => segment.text).join("")}
            </button>
          </Fold>
        ))}
        {connects.length > 0 && (
          <Fold quiet label="Read with" aside={connects.map(joinLabel).join(", ")} open={row === "with"} onToggle={toggle("with")}>
            <ul className="links__list">
              {connects.map((each) => (
                <li key={each.sentence_id}>
                  <PlaceLink edition={edition} sid={each.sentence_id} to={each.edition_id} label={joinLabel(each)} onSentence={onSentence} />
                  <span>{each.how}</span>
                </li>
              ))}
            </ul>
          </Fold>
        )}
        {linked?.relation === "addresses" && (
          <Fold quiet label={`${corpus.short(there)}’s essay on this`} open={row === "other"} onToggle={toggle("other")}>
            <p>
              {linked.text}{" "}
              <span className="other__places">
                See{" "}
                {byPlace(other, linked.sentence_ids).map(({ sid, label }, index, all) => (
                  <span key={sid}>
                    {index > 0 && (index === all.length - 1 ? " and " : ", ")}
                    <a href={href({ view: "read", edition: there, sentence: sid, pane: "notes" })} title={other.text(sid)}>
                      {label}
                    </a>
                  </span>
                ))}{" "}
                of {corpus.short(there)}’s essay.
              </span>
              {statement.comparisons.length > 0 && (
                <>
                  {" "}
                  <button type="button" className="textlink" onClick={onOther}>
                    Side by side
                  </button>
                </>
              )}
            </p>
          </Fold>
        )}
      </section>
    </div>
  );
}

/**
 * The research notes on the sentence: each one fact with its source, marked by how it bears on the
 * sentence. Under them, in grey: notes the commentary's author put aside as repeating a neighbour
 * or straying from the sentence, what the sources leave open, and what was looked for and not found.
 */
function Evidence({ statement }: { statement: Statement }) {
  const reading = statement.reading;
  const notes = statement.notes.filter((each) => !each.aside);
  const aside = statement.notes.filter((each) => each.aside);
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState<"aside" | "open" | "searched" | null>(null);
  useEffect(() => {
    setOpen(notes[0]?.id ?? null);
    setMore(null);
  }, [statement.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const unsettled = reading?.open ?? [];
  const searched = reading?.searched ?? [];
  const toggle = (id: "aside" | "open" | "searched") => () => setMore(more === id ? null : id);
  return (
    <div className="view evidence">
      <section className="snotes">
        {notes.map((each) => (
          <NoteRow key={each.id} note={each} open={open === each.id} onOpen={() => setOpen(open === each.id ? null : each.id)} />
        ))}
      </section>
      {aside.length + unsettled.length + searched.length > 0 && (
        <section className="asks evidence__more">
          {aside.length > 0 && (
            <Fold quiet label={aside.length === 1 ? "One more note" : `${aside.length} more notes`} open={more === "aside"} onToggle={toggle("aside")}>
              <div className="snotes">
                {aside.map((each) => (
                  <NoteRow key={each.id} note={each} open={open === each.id} onOpen={() => setOpen(open === each.id ? null : each.id)} />
                ))}
              </div>
            </Fold>
          )}
          {unsettled.length > 0 && (
            <Fold quiet label="Left open by the sources" open={more === "open"} onToggle={toggle("open")}>
              <ul className="unsettled__list">
                {unsettled.map((each) => (
                  <li key={each}>{each}</li>
                ))}
              </ul>
            </Fold>
          )}
          {searched.length > 0 && (
            <Fold quiet label="Looked for and not found" open={more === "searched"} onToggle={toggle("searched")}>
              <ul className="unsettled__list">
                {searched.map((each) => (
                  <li key={each}>{each}</li>
                ))}
              </ul>
            </Fold>
          )}
        </section>
      )}
    </div>
  );
}

interface LineProps {
  source: Pick<SourceCard, "id" | "title" | "url">;
  detail?: string;
  row?: SourceRow;
  tag?: string;
  flash?: boolean;
  /** The source is another passage of the essay being read. */
  self?: boolean;
}

function SourceLine({ source, detail, row, tag, flash, self }: LineProps) {
  if (self)
    return (
      <li className="src">
        <span className="src__title">Elsewhere in this essay</span>
        {detail && <span className="src__where">{detail}</span>}
      </li>
    );
  return (
    <li className="src" data-flash={flash ? "" : undefined}>
      <a className="src__title out" href={source.url} target="_blank" rel="noopener">
        {source.title}
        <OutGlyph />
      </a>
      <span className="src__meta">
        {host(source.url)}
        {tag && <span className="src__tag">{tag}</span>}
      </span>
      {detail && <span className="src__where">{detail}</span>}
      {row?.status && COPY[row.status] && row.evidence_url && (
        <span className="src__where">
          {COPY[row.status]}:{" "}
          <a className="out" href={row.evidence_url} target="_blank" rel="noopener">
            {host(row.evidence_url)}
            <OutGlyph />
          </a>
        </span>
      )}
    </li>
  );
}

function Sources({ edition, statement, focus }: { edition: Edition; statement: Statement; focus: string | null }) {
  const corpus = useCorpus();
  const all = useSources();
  const rows = useMemo(() => new Map((all ?? []).map((row) => [row.id, row])), [all]);
  const name = corpus.short(edition.info.id);
  const links = statement.references.filter((ref) => ref.kind === "source" && ref.source);
  // The sources behind the notes, once each, with what each was used for.
  const behind = [...new Map(statement.notes.map((each) => [each.url, each])).values()];
  // The sources behind the answers that no note already cites.
  const answered = [...new Map((statement.reading?.questions ?? []).filter((each) => each.source && !behind.some((note) => note.url === each.source!.url)).map((each) => [each.source!.url, each])).values()];
  return (
    <div className="view sources">
      {links.length > 0 && (
        <section>
          <p className="view__label">Linked by {name} in this sentence</p>
          <ul className="srcs">
            {links.map((ref) => (
              <SourceLine key={ref.id} source={ref.source!} detail={ref.source!.note} row={rows.get(ref.source!.id)} tag={`on the words “${ref.label}”`} flash={focus === ref.id} />
            ))}
          </ul>
        </section>
      )}
      {behind.length > 0 && (
        <section>
          <p className="view__label">
            Sources behind the notes
            <span className="view__aside">added in research for this site</span>
          </p>
          <ul className="srcs">
            {behind.map((each) => (
              <SourceLine key={each.url} source={{ id: each.id, title: each.source_title ?? each.heading, url: each.url }} detail={each.locator} tag={[each.publisher, PARTY[each.party].toLowerCase(), each.date && dateWords(each.date)].filter(Boolean).join(", ")} />
            ))}
          </ul>
        </section>
      )}
      {answered.length > 0 && (
        <section>
          <p className="view__label">
            Sources behind the answers
            <span className="view__aside">added in research for this site</span>
          </p>
          <ul className="srcs">
            {answered.map((each) => (
              <SourceLine key={each.source!.url} source={each.source!} detail={each.locator} tag={[each.source!.publisher, PARTY[each.source!.party].toLowerCase(), each.source!.date && dateWords(each.source!.date)].filter(Boolean).join(", ")} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Compare({ edition, sentence, statement, onSentence }: { edition: Edition; sentence: string; statement: Statement; onSentence(id: string, view?: PaneView): void }) {
  const corpus = useCorpus();
  const here = edition.info.id;
  const there = corpus.other(here);
  const other = corpus.editions[there];
  return (
    <div className="view compare">
      {statement.comparisons.map((row) => {
        const mine = row.sides[here].filter((id) => id !== sentence);
        return (
          <article key={row.id} className="compare__row" data-stance={row.stance}>
            <p className="compare__kind">
              <span className="stance-tag" data-stance={row.stance}>
                <StanceMark stance={row.stance} /> {STANCE[row.stance].label}
              </span>
              <span className="topic" data-tone={row.topic_id}>
                <span className="topic__dot" />
                {corpus.topic(row.topic_id).label}
              </span>
            </p>
            <h3 className="compare__title">{row.title}</h3>
            <dl className="compare__short">
              {[there, here].map((side) => (
                <div key={side} data-absent={/doesn’t mention/.test(row.short[side]) ? "" : undefined}>
                  <dt>{corpus.short(side)}</dt>
                  <dd>{row.short[side]}</dd>
                </div>
              ))}
            </dl>
            <p className="compare__crux">{row.crux}</p>
            {row.elsewhere.length > 0 && (
              <ul className="elsewhere">
                {row.elsewhere.map((each) => (
                  <li key={each.event_id}>
                    <span className="elsewhere__lead">Outside the essay</span> {each.text}{" "}
                    <a className="out" href={each.url} target="_blank" rel="noopener" title={`${each.title}, ${dayWords(each.start)}`}>
                      {host(each.url)}
                      <OutGlyph />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <p className="view__label">In {corpus.short(there)}’s words</p>
            <div className="compare__quotes">
              {row.sides[there].map((id) => (
                <a key={id} className="quote" data-tone={other.marks.get(id)?.topic_ids[0]} href={href({ view: "read", edition: there, sentence: id, pane: "compare" })} title={`Open this sentence in ${corpus.short(there)}’s essay`}>
                  <Words edition={other} sentence={id} />
                </a>
              ))}
            </div>
            <p className="view__foot">
              {mine.length > 0 && (
                <>
                  Paired with this sentence and <Places edition={edition} sentences={mine} onSentence={(id) => onSentence(id, "compare")} /> of {corpus.short(here)}’s essay.{" "}
                </>
              )}
              <a href={href({ view: "compare", row: row.id })}>See all {numberWord(corpus.catalog.counts.comparisons)} points</a>
            </p>
          </article>
        );
      })}
    </div>
  );
}

/** The graph under the tabs: the claim this sentence makes, and the claims that bear on it. */
function GraphDock({ edition, statement, claim, tab, onSentence, onClaim }: { edition: Edition; statement: Statement; claim: string | null; tab: PaneView; onSentence(id: string): void; onClaim(id: string | null): void }) {
  const graph = useGraph();
  const [note, setNote] = useState<{ title: string; text: string } | null>(null);
  const [prefs, setPrefs] = useState(readGraph);
  const [drawn, setDrawn] = useState(0);
  const dock = useRef<HTMLElement>(null);
  // Is there room under the tab's content for the graph at its least height?
  const [roomy, setRoomy] = useState(false);
  useEffect(() => {
    const pane = dock.current?.parentElement;
    const body = pane?.querySelector<HTMLElement>(".pane__body");
    if (!pane || !body) return;
    const measure = () => {
      const content = body.firstElementChild as HTMLElement | null;
      const above = body.getBoundingClientRect().top - pane.getBoundingClientRect().top;
      const room = pane.clientHeight - above - (content?.offsetHeight ?? 0);
      setRoomy(room >= Math.max(200, prefs.share * pane.clientHeight + 8));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(pane);
    if (body.firstElementChild) watch.observe(body.firstElementChild);
    // The tab's content is replaced when the tab or the sentence changes.
    const swap = new MutationObserver(() => {
      watch.disconnect();
      watch.observe(pane);
      if (body.firstElementChild) watch.observe(body.firstElementChild);
      measure();
    });
    swap.observe(body, { childList: true });
    return () => {
      watch.disconnect();
      swap.disconnect();
    };
  }, [prefs.share]);
  const mode = prefs.open[tab];
  const hidden = mode === false || (mode === "auto" && !roomy);
  const roots = statement.argument.roots;
  const subject = claim ?? roots[0] ?? null;
  // The claims around the sentence arrive with it; a claim opened from the graph needs the whole graph.
  const local = useMemo(() => {
    if (!subject) return null;
    if (claim) {
      if (!graph?.nodes[claim]) return null;
      const edges = graph.edges.filter((edge) => edge.from === claim || edge.to === claim);
      const ids = new Set([claim, ...edges.flatMap((edge) => [edge.from, edge.to])]);
      return { nodes: [...ids].map((id): ClaimNode => ({ id, ...graph.nodes[id] })), edges };
    }
    return { nodes: statement.argument.nodes, edges: statement.argument.edges };
  }, [claim, graph, statement, subject]);
  useEffect(() => setNote(null), [subject]);
  useEffect(() => {
    // The pane reads the share too: the text above the graph may take the rest, and no more.
    dock.current?.parentElement?.style.setProperty("--dock", String(prefs.share));
    try {
      localStorage.setItem(GRAPH_KEY, JSON.stringify(prefs));
    } catch {
      /* storage unavailable: the choice lasts until the page closes */
    }
  }, [prefs]);
  const center = local?.nodes.find((node) => node.id === subject);
  if (!subject || !local || !center) return null;
  const others = roots.filter((id) => id !== subject);
  const title = (id: string) => statement.argument.nodes.find((node) => node.id === id)?.title ?? graph?.nodes[id]?.title ?? id;
  const resize = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("a, button") || hidden) return;
    const pane = dock.current!.parentElement!.getBoundingClientRect();
    const bar = event.currentTarget;
    bar.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => setPrefs((was) => ({ ...was, share: Math.min(0.7, Math.max(0.2, (pane.bottom - e.clientY) / pane.height)) }));
    const done = () => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", done);
      bar.removeEventListener("pointercancel", done);
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", done);
    bar.addEventListener("pointercancel", done);
  };
  return (
    <section className="dock" ref={dock} aria-label="Graph of the claims around this sentence" data-hidden={hidden ? "" : undefined}>
      <div className="dock__bar" onPointerDown={resize}>
        <strong className="dock__name">Graph</strong>
        <span className="dock__lead">
          {claim ? (
            <button type="button" className="textlink" onClick={() => onClaim(null)}>
              Back to this sentence’s claim
            </button>
          ) : (
            statement.argument.root_basis !== "literal_sentence" && BASIS[statement.argument.root_basis]
          )}
          {!claim && others.length > 0 && (
            <>
              {" "}
              Also here:{" "}
              {others.map((id, index) => (
                <span key={id}>
                  {index > 0 && ", "}
                  <button type="button" className="textlink" onClick={() => onClaim(id)}>
                    {title(id)}
                  </button>
                </span>
              ))}
              .
            </>
          )}
        </span>
        <a className="dock__map" href={href({ view: "map", claim: subject })}>
          Whole map
        </a>
        <button type="button" className="dock__toggle" aria-expanded={!hidden} onClick={() => setPrefs((was) => ({ ...was, open: { ...was.open, [tab]: hidden } }))}>
          {hidden ? "Show" : "Hide"}
        </button>
      </div>
      {!hidden && (
        <>
          <div className="dock__main">
          <div className="dock__canvas" style={{ minHeight: `${Math.min(220, Math.max(104, drawn + 20))}px` }}>
            <LocalGraph nodes={local.nodes} edges={local.edges} subject={subject} onOpen={(id) => (id === subject ? undefined : onClaim(id))} onNote={setNote} onHeight={setDrawn} />
          </div>
          <div className="dock__explain">
            <p className="dock__claim">
              <strong>{center.title}.</strong> {center.text}{" "}
              <span className="dock__places">
                From <Places edition={edition} sentences={center.sentence_ids} onSentence={onSentence} />.
              </span>
              {(center.cases ?? (center.case_for?.length ?? 0) + (center.case_against?.length ?? 0)) > 0 && (
                <>
                  {" "}
                  <a className="dock__cases" href={href({ view: "map", claim: subject })}>
                    The published case for and against it
                  </a>
                </>
              )}
            </p>
            {local.edges.length > 0 && (
              <ul className="dock__links">
                {local.edges
                  .filter((edge) => edge.from === subject || edge.to === subject)
                  .map((edge) => {
                    const out = edge.from === subject;
                    const other = local.nodes.find((node) => node.id === (out ? edge.to : edge.from));
                    if (!other) return null;
                    return (
                      <li key={`${edge.from}>${edge.to}:${edge.relation}`} data-lit={note?.title === other.title ? "" : undefined}>
                        <span className="dock__rel">{RELATION[edge.relation][out ? "outgoing" : "incoming"]}</span>{" "}
                        <button type="button" className="textlink dock__other" onClick={() => onClaim(other.id)}>
                          {other.title}
                        </button>
                        . {edge.reads_as ?? edge.why}{" "}
                        {edge.basis === "stated" ? (
                          <span className="dock__basis" title="The author makes this link in the essay">
                            Stated in <Places edition={edition} sentences={edge.stated_in.filter((id) => edition.marks.has(id))} onSentence={onSentence} />
                          </span>
                        ) : edge.basis === "reconstructed" ? (
                          <span className="dock__basis" title="The author does not make this link in so many words. It is this site’s reading of the argument.">
                            Our reading
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
              </ul>
            )}
          </div>
          </div>
        </>
      )}
    </section>
  );
}

export function Pane(props: Props) {
  const { edition, sentence, state, view, claim, focus } = props;
  const corpus = useCorpus();
  const statement = useStatement(sentence);
  const ready = statement && statement.id === sentence ? statement : undefined;
  // The last statement stays on screen while the next arrives, so a step never blanks the pane.
  const last = useRef<Statement | undefined>(undefined);
  if (ready) last.current = ready;
  const held = ready ?? (sentence ? last.current : undefined);
  const marks = sentence ? edition.marks.get(sentence) : undefined;
  const there = corpus.short(corpus.other(edition.info.id));
  // The marks that came with the essay say what each tab holds, before the sentence's detail arrives.
  const sourceCount = marks ? marks.links + marks.notes + marks.questions : 0;
  const compareCount = marks?.comparison_ids.length ?? 0;
  const eventCount = marks?.events ?? 0;
  const has: Record<PaneView, boolean> = { notes: true, evidence: (marks?.notes ?? 0) > 0, timeline: eventCount > 0, sources: sourceCount > 0, compare: compareCount > 0 };
  const shown: PaneView = has[view] ? view : "notes";
  const tabs: { id: PaneView; label: string; count?: number; none: string }[] = [
    { id: "notes", label: "Context", none: "" },
    { id: "evidence", label: "Notes", count: marks?.notes, none: "The research has no separate note on this sentence" },
    { id: "timeline", label: "Timeline", count: eventCount, none: "The research ties no dated event to this sentence" },
    { id: "sources", label: "Sources", none: "No source is recorded for this sentence" },
    { id: "compare", label: marks?.comparison_stance === "disagree" ? `${there} disagrees` : marks?.comparison_stance === "differently" ? `${there} differs` : `${there} on this`, count: compareCount, none: `No point of the comparison includes this sentence` },
  ];
  const position = sentence ? (edition.position.get(sentence) ?? 0) + 1 : 0;
  const place = sentence ? (placeLabels(edition).get(sentence) ?? "") : "";

  let body: ReactNode;
  if (!sentence || !marks) body = <p className="view view--empty">Scroll the essay or select a sentence. Its notes appear here.</p>;
  else if (!held) body = <div className="view" aria-busy="true" />;
  else if (shown === "evidence") body = <Evidence statement={held} />;
  else if (shown === "timeline") body = <SentenceTimeline edition={edition} statement={held} />;
  else if (shown === "sources") body = <Sources edition={edition} statement={held} focus={focus} />;
  else if (shown === "compare") body = <Compare edition={edition} sentence={held.id} statement={held} onSentence={props.onSentence} />;
  else body = <Context edition={edition} statement={held} focus={focus} ask={props.ask} onSentence={(id) => props.onSentence(id)} onOther={() => props.onView("compare")} />;

  return (
    <aside className="pane" aria-label="Notes on the sentence in hand" data-state={state}>
      <div className="pane__band">
        <div className="mode-switch" role="group" aria-label="What the pane follows">
          <button type="button" className={`mode-switch__side${state !== "selected" ? " is-on" : ""}`} aria-pressed={state !== "selected"} title="Auto select: the pane follows the sentence you are reading" aria-keyshortcuts="Escape" onClick={state === "selected" ? props.onAuto : undefined}>
            Auto select
          </button>
          <button type="button" className={`mode-switch__side${state === "selected" ? " is-on" : ""}`} aria-pressed={state === "selected"} title="Manual: the pane stays on the sentence you selected" disabled={state !== "selected" && !sentence} onClick={state === "selected" ? undefined : props.onManual}>
            Manual
          </button>
        </div>
        <div className="stepper" role="group" aria-label="Step through the essay">
          <button type="button" className="stepper__side" onClick={() => props.onStep(-1)} disabled={position <= 1} aria-label="Previous sentence" title="Previous sentence (←)" aria-keyshortcuts="ArrowLeft">
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
              <path d="M7.5 2.5 4 6l3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <span className="stepper__at num" title={place ? `${place}, sentence ${position} of ${edition.order.length}` : undefined}>
            {position} of {edition.order.length}
          </span>
          <button type="button" className="stepper__side" onClick={() => props.onStep(1)} disabled={position >= edition.order.length} aria-label="Next sentence" title="Next sentence (→)" aria-keyshortcuts="ArrowRight">
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
              <path d="M4.5 2.5 8 6 4.5 9.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="What to show for this sentence">
        {tabs.map((tab, index) => (
          <button key={tab.id} type="button" role="tab" className="tabs__tab" aria-selected={shown === tab.id} disabled={!sentence || !has[tab.id]} title={sentence && !has[tab.id] ? tab.none : undefined} aria-keyshortcuts={String(index + 1)} onClick={() => props.onView(tab.id)}>
            {tab.label}
          </button>
        ))}
      </div>
      <div className="pane__body" role="tabpanel">
        {body}
      </div>
      {held && sentence && marks && <GraphDock edition={edition} statement={held} claim={claim} tab={shown} onSentence={(id) => props.onSentence(id)} onClaim={props.onClaim} />}
    </aside>
  );
}
