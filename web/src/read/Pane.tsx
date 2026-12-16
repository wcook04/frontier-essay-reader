// The pane beside the essay holds one sentence. Its upper part answers one question at a time,
// each a tab that fits without scrolling in the usual case:
//   Context          the sentence explained: what it means and how the thing it describes works,
//                    questions you might ask here with their answers, and related sentences
//   Sources          the author's own links, then what the research found, one fact a row with its source
//   OpenAI on this   what the other essay says on the same point (or "Amodei on this")
// A tab the sentence has nothing for is greyed out. On a wide screen the graph of the claim this
// sentence makes, and the claims that back it or that it backs, sits under the notes on every tab.
//
// Between the notes and the graph is one quiet bar: Auto select or Manual, the paragraph number
// (the way back to the highlighted sentence), Whole map, and the Graph switch.
//
// A name of a source inside a note is a link to that source, and the same source is listed under
// Sources. Auto select and Manual are the Library reader's two states
// (reader/page/ModeSwitch.tsx): Auto follows the sentence on the reading line; selecting holds it.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode, type Ref } from "react";
import type { Cite, ComparisonPair, Question, ClaimNode, Edition, EditionId, Mention, Note, ReadingContext, SourceCard, Statement } from "../api";
import { useCitationSource, useComparisons, useCorpus, useGraph, usePassage } from "../corpus";
import { Glossed, useGloss } from "../glossary/gloss";
import { LocalGraph } from "../graph/LocalGraph";
import { href, navigate, type PaneView, type QuestionKey } from "../router";
import { ComparisonActions, OutsideEvidence, PairTest, Records } from "../compare/OutsideEvidence";
import { StanceMark } from "../compare/StanceMark";
import { SentenceTimeline } from "../timeline/SentenceTimeline";
import { byPlace, placeLabels, sentenceLabel } from "../sources/where";
import { useTour } from "../tourState";
import { READING, QUESTIONS, EVIDENCE, BEARS, COMPARISON, COPY, MAP_COMPARE, MAP_EVIDENCE, PARTY, PRIMER_FOR, READER, STANCE, dateWords, NOTE_STATUS, host } from "../words";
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
  ask: QuestionKey | null;
  note?: string;
  cite?: number;
  comparison?: string;
  pair?: ComparisonPair;
  event?: string;
  onAuto(): void;
  onManual(): void;
  onReturn(): void;
  onView(view: PaneView, target?: { ask?: QuestionKey; note?: string; cite?: number }): void;
  onSentence(sentence: string, view?: PaneView, comparison?: string): void;
  onClaim(claim: string | null): void;
  /** The sentences of this essay that make a claim of the graph: `open` the claim opened in it, `point` the card under the pointer. */
  onPlaces(kind: "open" | "point", claim: string | null, sentences: readonly string[]): void;
  /** The pointer has come onto the pane, or left it. */
  onInside(inside: boolean): void;
  /** Something in the notes of a previewed sentence was pressed: the pane should stay on that sentence. */
  onEngage(): void;
}

// The graph is shown unless you turned it off. Only "off" is stored, under a key of its own: the
// keys of earlier versions held their defaults as well as choices, so they are not read, and are
// cleared so they do not linger.
const GRAPH_KEY = "fer-graph-off";
try {
  localStorage.removeItem("fer-graph-choice");
  localStorage.removeItem("fer-graph-8");
} catch {
  // Storage is unavailable: nothing to clear.
}
const graphOff = (): boolean => {
  try {
    return localStorage.getItem(GRAPH_KEY) === "1";
  } catch {
    return false;
  }
};

/** A window wide enough for the graph beside the essay (read.css draws the pane as a sheet below 56em). */
const WIDE = "(min-width: 56.01em)";
function useWide(): boolean {
  return useSyncExternalStore(
    (change) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener("change", change);
      return () => query.removeEventListener("change", change);
    },
    () => window.matchMedia(WIDE).matches,
  );
}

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

function CitationLink({ occurrence, showClaims, passage }: { occurrence: string; showClaims?: boolean; passage?: string }) {
  const use = useCitationSource(occurrence);
  if (!use) return null;
  return <>
    {showClaims && use.claims?.map((claim) => (
      <a key={claim.id} href={href({ view: "map", claim: claim.id, panel: "evidence", note: occurrence })}>
        {EVIDENCE.onMap(claim.title)}
      </a>
    ))}
    <a href={href({ view: "sources", source: use.source, from: occurrence })}
      aria-label={passage ? EVIDENCE.passageInSources(passage) : undefined}>
      {passage ? EVIDENCE.inSources : EVIDENCE.open}
    </a>
  </>;
}

/** In both tabs a question keeps the same ordinal even when it draws on several records. */
function answerCitations(sid: string, item: Question, index: number) {
  if (!item.source) return [];
  return [{ source: item.source, locator: item.locator }, ...(item.also ?? [])].map((ref, offset) => ({
    ...ref, question: item.q, number: index + 1, id: `${sid}?${index + 1}${offset ? "." + (offset + 1) : ""}`,
  }));
}

/** As on the timeline, name each document once and keep every page or clip addressable. */
function AnswerSources({ refs }: { refs: ReturnType<typeof answerCitations> }) {
  const groups = new Map<string, typeof refs>();
  for (const ref of refs) {
    const group = groups.get(ref.source.id) ?? [];
    group.push(ref);
    groups.set(ref.source.id, group);
  }
  return [...groups.values()].map((group) => {
    const { source, locator, id } = group[0];
    const credit = [source.publisher, source.date && dateWords(source.date)].filter(Boolean).join(", ");
    if (group.length === 1) return (
      <p className="snote__source" key={id}>
        <a className="out" href={source.url} target="_blank" rel="noopener">{source.title}<OutGlyph /></a>
        <span>{locator}</span>
        <CitationLink occurrence={id} />
        <span>{credit}</span>
      </p>
    );
    return (
      <div key={id} className="ask__document">
        <strong>{source.title}</strong> {credit}
        {group.map((ref) => (
          <p key={ref.id} className="snote__source">
            <a className="out" href={ref.source.url} target="_blank" rel="noopener">
              {ref.locator || ref.source.title}<OutGlyph />
            </a>
            <CitationLink occurrence={ref.id} passage={ref.locator} />
          </p>
        ))}
      </div>
    );
  });
}

function plainClick(event: MouseEvent<HTMLAnchorElement>) {
  return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

// Only pop a visit we made from this exact question. A pasted link, a new tab
// or any other starting point can still follow the ordinary destination.
function returnToQuestion(event: MouseEvent<HTMLAnchorElement>) {
  if (!plainClick(event) || window.history.state?.questionOrigin !== event.currentTarget.hash) return;
  event.preventDefault();
  window.history.back();
}

/** Who published a source and when, as a phrase: "OpenAI, a company’s own account, 2026". */
function whoAndWhen(who: string, party: Note["party"] | undefined, when?: string): string {
  return [who, party && PARTY[party].charAt(0).toLowerCase() + PARTY[party].slice(1), when].filter(Boolean).join(", ");
}

/** One sourced note. Closed, it shows its heading, how it bears on the sentence and whose document it cites. */
export function NoteRow({ note, open, onOpen, passage }: { note: Note; passage?: { label: string; href: string; showClaims?: boolean }; open: boolean; onOpen(): void }) {
  const where = note.source_title ?? host(note.url);
  return (
    <article className="snote" data-open={open ? "" : undefined} data-bears={note.bears}>
      <button type="button" className="snote__head" aria-expanded={open} onClick={onOpen}>
        <span className="snote__heading">{note.heading}</span>
        {note.tells && <span className="snote__tells">{note.tells}</span>}
        <span className="snote__from">
          <span className="bears" data-bears={note.bears} title={BEARS[note.bears].says}>
            {BEARS[note.bears].label}
          </span>
          {((note.status === "caveat" && note.bears === "supports") || note.status === "open" || (note.status === "background" && note.bears !== "background")) &&
            <span title={NOTE_STATUS[note.status].says}>{NOTE_STATUS[note.status].label}</span>}
          <span className="snote__whose">{whoAndWhen(note.publisher || host(note.url), note.party, note.date.slice(0, 4))}</span>
        </span>
      </button>
      {open && (
        <div className="snote__body">
          <p className="snote__text">
            <Glossed text={note.text} />
          </p>
          <p className="snote__source">
            <a className="out" href={note.url} target="_blank" rel="noopener">
              {where}
              <OutGlyph />
            </a>
            <span>{note.locator}</span>
            {note.date && <span>{dateWords(note.date)}</span>}
            {passage && <a href={passage.href} onClick={returnToQuestion}>{passage.label}</a>}
            <CitationLink occurrence={note.id} showClaims={!passage || passage.showClaims} />
          </p>
        </div>
      )}
    </article>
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
function Fold({ label, aside, quiet, narrow, open, onToggle, children }: { label: ReactNode; aside?: string; quiet?: boolean; narrow?: boolean; open: boolean; onToggle(): void; children: ReactNode }) {
  return (
    <article className="ask" data-open={open ? "" : undefined} data-quiet={quiet ? "" : undefined} data-narrow={narrow ? "" : undefined}>
      <button type="button" className="ask__q" aria-expanded={open} onClick={onToggle}>
        <span className="ask__mark" aria-hidden="true" />
        <span className="ask__text">{label}</span>
        {aside && <span className="ask__for">{aside}</span>}
      </button>
      {open && <div className="ask__a">{children}</div>}
    </article>
  );
}

/** The sources behind a paragraph's cited phrases, numbered in the order they are first cited. */
function numbered(cites: readonly Cite[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const cite of [...cites].sort((a, b) => a.start - b.start || a.end - b.end)) if (!out.has(cite.source.url)) out.set(cite.source.url, out.size + 1);
  return out;
}

/**
 * The paragraph beside the sentence. A small number follows each phrase a source backs. Pointing
 * at the number shows which words it covers, and selecting it opens that source under Sources.
 */
function Lead({ text, cites, where, onCite }: { text: string; cites: readonly Cite[]; where: string; onCite(index: number): void }) {
  const gloss = useGloss();
  const [lit, setLit] = useState<number | null>(null);
  const numbers = useMemo(() => numbered(cites), [cites]);
  // A number sits after the comma or full stop that follows its phrase, as a footnote mark does.
  const markAt = (cite: Cite) => (/[,.;:]/.test(text[cite.end] ?? "") ? cite.end + 1 : cite.end);
  const cuts = [...new Set([0, text.length, ...cites.flatMap((cite) => [cite.start, cite.end, markAt(cite)])])].sort((a, b) => a - b);
  const seen = new Set<string>();
  const out: ReactNode[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]];
    const over = cites.flatMap((cite, index) => (cite.start <= a && b <= cite.end ? [index] : []));
    const words = gloss(text.slice(a, b), seen, `l${a}`, where);
    out.push(
      over.length ? (
        <span key={a} className="cited" data-lit={lit !== null && over.includes(lit) ? "" : undefined}>
          {words}
        </span>
      ) : (
        <span key={a}>{words}</span>
      ),
    );
    cites.forEach((cite, index) => {
      if (markAt(cite) !== b) return;
      out.push(
        <sup key={`n${index}`} className="cite-n">
          <button
            type="button"
            onPointerEnter={() => setLit(index)}
            onPointerLeave={() => setLit(null)}
            onFocus={() => setLit(index)}
            onBlur={() => setLit(null)}
            onClick={() => onCite(index)}
            title={`${cite.source.title}${cite.source.publisher ? `, ${cite.source.publisher}` : ""}. ${cite.locator}`}
            aria-label={`Source ${numbers.get(cite.source.url)}: ${cite.source.title}`}
          >
            {numbers.get(cite.source.url)}
          </button>
        </sup>,
      );
    });
  }
  return <p className="context__lead">{out}</p>;
}

/**
 * What a reader needs beside the sentence, as one paragraph and one list. The paragraph explains
 * the sentence: what it means, the background it assumes and how the thing it describes works.
 * The list is the questions a reader would ask here, each opening to its answer and the answer's
 * source. Under them, in the same form and in grey: the background, the author's footnote, and
 * the sentences to read with this one. That last row also holds, when opened, one paragraph on
 * what the other essay says on the point. Nothing follows the list, so the graph starts under it.
 */
function Context({ edition, statement, focus, ask, onAsk, onSentence, onOther, onCite }: { edition: Edition; statement: ReadingContext | Statement; focus: string | null; ask: QuestionKey | null; onAsk(index?: QuestionKey): void; onSentence(id: string): void; onOther(): void; onCite(index: number): void }) {
  const corpus = useCorpus();
  const reading = statement.reading;
  const footnotes = statement.references.filter((each) => each.kind === "footnote" && each.footnote);
  // Questions live in the address, so a return from the source opens the same answer.
  const [extra, setExtra] = useState<string | null>(null);
  useEffect(() => {
    setExtra(footnotes.find((each) => each.id === focus)?.id ?? null);
  }, [statement.id, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const check = reading?.check;
  const row = ask === "check" ? "check" : ask ? `q${ask - 1}` : extra;
  const context = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ask) return;
    const question = context.current?.querySelector<HTMLElement>(".ask[data-open]");
    const body = question?.closest<HTMLElement>(".pane__body");
    if (!question || !body) return;
    const place = () => {
      const answer = question.getBoundingClientRect();
      const frame = body.getBoundingClientRect();
      // Preserve the explanation above a short answer. For long answers keep
      // the question visible and let the reader scroll through its sources.
      if (answer.top < frame.top || answer.bottom > frame.bottom) {
        body.scrollTop += answer.top < frame.top || answer.height > frame.height - 20
          ? answer.top - frame.top
          : answer.bottom - frame.bottom + 12;
      }
    };
    place();
    // The graph arrives a moment after the notes and takes some of their height: the answer is put
    // back in view when that happens. Your own scrolling does not change the height, so it is kept.
    const observer = new ResizeObserver(place);
    observer.observe(body);
    return () => observer.disconnect();
  }, [row, ask, statement.id]);
  const toggle = (id: string) => () => {
    setExtra(row === id ? null : id);
    if (ask) onAsk();
  };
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
  const roots = statement.argument.roots;
  return (
    <div className="view context" ref={context}>
      {reading?.commentary ? (
        <Lead text={reading.commentary} cites={reading.cites ?? []} where={`${statement.id}/c`} onCite={onCite} />
      ) : (
        <p className="context__lead">{reading?.explains ?? <Linked text={statement.annotation!.reader_context} mentions={statement.annotation!.mentions.reader_context} />}</p>
      )}
      {reading?.caveat && (
        <p className="context__caveat">
          <span className="context__caveat-lead">Keep in mind</span> {reading.caveat}
        </p>
      )}
      <section className="asks" aria-label="Questions about this sentence, and more on it">
        {check && (
          <Fold quiet label={check.q} aside={QUESTIONS.checkLabel} open={row === "check"}
            onToggle={() => { setExtra(null); onAsk(row === "check" ? undefined : "check"); }}>
            <p>{check.a}</p>
            {check.note_ids.map((id) => {
              const note = statement.notes.find((n) => n.id === id);
              const target = { view: "read", edition: edition.info.id, sentence: statement.id, pane: "sources", ask: "check", note: id } as const;
              return note && (
                <p key={id} className="snote__source">
                  <a href={href(target)} onClick={(event) => {
                    if (!plainClick(event)) return;
                    event.preventDefault();
                    navigate(target, { fromQuestion: true });
                  }}>
                    {QUESTIONS.readNote(note.heading)}
                  </a>
                  <span>{[note.publisher, note.date && dateWords(note.date)].filter(Boolean).join(", ")}</span>
                </p>
              );
            })}
            <p className="snote__source">
              {statement.events.direct.length > 0 && <a href={href({ view: "timeline", sentence: statement.id })}>{QUESTIONS.checkTimeline}</a>}
              <a href={href({ view: "questions", checks: true })}>{QUESTIONS.moreChecks}</a>
            </p>
          </Fold>
        )}
        {questions.map((item, index) => (
          <Fold key={item.q} label={item.q} aside={item.for ? READER[item.for] : undefined} open={row === `q${index}`} onToggle={() => { setExtra(null); onAsk(ask === index + 1 ? undefined : index + 1); }}>
            <p>
              <Glossed text={item.a} where={`${statement.id}/a${index + 1}`} />
            </p>
            <AnswerSources refs={answerCitations(statement.id, item, index)} />
          </Fold>
        ))}
        {(reading?.background ?? []).map((piece) => (
          <Fold key={piece.index} quiet label={`Background: ${piece.title}`} aside={piece.for === "newcomer" ? undefined : PRIMER_FOR[piece.for]} open={row === `b${piece.index}`} onToggle={toggle(`b${piece.index}`)}>
            <p>
              <Glossed text={piece.text} />
            </p>
            <p className="snote__source">
              <a href={href({ view: "background", piece: piece.index })}>All the background</a>
            </p>
          </Fold>
        ))}
        {footnotes.map((each) => (
          <Fold key={each.id} quiet label={`${name}’s footnote ${each.label}`} open={row === each.id} onToggle={toggle(each.id)}>
            <button type="button" className="quote extras__note" data-tone={edition.marks.get(each.footnote!.sentence_ids[0])?.topic_ids[0]} onClick={() => onSentence(each.footnote!.sentence_ids[0])} title="Open the notes on this footnote">
              {each.footnote!.segments.map((segment) => segment.text).join("")}
            </button>
          </Fold>
        ))}
        {(connects.length > 0 || linked?.text) && (
          <Fold quiet label="Read with" aside={connects.map(joinLabel).join(", ")} open={row === "with"} onToggle={toggle("with")}>
            <ul className="links__list">
              {connects.map((each) => (
                <li key={each.sentence_id}>
                  <PlaceLink edition={edition} sid={each.sentence_id} to={each.edition_id} label={joinLabel(each)} onSentence={onSentence} />
                  <span>{each.how}</span>
                </li>
              ))}
            </ul>
            {linked?.text && (
              <p className="context__other" data-absent={linked.relation === "addresses" ? undefined : ""}>
                <span className="context__other-lead">{corpus.short(there)}’s essay on this.</span> {linked.text}{" "}
                {byPlace(other, linked.sentence_ids).map(({ sid, label }, index, all) => (
                  <span key={sid}>
                    {index > 0 && (index === all.length - 1 ? " and " : ", ")}
                    <a href={href({ view: "read", edition: there, sentence: sid, pane: "notes" })} title={other.text(sid)}>
                      {label}
                    </a>
                  </span>
                ))}
                {statement.comparisons.length > 0 && (
                  <>
                    {". "}
                    <button type="button" className="textlink" onClick={onOther}>
                      See them side by side
                    </button>
                  </>
                )}
              </p>
            )}
          </Fold>
        )}
        {/* On a phone there is no graph: the claims the sentence makes are rows that open each on the map. */}
        {roots.length > 1 && (
          <Fold quiet narrow label={READING.claimsOnMap} open={row === "map"} onToggle={toggle("map")}>
            <ul className="links__list">
              {roots.map((id) => (
                <li key={id}>
                  <a className="link__place" href={href({ view: "map", claim: id })}>{statement.argument.nodes.find((node) => node.id === id)?.title}</a>
                </li>
              ))}
            </ul>
          </Fold>
        )}
      </section>
    </div>
  );
}

interface LineProps {
  source: SourceCard;
  detail?: string;
  tag?: string;
  flash?: boolean;
  /** The source is another passage of the essay being read. */
  self?: boolean;
}

function SourceLine({ source, detail, tag, flash, self }: LineProps) {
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
      {source.status && COPY[source.status] && source.evidence_url && (
        <span className="src__where">
          {COPY[source.status]}:{" "}
          <a className="out" href={source.evidence_url} target="_blank" rel="noopener">
            {host(source.evidence_url)}
            <OutGlyph />
          </a>
        </span>
      )}
    </li>
  );
}

/**
 * One source as one row: the title links to it, then who published it and when. The words it backs,
 * or the questions it answers, open under it on request.
 */
function SourceRow({ n, title, url, who, more, open, onToggle, flash, at, children }: { n?: number; title: string; url: string; who: string; more(open: boolean): string; open: boolean; onToggle(): void; flash?: boolean; at?: Ref<HTMLLIElement>; children: ReactNode }) {
  return (
    <li ref={at} className="src srcrow" data-open={open ? "" : undefined} data-flash={flash ? "" : undefined}>
      <span className="srcrow__line">
        {n !== undefined && <span className="src__n num" aria-hidden="true">{n}</span>}
        <a className="src__title out" href={url} target="_blank" rel="noopener">
          {title}
          <OutGlyph />
        </a>
        <span className="src__meta">{who}</span>
      </span>
      <button type="button" className="srcrow__open textlink" aria-expanded={open} onClick={onToggle}>{more(open)}</button>
      {open && <div className="srcrow__body">{children}</div>}
    </li>
  );
}

/**
 * Where everything beside the sentence comes from. First the author's own links in the sentence.
 * Then what the research found, one fact a row with its source, marked by how it bears on the
 * sentence. Then the passages behind each answer, grouped by source. In grey at the foot:
 * facts put aside as repeating a neighbour. The earlier rounds' lists of what was looked for and
 * not found are no longer shown: later research found some of it, so a list of absences goes stale.
 */
function Sources({ edition, statement, focus, cite, note, onNote, point, pair, fromCheck }: { fromCheck: boolean; onNote(note?: string): void; pair?: ComparisonPair; point?: string; edition: Edition; statement: Statement; focus: string | null; cite: number | null; note?: string }) {
  const corpus = useCorpus();
  const reading = statement.reading;
  // A fact put aside repeats a neighbour. Where every fact was put aside there is no neighbour in view, so they are shown.
  const inView = statement.notes.filter((each) => !each.aside);
  const notes = inView.length ? inView : statement.notes;
  const aside = inView.length ? statement.notes.filter((each) => each.aside) : [];
  const open = note;
  const test = pair?.test;
  const check = reading?.check;
  const back = fromCheck && check && open && check.note_ids.includes(open) ? {
    label: QUESTIONS.returnCheck(check.q), showClaims: true,
    href: href({ view: "read", edition: edition.info.id, sentence: statement.id, pane: "notes", ask: "check" }),
  } : test && point && pair && test.notes[edition.info.id].id === open ? {
    label: COMPARISON.returnTest(test.question), showClaims: true,
    href: href({ view: "compare", row: point, pair: pair.id, test: true }),
  } : undefined;
  const [more, setMore] = useState<"aside" | null>(null);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (note && aside.some((n) => n.id === note)) setMore("aside");
  }, [statement.id, note, statement.notes]);
  useEffect(() => {
    if (!note) return;
    const target = container.current?.querySelector<HTMLElement>(".snote[data-open]");
    const body = target?.closest<HTMLElement>(".pane__body");
    if (target && body) body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top;
  }, [note, more, statement.id]);
  const toggle = (id: "aside") => () => {
    if (more === id && aside.some((each) => each.id === open)) onNote();
    setMore(more === id ? null : id);
  };
  const name = corpus.short(edition.info.id);
  const links = statement.references.filter((ref) => ref.kind === "source" && ref.source);
  // The sources behind the paragraph's cited phrases, numbered as the paragraph numbers them.
  const cites = reading?.cites ?? [];
  const numbers = useMemo(() => numbered(cites), [cites]);
  const lead = reading?.commentary ?? "";
  const flashed = cite !== null ? cites[cite]?.source.url : undefined;
  const at = useRef<HTMLLIElement>(null);
  // Which source rows are open. A number followed from the explanation opens its own row.
  const [shut, setShut] = useState<Set<string>>(new Set());
  const flip = (id: string) => setShut((was) => {
    const next = new Set(was);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  useEffect(() => {
    const target = at.current;
    const body = target?.closest<HTMLElement>(".pane__body");
    if (flashed && target && body) {
      const phrase = target.querySelector<HTMLElement>("[data-target]");
      const start = phrase && phrase.getBoundingClientRect().bottom - target.getBoundingClientRect().top > body.clientHeight ? phrase : target;
      body.scrollTop += start.getBoundingClientRect().top - body.getBoundingClientRect().top;
    }
  }, [flashed, statement.id, cite]);
  // Never discard a question's locator when the same URL occurs elsewhere.
  const answered = new Map<string, ReturnType<typeof answerCitations>>();
  for (const [index, item] of (reading?.questions ?? []).entries()) {
    for (const ref of answerCitations(statement.id, item, index)) {
      const group = answered.get(ref.source.url) ?? [];
      group.push(ref);
      answered.set(ref.source.url, group);
    }
  }
  return (
    <div className="view sources" ref={container}>
      {links.length > 0 && (
        <section>
          <p className="view__label">Linked by {name} in this sentence</p>
          <ul className="srcs">
            {links.map((ref) => (
              <SourceLine key={ref.id} source={ref.source!} detail={ref.source!.note} tag={`on the words “${ref.label}”`} flash={focus === ref.id} />
            ))}
          </ul>
        </section>
      )}
      {numbers.size > 0 && (
        <section>
          <p className="view__label">Behind the explanation under Context</p>
          <ol className="srcs srcs--cited">
            {[...numbers].map(([url, n]) => {
              const mine = cites.filter((each) => each.source.url === url);
              const source = mine[0].source;
              return (
                <SourceRow key={url} at={url === flashed ? at : undefined} flash={url === flashed} n={n} title={source.title} url={source.url}
                  who={whoAndWhen(source.publisher || host(source.url), source.party, source.date && dateWords(source.date))}
                  open={(url === flashed) !== shut.has(`c${url}`)} onToggle={() => flip(`c${url}`)} more={(on) => on ? READING.hideWords : READING.showWords}>
                  {mine.map((each) => (
                    <span key={each.start} className="src__where" data-target={cite !== null && cites[cite] === each ? "" : undefined}>
                      <q>{lead.slice(each.start, each.end)}</q> {each.locator}
                    </span>
                  ))}
                  <CitationLink occurrence={`${statement.id}~${(cite !== null && flashed === url ? cite : cites.indexOf(mine[0])) + 1}`} />
                </SourceRow>
              );
            })}
          </ol>
        </section>
      )}
      {notes.length > 0 && (
        <section className="snotes">
          <p className="view__label">Found in research for this site</p>
          {notes.map((each) => (
            <NoteRow key={each.id} note={each} passage={open === each.id ? back : undefined} open={open === each.id} onOpen={() => onNote(open === each.id ? undefined : each.id)} />
          ))}
        </section>
      )}
      {answered.size > 0 && (
        <section>
          <p className="view__label">{EVIDENCE.answers}</p>
          <ul className="srcs srcs--answers">
            {[...answered].map(([url, refs]) => {
              const { source } = refs[0];
              return (
                <SourceRow key={url} title={source.title} url={url} who={whoAndWhen(source.publisher || host(url), source.party, source.date && dateWords(source.date))}
                  open={shut.has(`a${url}`)} onToggle={() => flip(`a${url}`)} more={(on) => on ? READING.hideQuestions : READING.showQuestions}>
                  {refs.map((ref) => (
                    <div className="src__answer" key={ref.id}>
                      <a href={href({ view: "read", edition: edition.info.id, sentence: statement.id, pane: "notes", ask: ref.number, row: point, pair: pair?.id })}
                         title={EVIDENCE.returnToQuestion(ref.question)}>{ref.question}</a>
                      <span className="src__where">{ref.locator}</span>
                    </div>
                  ))}
                </SourceRow>
              );
            })}
          </ul>
        </section>
      )}
      {aside.length > 0 && (
        <section className="asks sources__more">
          {aside.length > 0 && (
            <Fold quiet label={aside.length === 1 ? "One more fact from the research" : `${aside.length} more facts from the research`} open={more === "aside"} onToggle={toggle("aside")}>
              <div className="snotes">
                {aside.map((each) => (
                  <NoteRow key={each.id} note={each} passage={open === each.id ? back : undefined} open={open === each.id} onOpen={() => onNote(open === each.id ? undefined : each.id)} />
                ))}
              </div>
            </Fold>
          )}
        </section>
      )}
    </div>
  );
}

function Compare({ edition, sentence, statement, onSentence, point, selected }: { point?: string; selected?: ComparisonPair; edition: Edition; sentence: string; statement: Statement; onSentence: Props["onSentence"] }) {
  const corpus = useCorpus();
  const here = edition.info.id;
  const there = corpus.other(here);
  const other = corpus.editions[there];
  // Use the local quotations while the dated accounts are loading.
  const full = useComparisons();
  const comparisons = statement.comparisons.map((row) =>
    full?.find((each) => each.id === row.id) ?? { ...row, elsewhere: [] });
  const first = comparisons.findIndex((row) => row.id === point);
  if (first > 0) comparisons.unshift(...comparisons.splice(first, 1));
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = view.current?.closest<HTMLElement>(".pane__body");
    if (body) body.scrollTop = 0;
  }, [sentence, point, selected]);
  return (
    <div className="view compare" ref={view}>
      {comparisons.map((row) => {
        const pair = point === row.id && selected?.sides[here].includes(sentence) ? selected : undefined;
        const sides = pair?.sides ?? row.sides;
        const mine = sides[here].filter((id) => id !== sentence);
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
            {pair ? <p className="compare__crux"><strong>{MAP_COMPARE.reading}.</strong> {pair.reading}</p> : <>
              <dl className="compare__short">
                {[there, here].map((side) => (
                  <div key={side} data-absent={/doesn’t mention/.test(row.short[side]) ? "" : undefined}>
                    <dt>{corpus.short(side)}</dt>
                    <dd>{row.short[side]}</dd>
                  </div>
                ))}
              </dl>
              <p className="compare__crux">{row.crux}</p>
            </>}
            <p className="view__label">In {corpus.short(there)}’s words</p>
            <div className="compare__quotes">
              {sides[there].map((id) => (
                <a key={id} className="quote" data-tone={other.marks.get(id)?.topic_ids[0]} href={href({ view: "read", edition: there, sentence: id, pane: "compare", row: row.id, pair: pair?.id })} title={`Open this sentence in ${corpus.short(there)}’s essay`}>
                  <Words edition={other} sentence={id} />
                </a>
              ))}
            </div>
            {/* What happened outside the essays is depth: one row that opens, after the authors' own words. */}
            {!pair && <OutsideEvidence point={row} />}
            <p className="view__foot">
              {mine.length > 0 && (
                <>
                  Paired with this sentence and <Places edition={edition} sentences={mine} onSentence={(id) => onSentence(id, "compare", row.id)} /> of {corpus.short(here)}’s essay.{" "}
                </>
              )}
              <ComparisonActions point={row} pair={pair?.id}>
                {pair && <a className="comparison-link" href={href({ view: "compare", row: row.id, pair: pair.id })}>{MAP_COMPARE.pair}</a>}
                <a href={href({ view: "compare", row: row.id })}>{COMPARISON.detail}</a>
              </ComparisonActions>
            </p>
            {pair && <PairTest point={row} pair={pair} />}
            {pair && <Records point={row} pair={pair.id} />}
          </article>
        );
      })}
    </div>
  );
}

/**
 * The graph under the notes, across the pane's whole width: the claim this sentence makes in the
 * middle, what backs it on the left and what it backs on the right. It takes all the height the
 * notes above it leave, and the drawing is fitted to that height. When the sentence makes two or
 * three claims, their titles stand in a row above the drawing and the one drawn is marked. One line
 * under the drawing says the claim in a sentence and where the essay makes it, or, while a card is
 * under the pointer, how that claim and this one are linked.
 *
 * A card is also a way into the essay. While the pointer is on it, the sentences that make its
 * claim are marked in the essay. Selecting it opens its claim in the middle of the graph, marks
 * those sentences and brings the nearest into view. "Back to the sentence" in the bar above (or
 * Escape, or the browser's Back) returns the graph and the essay to the sentence in hand.
 */
function GraphDock({ edition, statement, claim, onSentence, onClaim, onPlaces }: { edition: Edition; statement: Statement; claim: string | null; onSentence(id: string): void; onClaim(id: string | null): void; onPlaces: Props["onPlaces"] }) {
  const corpus = useCorpus();
  const graph = useGraph(!!claim && !statement.argument.roots.includes(claim));
  const [note, setNote] = useState<{ id: string; title: string; text: string } | null>(null);
  const [drawn, setDrawn] = useState(0);
  const roots = statement.argument.roots;
  const subject = claim ?? roots[0] ?? null;
  // The claims around the sentence arrive with it; a claim opened from the graph needs the whole graph.
  const local = useMemo(() => {
    if (!subject) return null;
    if (claim && !roots.includes(claim)) {
      if (!graph?.nodes[claim]) return null;
      const edges = graph.edges.filter((edge) => edge.from === claim || edge.to === claim);
      const ids = new Set([claim, ...edges.flatMap((edge) => [edge.from, edge.to])]);
      return { nodes: [...ids].map((id): ClaimNode => ({ id, ...graph.nodes[id] })), edges };
    }
    return { nodes: statement.argument.nodes, edges: statement.argument.edges };
  }, [claim, graph, statement, subject, roots]);
  useEffect(() => setNote(null), [subject]);
  const center = local?.nodes.find((node) => node.id === subject);
  const under = note ? local?.nodes.find((node) => node.id === note.id) : undefined;
  // Where the essay being read makes the opened claim, and the claim under the pointer.
  const opened = claim && center ? center.sentence_ids.filter((id) => edition.marks.has(id)).join(" ") : "";
  const pointing = under ? under.sentence_ids.filter((id) => edition.marks.has(id)).join(" ") : "";
  useEffect(() => onPlaces("open", claim, opened ? opened.split(" ") : []), [onPlaces, claim, opened]);
  useEffect(() => onPlaces("point", null, pointing ? pointing.split(" ") : []), [onPlaces, pointing]);
  useEffect(
    () => () => {
      onPlaces("open", null, []);
      onPlaces("point", null, []);
    },
    [onPlaces],
  );
  if (!subject || !local || !center) return null;
  // The link between the claim under the pointer and the one in the middle, for the line under the drawing.
  const pointed = under && under.id !== subject ? under : undefined;
  const link = pointed ? local.edges.find((edge) => (edge.from === subject && edge.to === pointed.id) || (edge.to === subject && edge.from === pointed.id)) : undefined;
  const otherName = corpus.short(corpus.other(edition.info.id));
  return (
    <section className="dock" aria-label="Graph of the claims around this sentence">
      {roots.length > 1 && roots.includes(subject) && (
        <div className="dock__claims" role="group" aria-label={READING.claims}>
          {roots.map((id) => (
            <button key={id} type="button" className="dock__claim" aria-pressed={id === subject} onClick={() => id !== subject && onClaim(id === roots[0] ? null : id)}>
              {statement.argument.nodes.find((node) => node.id === id)?.title}
            </button>
          ))}
        </div>
      )}
      {/* The least the drawing is given. Whatever height the notes above leave is added to it (read.css). */}
      <div className="dock__canvas" style={{ height: `clamp(6.5rem, ${drawn + 12}px, 29vh)` }}>
        <LocalGraph otherEssay={otherName} nodes={local.nodes} edges={local.edges} subject={subject} home={claim && !roots.includes(claim) ? roots : []} moreHref={href({ view: "map", claim: subject })} onOpen={(id) => (id === subject ? undefined : onClaim(id === roots[0] ? null : id))} onNote={setNote} onHeight={setDrawn} />
      </div>
      {/* Every line this caption can show is laid in the same cell, so its height is that of the
          longest and the drawing above it never moves when the pointer crosses a card. The card
          under the pointer is lit, so the line does not repeat its title. */}
      <div className="dock__explain" aria-live="polite">
        <p data-on={pointed && link ? undefined : ""}>
          {center.text}{" "}
          <span className="dock__places">
            {claim && !roots.includes(claim) ? "Marked with a dashed line at" : "From"} <Places edition={edition} sentences={center.sentence_ids} onSentence={onSentence} />.
          </span>
        </p>
        {local.nodes
          .filter((node) => node.id !== subject)
          .map((node) => {
            const edge = local.edges.find((each) => (each.from === subject && each.to === node.id) || (each.to === subject && each.from === node.id));
            if (!edge) return null;
            const on = pointed?.id === node.id;
            return (
              <p key={node.id} data-on={on ? "" : undefined} aria-hidden={on ? undefined : true}>
                {edge.reads_as ?? edge.why}{" "}
                {edge.comparison_id ? (
                  <span className="dock__basis comparison-link">{MAP_COMPARE.with(otherName)}</span>
                ) : edge.basis === "stated" ? (
                  <span className="dock__basis" title="The author makes this link in the essay">
                    Stated in <Places edition={edition} sentences={edge.stated_in.filter((id) => edition.marks.has(id))} onSentence={onSentence} />
                  </span>
                ) : edge.basis === "reconstructed" ? (
                  <span className="dock__basis" title="The author does not make this link in so many words. It is this site’s reading of the argument.">
                    {MAP_EVIDENCE.reading}
                  </span>
                ) : null}
              </p>
            );
          })}
      </div>
    </section>
  );
}

export function Pane(props: Props) {
  const { edition, sentence, state, view, claim, focus } = props;
  const corpus = useCorpus();
  const wide = useWide();
  const [off, setOff] = useState(graphOff);
  const { previewGraph } = useTour();
  const marks = sentence ? edition.marks.get(sentence) : undefined;
  // The graph is on by default on a wide screen, under every tab. A claim opened in it, or the tour,
  // shows it even when you turned it off.
  const graphOpen = wide && (!!claim || previewGraph || !off);
  const detail = view === "sources" || view === "compare" || graphOpen;
  // The explanation arrives first in its own small file; the sentence's full record (the graph, its
  // sources and the comparison) follows when it is wanted, so the notes never wait for it.
  const light = usePassage(edition, sentence, false);
  const heavy = usePassage(edition, detail ? sentence : null, true);
  const statement = heavy.value && heavy.value.id === sentence ? heavy.value : light.value;
  const ready = statement && statement.id === sentence ? statement : undefined;
  const failed = (light.failed && !ready) || (detail && heavy.failed && (view === "sources" || view === "compare"));
  const retry = () => {
    light.retry();
    heavy.retry();
  };
  // Keep the pane steady during automatic scrolling within an essay. An explicit
  // selection must wait for its own text, since question and citation numbers
  // start again in every sentence.
  const last = useRef<Statement | ReadingContext | undefined>(undefined);
  if (ready) last.current = ready;
  const preview = state !== "selected" && sentence && last.current && edition.marks.has(last.current.id);
  const held = ready ?? (preview && !failed ? last.current : undefined);
  const full = held && "original_text" in held ? held : undefined;
  const there = corpus.short(corpus.other(edition.info.id));
  // The marks that came with the essay say what each tab holds, before the sentence's detail arrives.
  const sourceCount = marks ? marks.links + marks.notes + marks.questions : 0;
  const compareCount = marks?.comparison_ids.length ?? 0;
  // A single passage can be evidence for both a difference and a one-sided proposal.
  const stance = props.comparison
    ? ready?.comparisons.find((row) => row.id === props.comparison)?.stance
    : marks?.comparison_stance;
  const related = props.event && ready?.events.context.includes(props.event);
  const eventCount = (marks?.events ?? 0) + (related ? 1 : 0);
  const has: Record<PaneView, boolean> = { notes: true, timeline: eventCount > 0, sources: sourceCount > 0, compare: compareCount > 0 };
  const shown: PaneView = has[view] ? view : "notes";
  const tabs: { id: PaneView; label: string; count?: number; none: string }[] = [
    { id: "notes", label: "Context", none: "" },
    { id: "timeline", label: "Timeline", count: eventCount, none: "The research ties no dated event to this sentence" },
    { id: "sources", label: "Sources", none: "No source is recorded for this sentence" },
    { id: "compare", label: COMPARISON.tab(there, stance), count: compareCount, none: `No point of the comparison includes this sentence` },
  ];

  let body: ReactNode;
  if (!sentence || !marks) body = <p className="view view--empty">Scroll the essay or select a sentence. Its notes appear here.</p>;
  else if (failed) body = <p className="view view--empty" role="alert">
    {EVIDENCE.failed} <button className="textlink" type="button" onClick={retry}>{EVIDENCE.retry}</button>
  </p>;
  else if (shown === "timeline" && held) body = <SentenceTimeline selected={props.event} edition={edition} statement={held} />;
  else if (shown === "sources" && full) body = <Sources fromCheck={props.ask === "check"} edition={edition} statement={full} focus={focus} cite={props.cite ? props.cite - 1 : null} note={props.note} point={props.comparison} pair={props.pair} onNote={(note) => props.onView("sources", { note })} />;
  else if (shown === "compare" && full) body = <Compare point={props.comparison} selected={props.pair} edition={edition} sentence={full.id} statement={full} onSentence={props.onSentence} />;
  else if (shown === "notes" && held) body = <Context edition={edition} statement={held} focus={focus} ask={props.ask} onAsk={(ask) => props.onView("notes", { ask })} onSentence={(id) => props.onSentence(id)} onOther={() => props.onView("compare")} onCite={(index) => props.onView("sources", { cite: index + 1 })} />;
  else body = <p className="view view--empty" role="status">{EVIDENCE.loading}</p>;

  const paneBody = useRef<HTMLDivElement>(null);
  const toggleGraph = () => {
    const next = !graphOpen;
    setOff(!next);
    if (claim) props.onClaim(null);
    try {
      if (next) localStorage.removeItem(GRAPH_KEY);
      else localStorage.setItem(GRAPH_KEY, "1");
    } catch {
      // Keep the choice for this session when storage is disabled.
    }
  };
  const location = sentence && `${corpus.short(edition.info.id)} ${sentenceLabel(edition, sentence)}`;
  const pinned = state === "selected";
  const roots = held && held.id === sentence ? held.argument.roots : [];
  const away = !!claim && !!full && !full.argument.roots.includes(claim);
  const mapClaim = claim ?? roots[0];
  return (
    <aside
      className="pane"
      aria-label="Notes on the sentence in hand"
      data-state={state}
      onPointerEnter={() => props.onInside(true)}
      onPointerLeave={() => props.onInside(false)}
      onPointerDownCapture={(event) => state === "preview" && !(event.target as HTMLElement).closest(".pane__bar") && props.onEngage()}
    >
      <div className="tabs" role="tablist" aria-label="What to show for this sentence">
        {tabs.map((tab, index) => (
          <button key={tab.id} type="button" role="tab" className="tabs__tab" aria-selected={shown === tab.id} disabled={!sentence || !has[tab.id]} title={sentence && !has[tab.id] ? tab.none : undefined} aria-keyshortcuts={String(index + 1)} onClick={() => {
              if (tab.id === "notes" && paneBody.current) paneBody.current.scrollTop = 0;
              props.onView(tab.id);
            }}>
            {tab.label}
          </button>
        ))}
      </div>
      {/* A new passage starts at the top. A linked answer, source or event then positions itself. */}
      <div ref={paneBody} key={held?.id + ":" + shown} className="pane__body" role="tabpanel" aria-busy={!!sentence && !failed && (!ready || ((shown === "sources" || shown === "compare") && !full))} inert={!!held && !ready}>
        {body}
      </div>
      {/* One bar between the notes and the graph, in the order a reader reaches for it: what the
          notes follow, the way back to the highlighted sentence, then the map and the graph. */}
      <div className="pane__bar">
        <div className="mode-switch" role="group" aria-label={READING.mode}>
          <button type="button" className="mode-switch__side" aria-pressed={!pinned} title={READING.autoTip}
            aria-keyshortcuts={pinned ? "Escape" : undefined} onClick={pinned ? props.onAuto : undefined}>
            {READING.auto}
          </button>
          <button type="button" className="mode-switch__side" aria-pressed={pinned} title={READING.manualTip}
            disabled={!pinned && !sentence} onClick={pinned ? undefined : props.onManual}>
            {READING.manual}
          </button>
        </div>
        {away ? (
          <button type="button" className="pane__back textlink" onClick={() => props.onClaim(null)} title={READING.backTip} aria-keyshortcuts="Escape">
            {READING.back}
          </button>
        ) : location && (
          <button type="button" className="pane__place textlink" title={READING.returnTo(location)} onClick={props.onReturn}>{location}</button>
        )}
        {mapClaim && (
          <a className="pane__map textlink" href={href({ view: "map", claim: mapClaim })}>{READING.wholeMap}</a>
        )}
        {wide && roots.length > 0 && (
          <button type="button" role="switch" className="pane-switch" aria-checked={graphOpen} title={READING.graphTip} onClick={toggleGraph}>
            {READING.graph}
            <span className="pane-switch__track" aria-hidden="true" />
          </button>
        )}
      </div>
      {graphOpen && full && sentence && marks && <GraphDock edition={edition} statement={full} claim={claim} onSentence={(id) => props.onSentence(id)} onClaim={props.onClaim} onPlaces={props.onPlaces} />}
    </aside>
  );
}
