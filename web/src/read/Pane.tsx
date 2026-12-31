// The pane beside the essay is about one sentence, the one lit in the essay, always. Its tabs each
// answer one question about it and take the pane's whole height:
//   Context          the sentence explained: what it means and how the thing it describes works,
//                    questions you might ask here with their answers, and related sentences
//   Graph            the claim the sentence makes, what backs it and what it leads to
//   Timeline         the dated events the research ties to it
//   Sources          the author's own links, then what the research found, one fact a row with its source
//   Compare          what the other essay says on the same point
// A tab the sentence has nothing for is greyed out. The tab chosen stays while the sentence changes.
//
// At the foot is one quiet bar: Auto select or Manual, the paragraph number (the way back to the
// highlighted sentence), and on the Graph tab, Whole map.
//
// A name of a source inside a note is a link to that source, and the same source is listed under
// Sources. Auto select and Manual are the Library reader's two states
// (reader/page/ModeSwitch.tsx): Auto follows the sentence on the reading line; selecting holds it.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type Ref, type RefObject } from "react";
import { edgeKey, type ClaimEdge, type Cite, type ComparisonPair, type Question, type ClaimNode, type Edition, type EditionId, type Mention, type Note, type Reading, type ReadingContext, type SourceCard, type Statement } from "../api";
import { useCitationSource, useComparisons, useCorpus, useGraph, usePassage } from "../corpus";
import { Glossed, useGloss } from "../glossary/gloss";
import { LocalGraph } from "../graph/LocalGraph";
import { countLinks, FIRST, firstOf, groupsAround } from "../graph/neighbours";
import { href, navigate, type PaneView, type QuestionKey } from "../router";
import { PairTest, SaidElsewhere } from "../compare/OutsideEvidence";
import { SentenceTimeline } from "../timeline/SentenceTimeline";
import { byPlace, placeLabels, placeName, sentenceLabel, spokenPlace } from "../sources/where";
import { focusByKeys, moveFocus, nextTab, usingKeys } from "../keys";
import { passageUrl, READING, QUESTIONS, EVIDENCE, BEARS, COMPARISON, COPY, MAP_COMPARE, PARTY, PRIMER_FOR, dateWords, NOTE_STATUS, host } from "../words";
import { OutGlyph } from "./glyphs";
import { leadQuestions } from "./leads";
import { comparisonsFor, FIRST_COMPARISONS } from "./pairs";
import { Words } from "./Words";

export type PaneState = "following" | "selected";

interface Props {
  edition: Edition;
  sentence: string | null;
  state: PaneState;
  /** The tab the reader chose. A tab the sentence has nothing for falls back to the explanation. */
  view: PaneView;
  /** A claim opened in the graph tab, in place of the sentence's own. */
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
  /** What the status line was last about, kept while the pane is put away; null until the page has settled. */
  said: RefObject<string | null>;
  /** Put the pane away and read the essay alone. */
  onClose(): void;
  onAuto(): void;
  onManual(): void;
  onReturn(): void;
  /** `push`: a link pressed inside the pane, so the browser's Back returns to where it was pressed. */
  onView(view: PaneView, target?: { ask?: QuestionKey; note?: string; cite?: number; row?: string }, push?: boolean): void;
  onSentence(sentence: string): void;
  onClaim(claim: string | null): void;
  /** The sentences of this essay that make a claim of the graph: `open` the claim opened in it, `point` the card under the pointer. */
  onPlaces(kind: "open" | "point", claim: string | null, sentences: readonly string[]): void;
}

// The graph was once a switch under every tab, and its choice was stored. It is a tab now: the
// stored choices are cleared so they do not linger.
try {
  for (const key of ["fer-graph-off", "fer-graph-choice", "fer-graph-8"]) localStorage.removeItem(key);
} catch {
  // Storage is unavailable: nothing to clear.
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

/** Sentences as short links to their places: "¶12, ¶14 and note 3". Each opens its sentence on the Graph tab. */
function Places({ edition, sentences }: { edition: Edition; sentences: readonly string[] }) {
  const corpus = useCorpus();
  const places = byPlace(edition, [...sentences]);
  return (
    <>
      {places.map(({ sid, label }, index) => (
        <span key={sid}>
          {index > 0 && (index === places.length - 1 ? " and " : ", ")}
          <a href={href({ view: "read", edition: edition.info.id, sentence: sid, pane: "graph" })} aria-label={placeName(corpus.short(edition.info.id), edition, sid)} title={edition.text(sid)}>{label}</a>
        </span>
      ))}
    </>
  );
}

function CitationLink({ occurrence, showClaims, passage, title }: { occurrence: string; showClaims?: boolean; passage?: string; title: string }) {
  const use = useCitationSource(occurrence);
  if (!use) return null;
  return <>
    {showClaims && use.claims?.map((claim) => (
      <a key={claim.id} href={href({ view: "map", claim: claim.id, panel: "evidence", note: occurrence })}>
        {EVIDENCE.onMap(claim.title)}
      </a>
    ))}
    <a href={href({ view: "sources", source: use.source, from: occurrence })}
      aria-label={passage ? EVIDENCE.passageInSources(passage) : EVIDENCE.openOf(title)}>
      {passage ? EVIDENCE.inSources : EVIDENCE.open}
    </a>
  </>;
}

/** In both tabs a question keeps the same ordinal even when it draws on several records. */
function answerCitations(sid: string, item: Question, index: number) {
  if (!item.source) return [];
  return [{ source: item.source, locator: item.locator }, ...(item.also ?? [])].map((ref, offset) => {
    const url = passageUrl(ref.source.id, ref.source.url, ref.locator);
    return { ...ref, url, question: item.q, number: index + 1, id: `${sid}?${index + 1}${offset ? "." + (offset + 1) : ""}` };
  });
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
    const { source, locator, id, url } = group[0];
    const credit = [source.publisher, source.date && dateWords(source.date)].filter(Boolean).join(", ");
    if (group.length === 1) return (
      <p className="snote__source" key={id}>
        <a className="out" href={url} target="_blank" rel="noopener">{source.title}<OutGlyph /></a>
        <span>{locator}</span>
        <CitationLink occurrence={id} title={source.title} />
        <span>{credit}</span>
      </p>
    );
    return (
      <div key={id} className="ask__document">
        <strong>{source.title}</strong> {credit}
        {group.map((ref) => (
          <p key={ref.id} className="snote__source">
            <a className="out" href={ref.url} target="_blank" rel="noopener">
              {ref.locator || ref.source.title}<OutGlyph />
            </a>
            <CitationLink occurrence={ref.id} passage={ref.locator} title={ref.source.title} />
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
            <a className="out" href={passageUrl(note.source_id, note.url, note.locator)} target="_blank" rel="noopener">
              {where}
              <OutGlyph />
            </a>
            <span>{note.locator}</span>
            {note.date && <span>{dateWords(note.date)}</span>}
            {passage && <a href={passage.href} onClick={returnToQuestion}>{passage.label}</a>}
            <CitationLink occurrence={note.id} showClaims={!passage || passage.showClaims} title={where} />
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

/** The sources behind a paragraph's cited phrases, numbered in the order they are first cited. */
/** Splits glossed text into everything before its last word, and that word (or a term ending there). */
function lastWord(words: ReactNode): [ReactNode[], ReactNode[]] {
  const list = Array.isArray(words) ? [...words] : [words];
  const end = list.pop();
  if (typeof end !== "string") return [list, end === undefined ? [] : [end]];
  const cut = end.search(/\S+\s*$/);
  return cut <= 0 ? [list, [end]] : [[...list, end.slice(0, cut)], [end.slice(cut)]];
}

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
    const piece = (nodes: ReactNode, key: string | number) =>
      over.length ? (
        <span key={key} className="cited" data-lit={lit !== null && over.includes(lit) ? "" : undefined}>
          {nodes}
        </span>
      ) : (
        <span key={key}>{nodes}</span>
      );
    const marks = cites.flatMap((cite, index) =>
      markAt(cite) !== b
        ? []
        : [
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
          ],
    );
    if (!marks.length) {
      out.push(piece(words, a));
      continue;
    }
    // A footnote number never starts a line: it is kept together with the word before it.
    const [head, last] = lastWord(words);
    out.push(piece(head, a));
    out.push(
      <span key={`k${a}`} className="cite-keep">
        {piece(last, `t${a}`)}
        {marks}
      </span>,
    );
  }
  return <p className="context__lead">{out}</p>;
}

/**
 * The explanation as a few points to take in at a glance. Each is led by its point in bold and keeps
 * the source marks of the facts it states; a mark opens that source under Sources, as in the paragraph.
 */
function Points({ bullets, cites, where, onCite }: { bullets: NonNullable<Reading["bullets"]>; cites: readonly Cite[]; where: string; onCite(index: number): void }) {
  const gloss = useGloss();
  const numbers = useMemo(() => numbered(cites), [cites]);
  const seen = new Set<string>();
  return (
    <ul className="context__lead context__points bullets">
      {bullets.map((bullet, index) => {
        const words = gloss(bullet.text, seen, `b${index}`, where);
        const marks = bullet.cites.flatMap((at) => {
          const cite = cites[at];
          return cite
            ? [
                <sup key={`n${at}`} className="cite-n">
                  <button
                    type="button"
                    onClick={() => onCite(at)}
                    title={`${cite.source.title}${cite.source.publisher ? `, ${cite.source.publisher}` : ""}. ${cite.locator}`}
                    aria-label={`Source ${numbers.get(cite.source.url)}: ${cite.source.title}`}
                  >
                    {numbers.get(cite.source.url)}
                  </button>
                </sup>,
              ]
            : [];
        });
        // A footnote number never starts a line: it is kept together with the word before it.
        const [head, last] = lastWord(words);
        return (
          <li key={index}>
            <b>{bullet.point}</b> {head}
            <span className="cite-keep">
              {last}
              {marks}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * What a reader needs beside the sentence, as one paragraph and one list. The paragraph explains
 * the sentence: what it means, the background it assumes and how the thing it describes works.
 * The list is the questions a reader would ask here, each opening to its answer and the answer's
 * source. Under them, in the same form and in grey: the background, the author's footnote, and
 * the sentences to read with this one. That last row also holds, when opened, one paragraph on
 * what the other essay says on the point.
 *
 * The pane is not left half empty. With no question named in the address, the first question opens
 * when more than a quarter of the pane is empty, then the next while all of it still fits; this
 * writes nothing to the address. A question named in the address opens alone.
 */
function Context({ edition, statement, focus, ask, onAsk, onSentence, onOther, onCite }: { edition: Edition; statement: ReadingContext | Statement; focus: string | null; ask: QuestionKey | null; onAsk(index?: QuestionKey): void; onSentence(id: string): void; onOther(row?: string): void; onCite(index: number): void }) {
  const corpus = useCorpus();
  const reading = statement.reading;
  const footnotes = statement.references.filter((each) => each.kind === "footnote" && each.footnote);
  // Questions live in the address, so a return from the source opens the same answer.
  const [extra, setExtra] = useState<string | null>(null);
  useEffect(() => {
    setExtra(footnotes.find((each) => each.id === focus)?.id ?? null);
  }, [statement.id, focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const check = reading?.check;
  const row = ask === "check" ? "check" : typeof ask === "number" ? `q${ask - 1}` : extra;
  const context = useRef<HTMLDivElement>(null);
  const questions = reading?.questions ?? [];
  // The three questions that lead, by their place in the stored order; the rest are one press away.
  const leads = leadQuestions(reading).map((n) => n - 1);
  const rest = questions.map((_, index) => index).filter((index) => !leads.includes(index));
  const inLead = row !== null && leads.some((index) => row === `q${index}`);
  const [spread, setSpread] = useState<string | null>(null);
  // An answer, footnote or list opened by an address, or by a footnote mark in the essay, is always in view.
  const all = spread === statement.id || (row !== null && !inLead);
  // Questions opened to use the room: how many from the first, and any of them closed again.
  // An address that names a question turns this off for the sentence.
  const [fill, setFill] = useState({ id: statement.id, named: ask !== null, count: 0, done: false, closed: [] as number[] });
  const room = fill.id === statement.id ? fill : { id: statement.id, named: ask !== null, count: 0, done: false, closed: [] };
  if (room !== fill) setFill(room);
  const filled = (index: number) => !room.named && !all && leads.indexOf(index) >= 0 && leads.indexOf(index) < room.count && !room.closed.includes(index);
  useLayoutEffect(() => {
    // What the other essay says stands above the questions, so its room is taken first.
    if (room.named || room.done || (waits && !rows)) return;
    const body = context.current?.closest<HTMLElement>(".pane__body");
    if (!body || !body.clientHeight) return;
    // A question opens by itself only when the whole of its answer fits above the foot, with room to
    // spare, and is no wall of text; otherwise it stays closed and the room stays empty. The notes are
    // measured themselves: the pane's scrollHeight is never less than its own height.
    const over = context.current!.offsetHeight > body.clientHeight - 16;
    const wall = [...context.current!.querySelectorAll<HTMLElement>(".ask[data-open] .ask__a p, .ask[data-open] .ask__a")]
      .some((block) => block.getBoundingClientRect().height / (parseFloat(getComputedStyle(block).lineHeight) || 24) > 7.5 && !block.querySelector("p"));
    if (room.count > 0 && (over || wall)) return setFill({ ...room, count: room.count - 1, done: true });
    const spare = body.clientHeight - context.current!.offsetHeight;
    if (!over && spare > body.clientHeight * 0.25 && room.count < leads.length) setFill({ ...room, count: room.count + 1 });
    else setFill({ ...room, done: true });
  });
  // A pane that grows (a larger window) may have room for more.
  useEffect(() => {
    const body = context.current?.closest<HTMLElement>(".pane__body");
    if (!body) return;
    let height = body.clientHeight;
    const observer = new ResizeObserver(() => {
      if (Math.abs(body.clientHeight - height) < 40) return;
      height = body.clientHeight;
      setFill((was) => (was.named ? was : { ...was, count: 0, done: false, closed: [] }));
    });
    observer.observe(body);
    return () => observer.disconnect();
  }, [statement.id]);
  useEffect(() => {
    if (!ask || ask === "plain") return;
    const question = context.current?.querySelector<HTMLElement>(".ask[data-open]");
    const body = question?.closest<HTMLElement>(".pane__body");
    if (!question || !body) return;
    const place = () => {
      const answer = question.getBoundingClientRect();
      const frame = body.getBoundingClientRect();
      // Preserve the explanation above a short answer. For long answers keep
      // the question visible and let the reader scroll through its sources.
      if (answer.top < frame.top || answer.bottom > frame.bottom) {
        const lead = context.current?.querySelector(".context__lead")?.getBoundingClientRect();
        // scrollTop rounds to pixels. Keep the first line when both fit to within a pixel.
        const keep = lead && answer.bottom - lead.top <= frame.height + 1 ? Math.ceil(lead.top - frame.top) : Infinity;
        body.scrollTop += answer.top < frame.top || answer.height > frame.height - 20
          ? answer.top - frame.top
          : Math.min(answer.bottom - frame.bottom + 12, keep);
        // No row is left showing half its letters at the top edge: one cut there scrolls clear.
        const top = body.getBoundingClientRect().top;
        for (const row of context.current?.querySelectorAll<HTMLElement>(".ask, .xdiff, .context__against") ?? []) {
          const edge = row.getBoundingClientRect();
          if (edge.top < top - 1 && edge.bottom > top + 1 && row !== question) body.scrollTop += edge.bottom - top;
        }
      }
    };
    place();
    // The pane can change height after the answer opens (a window resized, the phone's bars): the
    // answer is put back in view when that happens. Your own scrolling does not change the height.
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
  // Where an explanation or the other essay's line has its points written out, the points show; the
  // full paragraph is one press away, never both at once.
  const [whole, setWhole] = useState({ id: statement.id, lead: false, other: false });
  const full = whole.id === statement.id ? whole : { id: statement.id, lead: false, other: false };
  // What the other essay says on this sentence comes straight after the explanation. Where a
  // recorded comparison that includes this sentence says the essays differ, its question and each
  // side's one-line position stand there (the first such row the Compare tab shows). Otherwise,
  // where the other essay takes up the point, its paragraph does. Never both; until the full record
  // has arrived for a sentence marked as differing, neither, so nothing jumps.
  const marked = edition.marks.get(statement.id)?.comparison_stance;
  const waits = marked === "disagree" || marked === "differently";
  const rows = "original_text" in statement ? statement.comparisons : null;
  const differ = rows?.find((row) => (row.stance === "disagree" || row.stance === "differently") && row.sides[edition.info.id]?.includes(statement.id));
  const lifted = !differ && (!waits || rows) && linked?.text && linked.relation === "addresses";
  const places = byPlace(other, linked?.sentence_ids ?? []).map(({ sid, label }, index, all) => (
    <span key={sid}>
      {index > 0 && (index === all.length - 1 ? " and " : ", ")}
      <a href={href({ view: "read", edition: there, sentence: sid, pane: "notes" })} aria-label={placeName(corpus.short(there), other, sid)} title={other.text(sid)}>
        {label}
      </a>
    </span>
  ));
  const otherView = linked?.bullets?.length && !full.other ? (
    <div className="context__other context__other--points">
      <ul className="bullets context__sides">
        {linked.bullets.map((each) => (
          <li key={each.point}>
            <b>{each.point}</b> {each.text}
          </li>
        ))}
      </ul>
      <p className="context__other-foot">
        {places.length > 0 && <>In {corpus.short(there)}’s essay: {places}. </>}
        <button type="button" className="textlink" onClick={() => setWhole({ ...full, other: true })}>
          Read it in full
        </button>
        {statement.comparisons.length > 0 && (
          <>
            {" · "}
            <button type="button" className="textlink context__side" onClick={() => onOther()}>
              {COMPARISON.sideBySide}
            </button>
          </>
        )}
      </p>
    </div>
  ) : linked?.text ? (
    <p className="context__other" data-absent={linked.relation === "addresses" ? undefined : ""}>
      <span className="context__other-lead">{corpus.short(there)}’s essay on this.</span> {linked.text}{" "}
      {byPlace(other, linked.sentence_ids).map(({ sid, label }, index, all) => (
        <span key={sid}>
          {index > 0 && (index === all.length - 1 ? " and " : ", ")}
          <a href={href({ view: "read", edition: there, sentence: sid, pane: "notes" })} aria-label={placeName(corpus.short(there), other, sid)} title={other.text(sid)}>
            {label}
          </a>
        </span>
      ))}
      {statement.comparisons.length > 0 && (
        <>
          {". "}
          <button type="button" className="textlink context__side" onClick={() => onOther()}>
            {COMPARISON.sideBySide}
          </button>
        </>
      )}
      {linked.bullets?.length ? (
        <>
          {" · "}
          <button type="button" className="textlink" onClick={() => setWhole({ ...full, other: false })}>
            Show the short version
          </button>
        </>
      ) : null}
    </p>
  ) : null;
  const question = (index: number) => {
    const item = questions[index];
    return (
      <Fold key={item.q} label={item.q} open={row === `q${index}` || filled(index)} onToggle={() => {
        // A question opened to use the room closes where it is; any other opens by the address.
        if (filled(index) && row !== `q${index}`) return setFill({ ...room, done: true, closed: [...room.closed, index] });
        setExtra(null);
        // The list the question stands in stays as it is when the answer closes.
        if (!leads.includes(index)) setSpread(statement.id);
        onAsk(ask === index + 1 ? undefined : index + 1);
      }}>
        <p>
          <Glossed text={item.a} where={`${statement.id}/a${index + 1}`} />
        </p>
        <AnswerSources refs={answerCitations(statement.id, item, index)} />
      </Fold>
    );
  };
  return (
    <div className="view context" ref={context}>
      {ask === "plain" && reading?.plain && (
        <p className="context__plain">
          <span className="context__caveat-lead">{READING.simply}</span> {reading.plain}
        </p>
      )}
      {reading?.commentary && reading.bullets?.length && !full.lead ? (
        <Points bullets={reading.bullets} cites={reading.cites ?? []} where={`${statement.id}/c`} onCite={onCite} />
      ) : reading?.commentary ? (
        <Lead text={reading.commentary} cites={reading.cites ?? []} where={`${statement.id}/c`} onCite={onCite} />
      ) : (
        <p className="context__lead">{reading?.explains ?? <Linked text={statement.annotation!.reader_context} mentions={statement.annotation!.mentions.reader_context} />}</p>
      )}
      {reading?.commentary && reading.bullets?.length ? (
        <p className="context__whole">
          <button type="button" className="textlink" onClick={() => setWhole({ ...full, lead: !full.lead })}>
            {full.lead ? "Show the short version" : "Read the full explanation"}
          </button>
        </p>
      ) : null}
      {reading?.caveat && (
        <p className="context__caveat">
          <span className="context__caveat-lead">Keep in mind</span> {reading.caveat}
        </p>
      )}
      {differ && (
        <div className="xdiff">
          <p className="xdiff__title">{differ.title}</p>
          <dl className="xdiff__pair">
            {(["amodei", "openai"] as const).map((side) => (
              <div key={side} data-essay={side}>
                <dt>{corpus.short(side)}</dt>
                {/* Each short answer opens with the author’s name, which the row already prints. */}
                <dd>{differ.short[side].replace(`${corpus.short(side)} `, "")}</dd>
              </div>
            ))}
          </dl>
          <p className="context__other-foot">
            <button type="button" className="textlink context__side" onClick={() => onOther(differ.id)}>{COMPARISON.sideBySide}</button>
          </p>
        </div>
      )}
      {lifted && (
        <div className="context__against">{otherView}</div>
      )}
      <section className="asks" aria-label="Questions about this sentence, and more on it">
        {leads.map(question)}
        {!all && (rest.length > 0 || check || reading?.background?.length || footnotes.length > 0 || connects.length > 0 || (linked?.text && !lifted)) && (
          <button type="button" className="asks__more" aria-expanded={false} onClick={() => setSpread(statement.id)}>{READING.more}</button>
        )}
        {all && <>
        {rest.map(question)}
        {check && (
          <Fold label={check.q} open={row === "check"}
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
              {!!edition.marks.get(statement.id)?.events && <a href={href({ view: "timeline", sentence: statement.id })}>{QUESTIONS.checkTimeline}</a>}
              <a href={href({ view: "questions", checks: true })}>{QUESTIONS.moreChecks}</a>
            </p>
          </Fold>
        )}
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
        {(connects.length > 0 || (linked?.text && !lifted)) && (
          <Fold quiet label="Read with" open={row === "with"} onToggle={toggle("with")}>
            <ul className="links__list">
              {connects.map((each) => (
                <li key={each.sentence_id}>
                  <PlaceLink edition={edition} sid={each.sentence_id} to={each.edition_id} label={joinLabel(each)} onSentence={onSentence} />
                  <span>{each.how}</span>
                </li>
              ))}
            </ul>
            {linked?.text && !lifted && otherView}
          </Fold>
        )}
        {/* Pressed again, the list folds back to the three that lead, and an answer open in it closes. */}
        <button type="button" className="asks__more" aria-expanded onClick={() => {
          setSpread(null);
          setExtra(null);
          if (ask && !inLead) onAsk();
        }}>{READING.less}</button>
        </>}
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
function SourceRow({ n, title, url, who, more, open, onToggle, flash, at, children }: { n?: number; title: string; url: string; who: string; more: string; open: boolean; onToggle(): void; flash?: boolean; at?: Ref<HTMLLIElement>; children: ReactNode }) {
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
      <button type="button" className="srcrow__open" aria-expanded={open} aria-label={`${more}: ${title}`} onClick={onToggle}><span className="ask__mark" aria-hidden="true" />{more}</button>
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
              const active = (cite !== null && url === flashed) ? cites[cite] : mine[0];
              const source = active.source;
              return (
                <SourceRow key={url} at={url === flashed ? at : undefined} flash={url === flashed} n={n} title={source.title}
                  url={passageUrl(source.id, source.url, active.locator)}
                  who={whoAndWhen(source.publisher || host(source.url), source.party, source.date && dateWords(source.date))}
                  open={(url === flashed) !== shut.has(`c${url}`)} onToggle={() => flip(`c${url}`)} more={READING.words}>
                  {mine.map((each) => (
                    <span key={each.start} className="src__where" data-target={cite !== null && cites[cite] === each ? "" : undefined}>
                      <q>{lead.slice(each.start, each.end)}</q> {each.locator}
                    </span>
                  ))}
                  <CitationLink occurrence={`${statement.id}~${cites.indexOf(active) + 1}`} title={source.title} />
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
                  open={shut.has(`a${url}`)} onToggle={() => flip(`a${url}`)} more={READING.answers}>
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

/**
 * The Compare tab: where the other essay speaks to the same point. Each comparison sets this sentence
 * beside the passage of the other essay that answers it, in the authors' own words, then says in a
 * line or two how the passages differ or agree. Amodei stands first and OpenAI second whichever
 * essay is being read. Two comparisons show; the rest open under them.
 */
function Compare({ edition, sentence, statement, point, selected }: { point?: string; selected?: ComparisonPair; edition: Edition; sentence: string; statement: Statement }) {
  const corpus = useCorpus();
  const here = edition.info.id;
  const there = corpus.other(here);
  // The links between single passages come in the comparison's own file. The tab waits for it, so a
  // quotation is never swapped for another; if it does not come, the sentence's own record serves.
  const full = useComparisons();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (full) return;
    const timer = window.setTimeout(() => setLate(true), 4000);
    return () => window.clearTimeout(timer);
  }, [full]);
  const [spread, setSpread] = useState<string | null>(null);
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = view.current?.closest<HTMLElement>(".pane__body");
    if (body) body.scrollTop = 0;
  }, [sentence, point, selected]);
  if (!full && !late) return <p className="view view--empty" role="status">{EVIDENCE.loading}</p>;
  const rows = statement.comparisons.map((row) => full?.find((each) => each.id === row.id) ?? { ...row, elsewhere: [] });
  const all = comparisonsFor(rows, sentence, here, (id) => corpus.editions[there].text(id), point, selected);
  const shown = spread === sentence ? all : all.slice(0, FIRST_COMPARISONS);
  return (
    <div className="view compare" ref={view}>
      {shown.map(({ row, pair, theirs }) => {
        const named = !!pair && pair === selected && row.id === point;
        const absent = row.stance === "amodei_only" ? "openai" : row.stance === "openai_only" ? "amodei" : undefined;
        return (
          <article key={row.id} className="compare__row">
            <h3 className="compare__title">{row.title}</h3>
            <div className="compare__pair">
              {(["amodei", "openai"] as const).map((side) => (side === here || theirs.length > 0) && (
                <div key={side} className="compare__side" data-essay={side}>
                  <p className="compare__who">{corpus.short(side)}</p>
                  {side === here
                    ? <blockquote className="quote" data-here=""><Words edition={edition} sentence={sentence} /></blockquote>
                    : theirs.map((id) => (
                      <a key={id} className="quote" href={href({ view: "read", edition: there, sentence: id, pane: "compare", row: row.id, pair: named ? pair.id : undefined })} title={COMPARISON.openIn(corpus.short(there))}>
                        <Words edition={corpus.editions[there]} sentence={id} />
                      </a>
                    ))}
                </div>
              ))}
            </div>
            <p className="compare__says">{absent && pair && <strong>{row.short[absent]}</strong>} {pair?.reading ?? row.crux}<SaidElsewhere point={row} /></p>
            {named && <PairTest point={row} pair={pair} />}
            <p className="compare__more">
              <a href={href({ view: "compare", row: row.id, pair: named ? pair.id : undefined })}>{COMPARISON.detail}</a>
            </p>
          </article>
        );
      })}
      {all.length > FIRST_COMPARISONS && (
        <button type="button" className="asks__more" aria-expanded={shown.length === all.length} onClick={() => setSpread(spread === sentence ? null : sentence)}>
          {spread === sentence ? READING.less : COMPARISON.moreRows(all.length - FIRST_COMPARISONS)}
        </button>
      )}
    </div>
  );
}

/**
 * The Graph tab: the claim this sentence makes in the middle, what bears on it before it and what it
 * bears on after. Three linked claims stand with it and the rest come on request. When the sentence
 * makes two or three claims, their titles stand in a row above the drawing and the one drawn is
 * marked.
 *
 * Pointing at a card says under the drawing why the two claims are linked, and marks the sentences
 * that make its claim in the essay. Selecting it opens its claim in the middle and keeps those marks;
 * the essay stays where it is, and the places under the drawing go to them. "Back to the sentence" in
 * the bar at the foot (or Escape, or the browser's Back) returns to the sentence's own claim.
 */
function GraphDock({ edition, statement, claim, onClaim, onPlaces }: { edition: Edition; statement: Statement; claim: string | null; onClaim(id: string | null): void; onPlaces: Props["onPlaces"] }) {
  const corpus = useCorpus();
  const graph = useGraph(!!claim && !statement.argument.roots.includes(claim));
  const [pointed, setPointed] = useState<string | null>(null);
  const [spread, setSpread] = useState<string | null>(null);
  const roots = statement.argument.roots;
  const subject = claim ?? roots[0] ?? null;
  const away = !!claim && !roots.includes(claim);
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
  const every = useMemo(() => (local && subject ? groupsAround(local.nodes, local.edges, subject) : []), [local, subject]);
  const all = spread === subject;
  const groups = useMemo(() => (all ? every : firstOf(every, FIRST, away ? roots : [])), [every, all, away, roots]);
  const center = local?.nodes.find((node) => node.id === subject);
  const under = pointed ? local?.nodes.find((node) => node.id === pointed) : undefined;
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
  const open = useCallback((id: string) => onClaim(id === roots[0] ? null : id), [onClaim, roots]);
  // While the whole graph is on its way the drawing on screen stays.
  const drawn = useRef<ReactNode>(null);
  if (!subject || !local || !center) return drawn.current;
  const home = corpus.editionOf(center.sentence_ids[0] ?? "") ?? edition.info.id;
  const links = groups.flatMap((group) => group.links);
  const hidden = countLinks(every) - links.length;
  // A claim of the other essay opens beside this sentence where the comparison includes it, and on the Compare page otherwise.
  const compareHref = ({ edge }: { edge: ClaimEdge }) => {
    const row = edge.comparison_id;
    return edition.marks.get(statement.id)?.comparison_ids.includes(row!)
      ? href({ view: "read", edition: edition.info.id, sentence: statement.id, pane: "compare", row, pair: edgeKey(edge) })
      : href({ view: "compare", row, pair: edgeKey(edge) });
  };
  drawn.current = (
    <section className="dock" aria-label="Graph of the claims around this sentence">
      {roots.length > 1 && !away && (
        <div className="dock__claims" role="group" aria-label={READING.claims}>
          {roots.map((id) => (
            <button key={id} type="button" className="dock__claim" aria-pressed={id === subject} onClick={() => id !== subject && open(id)}>
              {statement.argument.nodes.find((node) => node.id === id)?.title}
            </button>
          ))}
        </div>
      )}
      <div className="dock__canvas">
        <LocalGraph center={center} groups={groups} otherEssay={corpus.short(corpus.other(home))} home={away ? roots : undefined} compareHref={compareHref} onOpen={open} onPoint={setPointed} />
      </div>
      {/* Every line that can show here is laid in the same cell, so its height is that of the longest
          and the drawing above it never moves when the pointer crosses a card. */}
      <div className="dock__explain" aria-live="polite">
        {away && (
          <p className="dock__opened" data-on={under ? undefined : ""}>
            <span className="dock__text">{center.text} </span>
            {opened && <span className="dock__places">{READING.madeAt} <Places edition={edition} sentences={opened.split(" ")} />.</span>}
          </p>
        )}
        {links.map(({ node, edge }) => (
          <p key={node.id} className="dock__why" data-on={under?.id === node.id ? "" : undefined} aria-hidden={under?.id === node.id ? undefined : true}>
            {edge.reads_as ?? edge.why}
          </p>
        ))}
      </div>
      <div className="dock__foot">
        {links.some(({ edge }) => edge.basis === "reconstructed") && <p className="dock__key" title={MAP_COMPARE.oursTip}>{MAP_COMPARE.ours}</p>}
        {(hidden > 0 || all) && (
          <button type="button" className="dock__more" aria-expanded={all} onClick={() => setSpread(all ? null : subject)}>
            {all ? READING.less : READING.moreClaims(hidden)}
          </button>
        )}
      </div>
    </section>
  );
  return drawn.current;
}

export function Pane(props: Props) {
  const { edition, sentence, state, view, claim, focus } = props;
  const corpus = useCorpus();
  const marks = sentence ? edition.marks.get(sentence) : undefined;
  const detail = view === "sources" || view === "compare" || view === "graph";
  // The explanation arrives first in its own small file; the sentence's full record (the graph, its
  // sources and the comparison) follows when it is wanted, so the notes never wait for it.
  const light = usePassage(edition, sentence, false);
  // Context also wants it where the sentence is marked as differing from the other essay: the
  // comparison's question and two positions stand under the explanation.
  const differs = marks?.comparison_stance === "disagree" || marks?.comparison_stance === "differently";
  // The Compare tab's own file starts on its way with the sentence's record.
  useComparisons(view === "compare");
  const heavy = usePassage(edition, detail || (view === "notes" && differs) ? sentence : null, true);
  const statement = heavy.value && heavy.value.id === sentence ? heavy.value : light.value;
  const ready = statement && statement.id === sentence ? statement : undefined;
  const failed = (light.failed && !ready) || (detail && heavy.failed);
  const retry = () => {
    light.retry();
    heavy.retry();
  };
  // Keep the pane steady during automatic scrolling within an essay: while the next sentence's notes
  // arrive (they are usually fetched ahead), the last ones stay, greyed and out of reach. An explicit
  // selection waits for its own text, since question and citation numbers start again in every sentence.
  const last = useRef<Statement | ReadingContext | undefined>(undefined);
  if (ready) last.current = ready;
  const steady = state !== "selected" && sentence && last.current && edition.marks.has(last.current.id);
  const held = ready ?? (steady && !failed ? last.current : undefined);
  const full = held && "original_text" in held ? held : undefined;
  const there = corpus.short(corpus.other(edition.info.id));
  // The marks that came with the essay say what each tab holds, before the sentence's detail arrives.
  const sourceCount = marks ? marks.links + marks.notes + marks.questions : 0;
  const compareCount = marks?.comparison_ids.length ?? 0;
  // A single passage can be evidence for both a difference and a one-sided proposal.
  const stance = props.comparison
    ? ready?.comparisons.find((row) => row.id === props.comparison)?.stance
    : marks?.comparison_stance;
  const has: Record<PaneView, boolean> = { notes: true, graph: (marks?.claim_ids.length ?? 0) > 0, timeline: !!marks?.events || !!props.event, sources: sourceCount > 0, compare: compareCount > 0 };
  const shown: PaneView = has[view] ? view : "notes";
  const tabs: { id: PaneView; label: string; none: string }[] = [
    { id: "notes", label: "Context", none: "" },
    { id: "graph", label: READING.graph, none: "This sentence makes no claim on the map" },
    { id: "timeline", label: "Timeline", none: "The research ties no dated event to this sentence" },
    { id: "sources", label: "Sources", none: "No source is recorded for this sentence" },
    { id: "compare", label: COMPARISON.tab(there, stance), none: `No point of the comparison includes this sentence` },
  ];

  let body: ReactNode;
  if (!sentence || !marks) body = <p className="view view--empty">Scroll the essay or select a sentence. Its notes appear here.</p>;
  else if (failed) body = <p className="view view--empty" role="alert">
    {EVIDENCE.failed} <button className="textlink" type="button" onClick={retry}>{EVIDENCE.retry}</button>
  </p>;
  else if (shown === "timeline" && held) body = <SentenceTimeline selected={props.event} edition={edition} sentence={held.id} />;
  else if (shown === "sources" && full) body = <Sources fromCheck={props.ask === "check"} edition={edition} statement={full} focus={focus} cite={props.cite ? props.cite - 1 : null} note={props.note} point={props.comparison} pair={props.pair} onNote={(note) => props.onView("sources", { note })} />;
  else if (shown === "compare" && full) body = <Compare point={props.comparison} selected={props.pair} edition={edition} sentence={full.id} statement={full} />;
  else if (shown === "graph" && full) body = <GraphDock edition={edition} statement={full} claim={claim} onClaim={props.onClaim} onPlaces={props.onPlaces} />;
  else if (shown === "notes" && held) body = <Context edition={edition} statement={held} focus={focus} ask={props.ask} onAsk={(ask) => props.onView("notes", { ask })} onSentence={(id) => props.onSentence(id)} onOther={(row) => props.onView("compare", { row }, true)} onCite={(index) => props.onView("sources", { cite: index + 1 }, true)} />;
  else body = <p className="view view--empty" role="status">{EVIDENCE.loading}</p>;

  const paneBody = useRef<HTMLDivElement>(null);
  const aside = useRef<HTMLElement>(null);
  useKeptFocus(aside);
  const location = sentence && `${corpus.short(edition.info.id)} ${sentenceLabel(edition, sentence)}`;
  const pinned = state === "selected";
  const roots = full && full.id === sentence ? full.argument.roots : [];
  const away = shown === "graph" && !!claim && !!full && !roots.includes(claim);
  const mapClaim = (shown === "graph" && claim) || roots[0];
  // Said once when the reader changes the sentence, the tab or the essay, and never while the notes
  // follow the scrolling: until a sentence is selected, which one it is stays out of the comparison.
  const now = [edition.info.id, pinned ? sentence : "", view].join(" ");
  const saying = sentence ? READING.notesFor(`${corpus.short(edition.info.id)} ${spokenPlace(edition, sentence)}`, tabs.find((tab) => tab.id === shown)!.label) : "";
  const latest = useRef(saying);
  latest.current = saying;
  const [spoken, setSpoken] = useState("");
  const { said } = props;
  useEffect(() => {
    if (said.current === now) return;
    // A moment, for the address and the selection to agree.
    const timer = window.setTimeout(() => {
      const first = said.current === null;
      said.current = now;
      if (!first) setSpoken(latest.current);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [now, said]);
  const open = tabs.filter((tab) => !!sentence && has[tab.id]);
  return (
    <aside ref={aside} className="pane" aria-label="Notes on the sentence in hand" data-state={state} data-view={shown}>
      <div className="pane__top">
      <p className="visually-hidden" role="status">{spoken}</p>
      {/* One stop for Tab; the arrows, Home and End go from tab to tab. After a click on a tab the
          arrows still go from sentence to sentence, as they do everywhere else for the pointer. */}
      <div className="tabs" role="tablist" aria-label="What to show for this sentence" onKeyDown={(event) => {
        if (!focusByKeys() || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const next = open[nextTab(event.key, open.findIndex((tab) => tab.id === shown), open.length) ?? -1];
        if (!next) return;
        event.preventDefault();
        if (next.id !== shown) props.onView(next.id);
        event.currentTarget.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus({ preventScroll: true });
      }}>
        {tabs.map((tab, index) => (
          <button key={tab.id} type="button" role="tab" id={`notes-${tab.id}`} aria-controls="notes" tabIndex={shown === tab.id ? 0 : -1} className="tabs__tab" data-tab={tab.id} aria-selected={shown === tab.id} disabled={!sentence || !has[tab.id]} title={sentence && !has[tab.id] ? tab.none : undefined} aria-keyshortcuts={String(index + 1)} onClick={() => {
              if (tab.id === "notes" && paneBody.current) paneBody.current.scrollTop = 0;
              props.onView(tab.id);
            }}>
            {tab.label}
          </button>
        ))}
      </div>
        <button type="button" className="pane__close" aria-label={READING.close} title={READING.close} onClick={props.onClose}>
          <svg viewBox="0 0 12 12" width="13" height="13" aria-hidden="true">
            <path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {/* A new passage starts at the top. A linked answer, source or event then positions itself. */}
      <div ref={paneBody} key={held?.id + ":" + shown} className="pane__body" id="notes" role="tabpanel" aria-labelledby={`notes-${shown}`} aria-busy={!!sentence && !failed && (!ready || (shown !== "notes" && shown !== "timeline" && !full))} inert={!!held && !ready}>
        {body}
      </div>
      {/* One quiet bar at the foot, the same on every tab: what the notes follow, then the way back
          to the highlighted sentence (or, from a claim opened in the graph, back to the sentence's
          own claim), and on the Graph tab the whole map. */}
      <div className="pane__bar">
        {away ? (
          <button type="button" className="pane__back textlink" onClick={() => props.onClaim(null)} title={READING.backTip} aria-keyshortcuts="Escape">
            {READING.back}
          </button>
        ) : location && (
          <button type="button" className="pane__place textlink" title={READING.returnTo(location)} onClick={props.onReturn}>{location}</button>
        )}
        {shown === "graph" && mapClaim && (
          <a className="pane__map textlink" href={href({ view: "map", claim: mapClaim })}>{READING.wholeMap}</a>
        )}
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
      </div>
      <Level pane={aside} essay={edition.info.id} />
    </aside>
  );
}

/**
 * The pane's words are drawn again when the tab or the sentence changes. Where the keyboard was on one
 * of them, the focus goes to the open tab and is not lost to the top of the page.
 */
function useKeptFocus(pane: RefObject<HTMLElement | null>) {
  const on = useRef<Element | null>(null);
  useEffect(() => {
    const at = (event: FocusEvent) => (on.current = event.target instanceof Element && pane.current?.contains(event.target) ? event.target : null);
    // Left for nothing in particular (a click on the page): there is nothing to keep.
    const left = () => window.setTimeout(() => {
      const el = on.current;
      if (el && el !== document.activeElement && el.isConnected && !el.closest("[inert]")) on.current = null;
    });
    document.addEventListener("focusin", at);
    document.addEventListener("focusout", left);
    return () => {
      document.removeEventListener("focusin", at);
      document.removeEventListener("focusout", left);
    };
  }, [pane]);
  useLayoutEffect(() => {
    const el = on.current;
    if (!el || (el.isConnected && !el.closest("[inert]")) || (document.activeElement && document.activeElement !== document.body)) return;
    on.current = null;
    const tab = pane.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]:not(:disabled)");
    if (tab && usingKeys()) moveFocus(tab);
  });
}

/**
 * A short amber mark on the pane's left edge at the height of the sentence in hand, so the eye goes
 * across from the lit sentence to the notes on it. It follows the sentence's lines as the page
 * scrolls or reflows, covers only the part of them in view, and is not drawn when the sentence is
 * off screen or the pane is not beside the essay (a phone).
 */
function Level({ pane, essay: shown }: { pane: RefObject<HTMLElement | null>; essay: string }) {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = pane.current;
    const line = mark.current;
    const essay = document.querySelector<HTMLElement>(".essay");
    if (!box || !line || !essay) return;
    let frame = 0;
    const place = () => {
      frame = 0;
      const lit = essay.querySelector<HTMLElement>(".s[data-pin], .s[data-follow]");
      const edge = box.getBoundingClientRect();
      const rects = lit ? [...lit.getClientRects()] : [];
      const top = Math.min(...rects.map((r) => r.top));
      const bottom = Math.max(...rects.map((r) => r.bottom));
      const right = Math.max(...rects.map((r) => r.right));
      const from = Math.max(top, edge.top);
      const to = Math.min(bottom, edge.bottom);
      // No mark beside a passage taller than most of the pane: it would only be a second rule.
      if (!rects.length || right > edge.left || to - from < 4 || bottom - top > edge.height * 0.6) {
        line.hidden = true;
        return;
      }
      line.hidden = false;
      line.style.top = `${from - edge.top}px`;
      line.style.height = `${to - from}px`;
    };
    const soon = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    const lights = new MutationObserver(soon);
    lights.observe(essay, { subtree: true, attributes: true, attributeFilter: ["data-pin", "data-follow"] });
    const sizes = new ResizeObserver(soon);
    sizes.observe(essay);
    sizes.observe(box);
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    soon();
    return () => {
      cancelAnimationFrame(frame);
      lights.disconnect();
      sizes.disconnect();
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
    };
  }, [pane, shown]);
  return <span ref={mark} className="pane__level" aria-hidden="true" hidden />;
}
