// The essay as its author wrote it: every character comes from the captured source, in order.
// Each sentence is one span that opens its notes; the author's own links and footnote marks stay
// where they are. The marks around the text (the rail on the left, the signs on the right) are
// drawn outside the words and are never part of them: a paragraph number and a band per sentence
// in its topic's colour on the left, and on the right the other essay's name beside a sentence
// that has a comparison.
//
// Selection and following are written onto the spans as attributes by ReadPage, outside
// React, after the Library reader's reader/page/statements.ts: scrolling must not re-render 30,000
// characters of prose.

import { useGloss } from "../glossary/gloss";
import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { href } from "../router";
import { INTERVIEWS, READING, MAP_COMPARE } from "../words";
import { StanceMark } from "../compare/StanceMark";
import { Disclosure } from "../compare/Disclosure";
import { tour, useTour } from "../tourState";
import { useCorpus } from "../corpus";
import type { Block, Edition, Marks, Reference } from "../api";

export interface Pick {
  sentence: string;
  /** Open the comparison instead of the notes. */
  compare?: boolean;
  /** The author's link or footnote mark that was clicked, to bring its card into view. */
  reference?: string;
  /** That reference is a link to a source (a footnote mark otherwise). */
  source?: boolean;
}

interface Props {
  edition: Edition;
  otherName: string;
  onPick(pick: Pick): void;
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
  const gloss = useGloss();
  const seen = new Set<string>();
  const inline = (piece: Piece, key: string): ReactNode => {
    const ref = piece.reference;
    if (!ref) return gloss(piece.text, seen, key, piece.sentence ?? undefined);
    if (ref.kind === "footnote")
      return (
        <sup key={key} className="fnref">
          <a href={`#${ref.target}`} data-ref={ref.id} data-footnote={ref.target} aria-label={`Footnote ${piece.text}`}>
            {piece.text}
          </a>
        </sup>
      );
    return (
      <a key={key} className="cite" href="#" data-ref={ref.id} data-source={ref.target}>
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
        <span key={sentence} className="s" data-s={sentence} data-tone={row.topic_ids[0]} data-topics={row.topic_ids.join(" ")} tabIndex={0}>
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
              title={marks.get(id)!.comparison_stance === "disagree" ? `${otherName}’s essay disagrees here. Open the comparison.` : MAP_COMPARE.peer(otherName)}
            >
              {marks.get(id)!.comparison_stance === "disagree" && <StanceMark stance="disagree" />}
              {otherName}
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
 * Under the title: how to move around, as the keys and what each does. Until this browser has
 * been through the guided tour, the way into it is here too, where a first visit begins.
 */
function HowTo() {
  const { done } = useTour();
  const [keys, setKeys] = useState(false);
  const Key = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>;
  return (
    <div className="howto">
      <span>{READING.start}</span>
      {!done && (
        <button type="button" className="howto__tour textlink" onClick={tour.start}>
          Show me around
        </button>
      )}
      <button type="button" className="howto__desk textlink" aria-expanded={keys} aria-controls="howto-keys" onClick={() => setKeys(!keys)}>
        {READING.keys}
      </button>
      {keys && (
        <ul className="howto__keys" id="howto-keys">
          <li>
            <Key>←</Key> <Key>→</Key> next or previous sentence
          </li>
          <li>
            <Key>Esc</Key> return to Auto select
          </li>
          <li>
            <Key>1</Key>–<Key>5</Key> change the panel’s tab
          </li>
          <li>
            <Key>e</Key> the other essay
          </li>
          <li>
            <Key>/</Key> search
          </li>
          <li>
            Hover a <span className="howto__term">dotted word</span> for its definition
          </li>
        </ul>
      )}
    </div>
  );
}

/**
 * Under the title: the essay's main points in this site's words, so a first look says what it argues.
 * Each point opens the sentence it comes from.
 */
function InShort({ edition }: { edition: Edition }) {
  const corpus = useCorpus();
  // When Context is below the essay, leave the opening sentence visible above it.
  const [layout] = useState(() => window.matchMedia("(max-width: 56em)"));
  const stacked = useSyncExternalStore(
    (change) => {
      layout.addEventListener("change", change);
      return () => layout.removeEventListener("change", change);
    },
    () => layout.matches,
  );
  const points = edition.info.in_short ?? [];
  if (!points.length) return null;
  const title = <>{READING.inShort} <span className="inshort__by">{READING.summaryOf(corpus.short(edition.info.id))}</span></>;
  const list = (
    <ul className="bullets inshort__list">
      {points.map((each) => (
        <li key={each.sentence_id}>
          <a href={href({ view: "read", edition: edition.info.id, sentence: each.sentence_id, pane: "notes" })}>
            <b>{each.point}</b> {each.text}
          </a>
        </li>
      ))}
    </ul>
  );
  if (stacked) return <Disclosure key={edition.info.id} className="inshort" label={title}>{list}</Disclosure>;
  return (
    <section className="inshort" aria-labelledby="inshort-head">
      <p className="inshort__head" id="inshort-head">{title}</p>
      {list}
    </section>
  );
}

export const Essay = memo(function Essay({ edition, otherName, onPick }: Props) {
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

  const pick = (event: MouseEvent) => {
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
    onPick({ sentence, compare: !!target.closest("[data-compare]"), reference: link?.dataset.ref, source: !!link?.dataset.source });
  };
  const info = edition.info;
  const interview = INTERVIEWS[info.id];
  // Paragraphs and list items are numbered in reading order, the numbers the source lists cite ("¶12").
  const numbers = new Map<string, number>();
  for (const section of edition.sections) for (const block of section.blocks) numbers.set(block.id, numbers.size + 1);
  return (
    <div
      className="essay"
      ref={root}
      onClick={pick}
      onKeyDown={(event) => {
        const sentence = (event.target as HTMLElement).dataset?.s;
        if (sentence && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onPick({ sentence });
        }
      }}
    >
      <header className="essay__head">
        <h1 className="essay__title">{info.title}</h1>
        <p className="essay__by">
          {info.authors.join(", ")}, {info.display_date}.{" "}
          <a className="out" href={info.url} target="_blank" rel="noopener">
            Read the original
          </a>
          {" · "}
          <a href={href({ view: "questions", source: interview.source })}>{interview.title}</a>
        </p>
        <p className="essay__how">
          <span className="essay__credit">{READING.credit}</span>
          <span className="essay__prompt">{READING.mobileStart}</span>
        </p>
        <InShort edition={edition} />
        <HowTo />
      </header>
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
