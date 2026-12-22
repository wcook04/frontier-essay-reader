// The essay as its author wrote it: every character comes from the captured source, in order.
// Each sentence is one span that opens its notes; the author's own links and footnote marks stay
// where they are. The marks around the text (the rail on the left, the signs on the right) are
// drawn outside the words and are never part of them: a paragraph number and a band per sentence
// in its topic's colour on the left, and on the right the other essay's name beside a sentence
// that has a comparison.
//
// Selection and following are written onto the spans as attributes by ReadPage, outside
// React, after the Library reader's reader/page/statements.ts: scrolling must not re-render 30,000
// characters of prose. The one place Tab stops in the text is written the same way (stops.ts), so
// every sentence, link and term here starts outside the tab order.

import { useGloss } from "../glossary/gloss";
import { memo, useLayoutEffect, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { href } from "../router";
import { READING, MAP_COMPARE } from "../words";
import { numberWord } from "../sources/where";
import { useCorpus } from "../corpus";
import { touch } from "../phone";
import { askAt, asks, type AskAt } from "../ask/AskCard";
import { focusByKeys } from "../keys";
import type { Block, Edition, Marks, Reference } from "../api";

export interface Pick {
  sentence: string;
  /** Open the comparison instead of the notes. */
  compare?: boolean;
  /** The author's link or footnote mark that was clicked, to bring its card into view. */
  reference?: string;
  /** That reference is a link to a source (a footnote mark otherwise). */
  source?: boolean;
  /** Picked with the Enter key, which also moves the focus into the notes. */
  enter?: boolean;
}

interface Props {
  edition: Edition;
  otherName: string;
  onPick(pick: Pick): void;
  /** A Control-click on a sentence: open its questions card there. */
  onAsk(sentence: string, at: AskAt): void;
}

interface Piece {
  text: string;
  sentence: string | null;
  reference: Reference | null;
}

/** Cut a block's text at every sentence and reference boundary. Offsets are Unicode code points. */
function pieces(block: Block, marks: Map<string, Marks>): Piece[] {
  const chars = [...block.segments.map((segment) => segment.text).join("")];
  let at = 0;
  const refs = block.segments.map((segment) => {
    const start = at;
    at += [...segment.text].length;
    return { start, end: at, reference: segment.reference ?? null };
  });
  const sentences = block.sentence_ids.map((id) => ({ id, start: marks.get(id)!.start, end: marks.get(id)!.end }));
  const cuts = [...new Set([0, chars.length, ...refs.flatMap((r) => [r.start, r.end]), ...sentences.flatMap((s) => [s.start, s.end])])].sort((a, b) => a - b);
  const out: Piece[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]];
    if (a === b) continue;
    out.push({
      text: chars.slice(a, b).join(""),
      sentence: sentences.find((s) => s.start <= a && b <= s.end)?.id ?? null,
      reference: refs.find((r) => r.reference && r.start <= a && b <= r.end)?.reference ?? null,
    });
  }
  return out;
}

function BlockView({ block, edition, otherName, number }: { block: Block; edition: Edition; otherName: string; number?: number }) {
  const marks = edition.marks;
  const parts = pieces(block, marks);
  const children: ReactNode[] = [];
  // A defined term is marked where it first occurs in the paragraph.
  const gloss = useGloss(-1);
  const seen = new Set<string>();
  const inline = (piece: Piece, key: string): ReactNode => {
    const ref = piece.reference;
    if (!ref) return gloss(piece.text, seen, key, piece.sentence ?? undefined);
    if (ref.kind === "footnote")
      return (
        <sup key={key} className="fnref">
          <a href={`#${ref.target}`} data-ref={ref.id} data-footnote={ref.target} tabIndex={-1} aria-label={`Footnote ${piece.text}`}>
            {piece.text}
          </a>
        </sup>
      );
    return (
      <a key={key} className="cite" href="#" data-ref={ref.id} data-source={ref.target} tabIndex={-1}>
        {piece.text}
      </a>
    );
  };
  for (let i = 0; i < parts.length; ) {
    const sentence = parts[i].sentence;
    let j = i;
    while (j < parts.length && parts[j].sentence === sentence) j++;
    const run = parts.slice(i, j);
    if (sentence) {
      const row = marks.get(sentence)!;
      children.push(
        <span key={sentence} className="s" data-s={sentence} data-tone={row.topic_ids[0]} data-topics={row.topic_ids.join(" ")} tabIndex={-1}>
          {run.map((piece, k) => inline(piece, `${sentence}:${k}`))}
        </span>,
      );
    } else {
      const text = run.map((piece) => piece.text).join("");
      // The words before a list item's first sentence are its printed heading.
      children.push(block.list_label && text.trim() ? <strong key={`label:${i}`} className="blk__label">{text}</strong> : text);
    }
    i = j;
  }
  const paired = block.sentence_ids.filter((id) => marks.get(id)!.comparison_ids.length > 0);
  return (
    <div
      className={`blk blk--${block.kind}`}
      id={block.id}
      data-block={block.id}
      data-depth={block.depth ?? undefined}
    >
      {number !== undefined && (
        <span className="blk__n" aria-hidden="true">
          {number}
        </span>
      )}
      <span className="rail" aria-hidden="true">
        {block.sentence_ids.map((id) => (
          <i key={id} data-band={id} data-tone={marks.get(id)!.topic_ids[0]} style={{ flexGrow: marks.get(id)!.end - marks.get(id)!.start }} />
        ))}
      </span>
      {block.kind === "list_item" && <span className="blk__marker">{block.marker === "-" ? "•" : block.marker}</span>}
      {block.kind === "footnote" && <span className="blk__marker">{block.number}</span>}
      <p className="blk__text">{children}</p>
      {paired.length > 0 && (
        <span className="signs" aria-hidden="true">
          {paired.map((id) => (
            <span
              key={id}
              className="sign"
              data-sign={id}
              data-compare=""
              data-stance={marks.get(id)!.comparison_stance ?? undefined}
              title={MAP_COMPARE.peer(otherName)}
            >
              {READING.otherEssay(otherName)}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

/** Measure both margins together on reflow. Changing the selection needs no layout reads. */
function placeMargins(root: HTMLElement) {
  const lines: [HTMLElement, number, number][] = [];
  const starts = new Map<string, DOMRect>();
  const moves: [HTMLElement, number][] = [];
  for (const block of root.querySelectorAll<HTMLElement>(".blk")) {
    const top = block.getBoundingClientRect().top;
    for (const span of block.querySelectorAll<HTMLElement>(".s[data-s]")) {
      const rects = span.getClientRects();
      if (!rects.length) continue;
      starts.set(span.dataset.s!, rects[0]);
      lines.push([span, rects[0].top - top, rects[rects.length - 1].bottom - rects[0].top]);
    }
    // Comparison tags start on the first line, stepping down if two tags would touch.
    let floor = -Infinity;
    for (const sign of block.querySelectorAll<HTMLElement>(".sign")) {
      const rect = starts.get(sign.dataset.sign!);
      if (!rect) continue;
      const y = Math.max(rect.top - top + (rect.height - sign.offsetHeight) / 2, floor);
      floor = y + sign.offsetHeight + 2;
      moves.push([sign, y]);
    }
  }
  for (const [span, y, height] of lines) {
    span.style.setProperty("--mark-top", `${y.toFixed(1)}px`);
    span.style.setProperty("--mark-height", `${height.toFixed(1)}px`);
  }
  for (const [sign, y] of moves) {
    sign.style.top = `${y.toFixed(1)}px`;
    sign.dataset.placed = "";
  }
}

/**
 * Under the title: the essay's main points in this site's words, so a first look says what it argues.
 * Each point opens the sentence it comes from.
 */
/** Who wrote the essay and when, the original, this site's summary behind one control, and whose the notes are. */
function TitleBlock({ edition }: { edition: Edition }) {
  const { info } = edition;
  const corpus = useCorpus();
  const [open, setOpen] = useState(false);
  const points = info.in_short ?? [];
  useEffect(() => setOpen(false), [info.id]);
  return (
    <header className="essay__head">
      <h1 className="essay__title">{info.title}</h1>
      <p className="essay__byline">
        <span><b>{info.authors.join(", ").replace(/, ([^,]*)$/, " and $1")}</b>, {info.display_date}</span>
        <a className="out" href={info.url} target="_blank" rel="noopener">{READING.original}</a>
        {points.length > 0 && (
          <button type="button" className="textlink" aria-expanded={open} aria-controls="inshort" onClick={() => setOpen(!open)}>{READING.fivePoints(numberWord(points.length))}</button>
        )}
      </p>
      <p className="essay__how">
        <span className="essay__credit">{READING.credit}</span>
        <span className="essay__prompt">{touch() ? READING.phoneStart : READING.mobileStart}</span>
      </p>
      {open && (
        <section id="inshort" className="inshort" aria-label={READING.summaryOf(corpus.short(info.id))}>
          <ul className="bullets inshort__list">
            {points.map((each) => (
              <li key={each.sentence_id}>
                <a href={href({ view: "read", edition: info.id, sentence: each.sentence_id, pane: "notes" })}>
                  <b>{each.point}</b> {each.text}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </header>
  );
}

export const Essay = memo(function Essay({ edition, otherName, onPick, onAsk }: Props) {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = root.current!;
    placeMargins(el);
    const observer = new ResizeObserver(() => placeMargins(el));
    observer.observe(el);
    const fonts = document.fonts;
    const again = () => placeMargins(el);
    fonts?.ready.then(again);
    fonts?.addEventListener("loadingdone", again);
    return () => {
      observer.disconnect();
      fonts?.removeEventListener("loadingdone", again);
    };
  }, [edition]);

  const ask = (event: MouseEvent) => {
    const span = (event.target as HTMLElement).closest<HTMLElement>(".s[data-s]");
    if (!span || !asks(event)) return false;
    event.preventDefault();
    onAsk(span.dataset.s!, askAt(event, span));
    return true;
  };
  const pick = (event: MouseEvent) => {
    if (ask(event)) return;
    const target = event.target as HTMLElement;
    const link = target.closest<HTMLElement>("a[data-ref]");
    const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    const sign = target.closest<HTMLElement>(".sign");
    const band = target.closest<HTMLElement>("[data-band]");
    const sentence = sign?.dataset.sign ?? band?.dataset.band ?? target.closest<HTMLElement>("[data-s]")?.dataset.s;
    if (link) event.preventDefault();
    if (!sentence || modified) return;
    // Selecting words to copy is not a click on the sentence.
    if (!window.getSelection()?.isCollapsed) return;
    onPick({ sentence, compare: !!target.closest("[data-compare]"), reference: link?.dataset.ref, source: !!link?.dataset.source, enter: !!link && event.detail === 0 });
  };
  // Paragraphs and list items are numbered in reading order, the numbers the source lists cite ("¶12").
  const numbers = new Map<string, number>();
  for (const section of edition.sections) for (const block of section.blocks) numbers.set(block.id, numbers.size + 1);
  return (
    <div
      className="essay"
      ref={root}
      onClick={pick}
      onContextMenu={ask}
      onKeyDown={(event) => {
        const sentence = (event.target as HTMLElement).dataset?.s;
        if (sentence && (event.key === "Enter" || (event.key === " " && focusByKeys()))) {
          event.preventDefault();
          onPick({ sentence, enter: event.key === "Enter" });
        }
      }}
    >
      <TitleBlock edition={edition} />
      {edition.sections.map((section) => (
        <section key={section.id} className="essay__section" id={`section-${section.id}`} data-section={section.id}>
          {/* Only a heading the author wrote is printed. A part this reader named keeps its name for the contents list. */}
          {section.title_by === "author" && <h2 className="essay__h2">{section.title}</h2>}
          {section.blocks.map((block) => (
            <BlockView key={block.id} block={block} edition={edition} otherName={otherName} number={numbers.get(block.id)} />
          ))}
        </section>
      ))}
      {edition.footnotes.length > 0 && (
        <section className="essay__section essay__notes" id="section-footnotes" data-section="footnotes">
          <h2 className="essay__h2">Footnotes</h2>
          {edition.footnotes.map((block) => (
            <BlockView key={block.id} block={block} edition={edition} otherName={otherName} />
          ))}
        </section>
      )}
    </div>
  );
});

/** The sentence on the reading line `y` (a viewport coordinate), or the nearest one above it. */
export function sentenceAt(root: HTMLElement, y: number): string | null {
  const blocks = [...root.querySelectorAll<HTMLElement>(".blk")];
  let lo = 0;
  let hi = blocks.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (blocks[mid].getBoundingClientRect().top <= y) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (found < 0) return blocks[0]?.querySelector<HTMLElement>(".s")?.dataset.s ?? null;
  let last: string | null = null;
  for (const span of blocks[found].querySelectorAll<HTMLElement>(".s")) {
    const rects = span.getClientRects();
    if (!rects.length) continue;
    if (rects[0].top > y && last) break;
    last = span.dataset.s!;
    if (rects[rects.length - 1].bottom >= y) break;
  }
  return last;
}
