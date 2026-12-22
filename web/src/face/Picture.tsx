// The two essays on one sheet, and the table of what each answers. Every line at the sides is one
// sentence, as long as the sentence, and both essays are drawn at one scale. A thread leads from the
// sentence in each essay that says most on a question to that essay's answer. The table in the middle
// is a real one and reads without the drawing.
//
// Pointing at a question, a thread or a sentence lights what belongs together and moves nothing.
// Choosing a question puts it in the address and opens a row under it: a sentence from each author,
// with this site's reading between them, and one opener for everything else on the question. The
// other seventeen rows close up to make the room; the drawing at the sides stays. On a narrow window
// each essay's sentences run across the page under its title.

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import type { Comparison, ComparisonPair, Edition, EditionId } from "../api";
import { barOver } from "../bar";
import { ComparisonActions, OutsideEvidence, PairTest, SaidElsewhere } from "../compare/OutsideEvidence";
import { closeRow, holdPlace, useEscape } from "../compare/place";
import { useCorpus } from "../corpus";
import { landOn } from "../kept";
import { keepInView, phone } from "../phone";
import { focusByKeys } from "../keys";
import { Words } from "../read/Words";
import { href } from "../router";
import { SentenceStop } from "../SentenceStop";
import { numberWord, sentenceLabel, spokenPlace } from "../sources/where";
import { COMPARISON, dayShort, MAP_COMPARE, PICTURE, READING } from "../words";
import { fan, KINDS, kindOf, nearest, ordered, reaches, sheet, strip, type Kind, type Row, type Sheet, type Strip } from "./geometry";
import "./face.css";

const SIDES: EditionId[] = ["amodei", "openai"];
/** The narrowest page the threads fit on. */
const NARROW = 1080;
/** How long the rows take to move when a question opens or closes. */
const MOVE = 250;
const by = (edition: Edition) => edition.info.authors.join(", ").replace(/, ([^,]*)$/, " and $1");

/** The question left with everything shown when the reader followed one of its links, so the way back finds it so. */
let kept: string | null = null;
const SEEN = "fer-picture-seen";

/** Whether to draw the threads in: once, on a first visit, and never for a reader who asked for less motion. */
function firstVisit(): boolean {
  try {
    if (localStorage.getItem(SEEN) || matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    localStorage.setItem(SEEN, "1");
    return true;
  } catch {
    return false;
  }
}

interface Shape {
  w: number;
  h: number;
  /** Where the picture starts: the room the threads have inside each answer column's outer edge. */
  rows: Row[];
  top: number;
  bottom: number;
  col: Record<EditionId, { left: number; right: number }>;
}

/** The question's row, by which the rest of the site finds it. */
export const rowId = (point: string) => `cmp-${point}`;

interface Props {
  rows: Comparison[];
  /** The open question, the link chosen between the essays, and whether its test question is open: all from the address. */
  chosen: string | null;
  pairId?: string;
  testing?: boolean;
  onChoose(point: string | null): void;
  onSummary(essay: EditionId): void;
}

export function Picture({ rows, chosen, pairId, testing, onChoose, onSummary }: Props) {
  const corpus = useCorpus();
  const { amodei, openai } = corpus.editions;
  const strips = useMemo(() => ({ amodei: strip(amodei), openai: strip(openai) }), [amodei, openai]);
  const points = useMemo(() => ordered(rows, amodei, openai), [rows, amodei, openai]);
  const compared = useMemo(() => new Set(rows.flatMap((row) => SIDES.flatMap((side) => row.sides[side]))), [rows]);
  const id = useId();

  const box = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const [size, setSize] = useState<{ w: number; h: number; narrow?: boolean; print?: boolean } | null>(null);
  const [shape, setShape] = useState<Shape | null>(null);
  const [hand, setHand] = useState<string | null>(null);
  const [topic, setTopic] = useState("");
  const pair = chosen && pairId ? rows.find((each) => each.id === chosen)?.pairs?.find((each) => each.id === pairId) : undefined;
  const [unfolded, setUnfolded] = useState(kept);
  const whole = !!chosen && (unfolded === chosen || !!pair);
  if (pair && unfolded !== chosen) setUnfolded(chosen);
  kept = whole ? chosen : null;
  const [peek, setPeek] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(false);
  /** Where each row stood when the reader chose, so that it can move from there. */
  const stood = useRef<Map<Element, number> | null>(null);
  /** Where the opened question's own line now stands. */
  const [openAt, setOpenAt] = useState(0);
  /** The question whose row the reader is already looking at. An address brings its question into view once. */
  const settled = useRef<string | null>(null);
  const choose = (next: string | null) => {
    stood.current = new Map(moving(table.current!).map((el) => [el, el.getBoundingClientRect().top + window.scrollY]));
    settled.current = next;
    setUnfolded(null);
    if (next) {
      onChoose(next);
      table.current!.querySelector<HTMLElement>(`button[data-id="${next}"]`)?.focus({ preventScroll: true });
    } else if (chosen) closeRow(rowId(chosen), () => onChoose(null));
  };
  /** Show everything on the open question, or go back to a sentence from each. The opener stays where it was. */
  const unfold = (on: boolean) => holdPlace(table.current!.querySelector(".opened__rest"), () => {
    if (!on && pair) onChoose(chosen);
    setUnfolded(on ? chosen : null);
  });

  // The picture takes what is left of the window under the titles. On paper it takes the page.
  useLayoutEffect(() => {
    const el = box.current!;
    let printing = false;
    const fit = () => {
      if (printing) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      // The room the page has, since a narrow picture keeps to a column and would never see the window widen.
      const room = el.closest(".face")!.parentElement!.clientWidth - 48;
      const next = { w: el.clientWidth, h: window.innerHeight - top - 38, narrow: room < NARROW };
      setSize((now) => (now && !now.print && now.w === next.w && now.narrow === next.narrow && Math.abs(now.h - next.h) < 0.5 ? now : next));
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    window.addEventListener("resize", fit);
    const before = () => {
      printing = true;
      flushSync(() => setSize({ w: PAPER.w, h: PAPER.h, print: true }));
    };
    const after = () => {
      printing = false;
      fit();
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", fit);
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);

  const narrow = !!size?.narrow;
  const units = points.length + KINDS.length + 1;
  const row = size ? Math.max(23.5, Math.min(64, size.h / units)) : 30;
  const type = size ? Math.max(size.w < 1320 ? 15 : 16, Math.min(16 + (size.w - 1440) * 0.0062, row * 0.46, 24)) : 16;

  // The drawing is hung on the words as the browser set them.
  useLayoutEffect(() => {
    if (!size || narrow) return setShape(null);
    const measure = () => {
      // The drawing is hung on the table at rest, whatever is open.
      const undo = atRest(box.current!);
      const home = box.current!.getBoundingClientRect();
      const zoom = home.width / box.current!.offsetWidth || 1;
      const x = (n: number) => (n - home.left) / zoom;
      const y = (n: number) => (n - home.top) / zoom;
      const whole = table.current!.getBoundingClientRect();
      // Counted down from the top by the rows' heights, since a row may be on its way to its place.
      let down = whole.top;
      const list: Row[] = [];
      for (const tr of table.current!.querySelectorAll<HTMLElement>("tr:not(.answers__open)")) {
        const { height } = tr.getBoundingClientRect();
        if (tr.dataset.point) {
          const [a, o] = [...tr.querySelectorAll(".answer__says")].map((each) => each.getBoundingClientRect());
          list.push({ id: tr.dataset.point, y: y(down + height / 2), amodei: x(a.left), openai: x(o.right) });
        }
        down += height;
      }
      const cells = SIDES.map((side) => table.current!.querySelector(`tr[data-point] .answer[data-essay="${side}"]`)!.getBoundingClientRect());
      const next: Shape = {
        w: size.w, h: y(down), rows: list, top: y(whole.top) + row, bottom: y(down) - row * 0.4,
        col: { amodei: { left: x(cells[0].left), right: x(cells[0].right) }, openai: { left: x(cells[1].left), right: x(cells[1].right) } },
      };
      setShape((now) => (now && JSON.stringify(now) === JSON.stringify(next) ? now : next));
      undo();
    };
    measure();
    // The words settle after the first draw, as the typefaces arrive.
    let live = true;
    void document.fonts?.ready.then(() => live && measure());
    const watch = new ResizeObserver(measure);
    watch.observe(table.current!);
    return () => { live = false; watch.disconnect(); };
  }, [size, narrow, row, type, points]);

  const drawn = useMemo(() => shape && sheet({ width: shape.w, top: shape.top, bottom: shape.bottom, rows: shape.rows, points, strips }), [shape, points, strips]);

  // How far an open quotation reaches past its column: at most half the way to the essay, so its lines have room to meet.
  const reach = drawn && shape ? Math.min(type * 4.4, (shape.col.amodei.left - drawn.edge.amodei) * 0.5, (drawn.edge.openai - shape.col.openai.right) * 0.5) : 0;
  const open = narrow || size?.print ? null : chosen;

  // The row under the question takes the height of what it holds. The others close up by as much as that needs, to
  // no less than a line each, and past that the page grows. Then every row moves from where it stood.
  const settle = useCallback(() => {
    const el = table.current!;
    const from = stood.current;
    stood.current = null;
    const all = moving(el);
    if (from) for (const each of all) for (const run of each.getAnimations()) run.cancel();
    const tr = el.querySelector<HTMLElement>("tr[data-open]");
    const under = el.querySelector<HTMLElement>(".answers__open");
    let over = 0;
    if (!shape || !open || !tr || !under) {
      atRest(box.current!);
    } else {
      const zoom = box.current!.getBoundingClientRect().width / box.current!.offsetWidth || 1;
      const tall = under.getBoundingClientRect().height / zoom;
      const shut = Math.min(row, Math.max(24, type * 1.42, (row * units - tall) / units));
      box.current!.style.setProperty("--shut", `${shut}px`);
      const above = [...el.querySelectorAll<HTMLElement>("tr")].indexOf(tr) * shut;
      setOpenAt(shape.top - row + above + shut / 2);
      // How far the page must scroll to show the whole row where it will stand, clear of the top bar.
      const at = el.getBoundingClientRect().top + above * zoom;
      const top = at - barOver() - 24;
      over = top < 0 ? top : Math.max(0, Math.min(top, at + (shut + tall) * zoom + 16 - window.innerHeight));
    }
    if (!from) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!calm) for (const each of all) {
      const by = (from.get(each) ?? NaN) - each.getBoundingClientRect().top - window.scrollY;
      if (Math.abs(by) > 0.5) each.animate([{ translate: `0 ${by}px` }, { translate: "0 0" }], { duration: MOVE, easing: "cubic-bezier(0.45, 0, 0.2, 1)" });
    }
    if (Math.abs(over) > 1) window.scrollBy({ top: over, behavior: calm ? "instant" : "smooth" });
  }, [shape, open, row, type, units]);
  useLayoutEffect(() => {
    settle();
    const under = table.current!.querySelector(".opened");
    if (!under) return;
    const watch = new ResizeObserver(() => settle());
    watch.observe(under);
    return () => watch.disconnect();
  }, [settle, reach]);

  // Another link between the essays changes the sentences above the list of links. The list stays where it was.
  const links = useRef<number>(undefined);
  useLayoutEffect(() => {
    const was = links.current;
    const list = table.current!.querySelector(".pt__links");
    links.current = undefined;
    if (was !== undefined && list) window.scrollBy({ top: list.getBoundingClientRect().top - was, behavior: "instant" });
  }, [pair?.id]);

  // An address brings its question into view once the picture has its size. A question opened by hand
  // is already where the reader is looking.
  useEffect(() => {
    if (!chosen) settled.current = null;
    if (!chosen || !size || !(narrow || shape) || settled.current === chosen) return;
    const el = document.getElementById(rowId(chosen));
    if (!el) return;
    settled.current = chosen;
    landOn(el);
    const under = el.nextElementSibling!;
    const test = testing && under.querySelector(".pair-test");
    const node = test && test.getBoundingClientRect().top - el.getBoundingClientRect().top > window.innerHeight * 0.56 ? test : el;
    const last = node === el ? under : node;
    if (node.getBoundingClientRect().top < barOver() || last.getBoundingClientRect().bottom > window.innerHeight) node.scrollIntoView({ block: "start", behavior: "instant" });
    if (phone()) keepInView(node);
  }, [chosen, size, shape, narrow, testing]);

  useEffect(() => {
    if (!drawn || chosen || drawing) return;
    if (firstVisit()) setDrawing(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!drawn]);
  useEffect(() => {
    if (!drawing) return;
    const done = window.setTimeout(() => setDrawing(false), 800);
    return () => window.clearTimeout(done);
  }, [drawing]);

  // A question opened from elsewhere is shown even if a topic is chosen.
  const byTopic = topic && !(chosen && rows.find((row) => row.id === chosen)?.topic_id !== topic) ? topic : "";
  useEscape(chosen ? () => choose(null) : topic ? () => setTopic("") : hand || peek ? () => { setHand(null); setPeek(null); } : null, chosen ? 1 : 0);

  // What is lit: the question chosen or pointed at, every question a sentence bears on, or a topic's.
  const lit = chosen ?? hand;
  const about = points.filter((point) => (peek ? SIDES.some((side) => point.sides[side].includes(peek)) : point.topic_id === byTopic));
  const onNow = lit ? points.filter((point) => point.id === lit) : about;
  const isLit = (point: string) => onNow.some((each) => each.id === point);
  const quoted = (point: Comparison) => (point.id === chosen ? shown(point, pair, whole) : shown(point));
  const sentences = new Set(peek && !lit ? [peek] : onNow.flatMap((point) => SIDES.flatMap((side) => quoted(point)[side])));

  const walk = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1, Home: -points.length, End: points.length }[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey) return;
    const from = points.findIndex((point) => point.id === document.activeElement?.closest<HTMLElement>("tr[data-point]")?.dataset.point);
    if (from < 0) return;
    event.preventDefault();
    const next = points[Math.max(0, Math.min(points.length - 1, from + step))].id;
    setHand(next);
    if (chosen) choose(next);
    else table.current!.querySelector<HTMLElement>(`button[data-id="${next}"]`)?.focus();
  };
  const first = lit ?? points[0]?.id;

  const listed = narrow && byTopic ? points.filter((point) => point.topic_id === byTopic) : points;
  const groups = KINDS.map((kind) => ({ kind, points: listed.filter((point) => kindOf(point.stance) === kind) })).filter((group) => group.points.length);
  const wide = (side: EditionId) => (shape ? shape.col[side].right - shape.col[side].left : 0) + reach;
  const vars = { "--row": `${row}px`, "--type": `${type}px`, "--reach": `${reach}px`, "--col-amodei": `${wide("amodei")}px`, "--col-openai": `${wide("openai")}px` } as CSSProperties;
  const topics = Object.keys(corpus.catalog.topics).filter((each) => rows.some((point) => point.topic_id === each)).sort((a, b) => corpus.topic(a).order - corpus.topic(b).order);

  return (
    <section className="face" aria-labelledby={`${id}h`} data-narrow={narrow ? "" : undefined} data-print={size?.print ? "" : undefined} style={vars}>
      {/* The page's own heading comes first; the two titles are set above it (face.css). */}
      <div className="face__how">
        <h1 id={`${id}h`}>{PICTURE.heading(numberWord(points.length), openai.info.display_date)}</h1> <p>{narrow ? PICTURE.howNarrow : PICTURE.how}</p>
      </div>
      <div className="face__essays">
        {SIDES.map((side) => {
          const edition = corpus.editions[side];
          const to = href({ view: "read", edition: side, pane: "notes" });
          return (
            <div key={side} className="face__essay" data-essay={side}>
              <h2 className="face__title"><a href={to}>{edition.info.title}</a></h2>
              <p className="face__by">
                <a className="control face__read" href={to}>{PICTURE.read}<span className="sr-only">: {edition.info.title}</span></a>
                <span>{by(edition)}, {PICTURE.sentences(edition.order.length)}</span>
                <button type="button" className="textlink face__summary" aria-label={`${PICTURE.summary}: ${edition.info.title}`} onClick={() => onSummary(side)}>{PICTURE.summary}</button>
              </p>
              {narrow && <Across side={side} strips={strips} width={size!.w} lit={sentences} compared={compared} />}
            </div>
          );
        })}
      </div>
      <div ref={box} className="face__sheet" data-lit={onNow.length ? "" : undefined} data-topic={byTopic || undefined} data-chosen={open ? "" : undefined} data-drawing={drawing ? "" : undefined}
        style={shape ? { minHeight: shape.h } : undefined}
        onPointerLeave={() => { setHand(null); setPeek(null); }}>
        {drawn && shape && (
          <Drawing drawn={drawn} shape={shape} points={points} quoted={quoted} compared={compared} sentences={sentences} isLit={isLit} chosen={open} openAt={openAt} reach={reach}
            onPoint={(point) => !chosen && setHand(point)} onChoose={choose} />
        )}
        <label className="face__topics" style={shape ? { left: (shape.col.amodei.right + shape.col.openai.left) / 2 } : undefined}>
          <span className="sr-only">{PICTURE.topics}</span>
          <select value={byTopic} data-on={byTopic ? "" : undefined} onChange={(event) => { setHand(null); setPeek(null); setTopic(event.target.value); }}>
            <option value="">{PICTURE.allTopics}</option>
            {topics.map((each) => <option key={each} value={each}>{corpus.topic(each).label}</option>)}
          </select>
        </label>
        <table ref={table} className="answers" role="table" aria-describedby={`${id}n`} onKeyDown={walk}>
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col" data-essay="amodei">{corpus.short("amodei")}</th>
              <th role="columnheader" scope="col"><span className="sr-only">{PICTURE.question}</span></th>
              <th role="columnheader" scope="col" data-essay="openai">{corpus.short("openai")}</th>
            </tr>
          </thead>
          {groups.map(({ kind, points: list }) => (
            <tbody key={kind} role="rowgroup" data-kind={kind}>
              <tr role="row" className="answers__group">
                <td role="cell" />
                <th role="rowheader" scope="rowgroup"><Sample kind={kind} /><span>{PICTURE.kind[kind]}</span><Sample kind={kind} /></th>
                <td role="cell" />
              </tr>
              {list.map((point) => (
                <Line key={point.id} point={point} open={size?.print ? false : chosen === point.id} pair={chosen === point.id ? pair : undefined} testing={testing} whole={whole} lit={isLit(point.id)} narrow={narrow} first={first === point.id}
                  strips={strips} compared={compared} width={size?.w ?? 0} onWhole={unfold} onPair={(top) => { links.current = top; }}
                  onHand={(on) => { setPeek(null); setHand(on ? point.id : null); }} onToggle={() => choose(chosen === point.id ? null : point.id)} />
              ))}
            </tbody>
          ))}
        </table>
        {drawn && shape && SIDES.map((side) => (
          <Marks key={side} side={side} drawn={drawn} shape={shape} edition={corpus.editions[side]} name={corpus.short(side)} points={points} peek={peek} onPeek={(sid) => { setHand(null); setPeek(sid); }} />
        ))}
      </div>
      <p id={`${id}n`} className="face__credit">{READING.credit}</p>
    </section>
  );
}

/** What moves when a question opens: every row of the table, and what follows the picture. */
const moving = (table: HTMLElement): HTMLElement[] => {
  const face = table.closest(".face")!;
  return [...table.querySelectorAll<HTMLElement>("tr"), ...face.querySelectorAll<HTMLElement>(".face__credit"), ...(face.nextElementSibling ? [face.nextElementSibling as HTMLElement] : [])];
};

/** Put every row back to its height at rest. What comes back restores what was open. */
function atRest(sheet: HTMLElement): () => void {
  const was = sheet.style.getPropertyValue("--shut");
  sheet.style.removeProperty("--shut");
  return () => { if (was) sheet.style.setProperty("--shut", was); };
}

/** The sentences a question shows from each essay: one link's, all of them, or those of an essay that answers it. */
function shown(point: Comparison, pair?: ComparisonPair, whole?: boolean): Record<EditionId, string[]> {
  const sides = pair?.sides ?? point.sides;
  const goes = reaches(point.stance);
  const from = (side: EditionId) => (pair || whole || goes[side] ? sides[side] : []);
  return { amodei: from("amodei"), openai: from("openai") };
}

/** Sizes on paper: A4 on its side, drawn at 1400 wide and set down to fit by the print rules in face.css. */
const PAPER = { w: 1400, h: 820 };

interface DrawingProps {
  drawn: Sheet;
  shape: Shape;
  points: Comparison[];
  quoted(point: Comparison): Record<EditionId, string[]>;
  compared: ReadonlySet<string>;
  sentences: ReadonlySet<string>;
  isLit(point: string): boolean;
  chosen: string | null;
  openAt: number;
  reach: number;
  onPoint(point: string | null): void;
  onChoose(point: string): void;
}

function Drawing({ drawn, shape, points, quoted, compared, sentences, isLit, chosen, openAt, reach, onPoint, onChoose }: DrawingProps) {
  const lit = points.flatMap((point, i) => (isLit(point.id) ? [{ point, row: chosen ? { ...shape.rows[i], y: openAt } : shape.rows[i] }] : []));
  return (
    <svg className="face__drawing" width={shape.w} height={shape.h} aria-hidden="true">
      {SIDES.map((side) => (
        <g key={side} className="strokes" data-essay={side}>
          {drawn.lines[side].map((line) => (
            <rect key={line.sid} data-sid={line.sid} x={line.x} y={line.y - drawn.thick / 2} width={line.w} height={drawn.thick}
              data-compared={compared.has(line.sid) ? "" : undefined} data-lit={sentences.has(line.sid) ? "" : undefined} />
          ))}
        </g>
      ))}
      {SIDES.map((side) => (
        <g key={side} className="threads" data-essay={side}>
          {points.map((point) => {
            const d = drawn.threads.get(point.id)![side];
            const kind = kindOf(point.stance);
            return d && (
              <g key={point.id} className="thread" data-point={point.id} data-kind={kind} data-lit={isLit(point.id) ? "" : undefined}>
                <path className="thread__gap" d={d} />
                <path className="thread__ink" d={d} />
                {kind === "agree" && <path className="thread__split" d={d} />}
              </g>
            );
          })}
        </g>
      ))}
      {lit.length === 1 && (
        <g key={lit[0].point.id} className="fan">
          {SIDES.flatMap((side) => {
            const { point, row } = lit[0];
            const sign = side === "amodei" ? 1 : -1;
            const col = side === "amodei" ? shape.col.amodei.left : shape.col.openai.right;
            // An open quotation reaches past its column, so the lines meet nearer to the essay.
            const near = col - sign * (chosen ? reach + 12 : 8);
            // Nothing runs to "Not in this essay", though the nearest sentences may be quoted under it.
            const sids = reaches(point.stance)[side] ? quoted(point)[side] : [];
            return fan(drawn, side, sids, row, near).map((line) => <path key={line.sid} data-lead={line.lead ? "" : undefined} d={line.d} />);
          })}
        </g>
      )}
      {!chosen && points.map((point) => SIDES.map((side) => {
        const d = drawn.threads.get(point.id)![side];
        return d && <path key={point.id + side} className="thread__reach" d={d} onPointerEnter={() => onPoint(point.id)} onPointerLeave={() => onPoint(null)} onClick={() => onChoose(point.id)} />;
      }))}
    </svg>
  );
}

/** A length of thread in the pattern of its group, on each side of the group's name. */
export function Sample({ kind }: { kind: Kind }) {
  return <span className="sample" data-kind={kind} aria-hidden="true" />;
}

interface LineProps {
  point: Comparison;
  open: boolean;
  pair?: ComparisonPair;
  testing?: boolean;
  /** Whether the open question shows everything it has. */
  whole: boolean;
  lit: boolean;
  narrow: boolean;
  first: boolean;
  strips: Record<EditionId, Strip>;
  compared: ReadonlySet<string>;
  width: number;
  onHand(on: boolean): void;
  onToggle(): void;
  onWhole(on: boolean): void;
  /** Another link is about to be chosen from the list, which stands this far down the window. */
  onPair(top: number): void;
}

/** One question with both answers, and the row that opens under it. */
function Line({ lit, first, onHand, onToggle, ...rest }: LineProps) {
  const { point, open, narrow } = rest;
  const region = `${rowId(point.id)}-open`;
  const goes = reaches(point.stance);
  const answer = (side: EditionId) => {
    const said = point.said_elsewhere?.[side];
    return (
      <td role="cell" className="answer" data-essay={side} data-absent={goes[side] ? undefined : ""}>
        <span className="answer__says">{point.answer[side]}{(!goes[side] || said?.answer) && "."}{said?.answer && <span className="answer__elsewhere"> {PICTURE.elsewhere(said.answer, dayShort(said.date, false))}</span>}</span>
      </td>
    );
  };
  const enter = (on: boolean) => (event: PointerEvent) => event.pointerType === "mouse" && onHand(on);
  return (
    <>
      <tr role="row" id={rowId(point.id)} data-point={point.id} data-lit={lit ? "" : undefined} data-open={open ? "" : undefined}
        onPointerEnter={enter(true)} onPointerLeave={enter(false)} onClick={onToggle}>
        {answer("amodei")}
        <th role="rowheader" scope="row" className="ask-of">
          <button type="button" data-id={point.id} tabIndex={first ? 0 : -1} aria-expanded={open} aria-controls={open ? region : undefined}
            onFocus={(event) => event.currentTarget.matches(":focus-visible") && onHand(true)} onBlur={() => onHand(false)}>{point.title}</button>
        </th>
        {answer("openai")}
      </tr>
      {open && (
        <tr role="row" id={region} className="answers__open">
          <td role="cell" colSpan={3}><Opened {...rest} narrow={narrow} /></td>
        </tr>
      )}
    </>
  );
}

/** What opens under a question: a sentence from each author, this site's reading, and one opener for the rest. */
function Opened({ point, pair, testing, whole, narrow, strips, compared, width, onWhole, onPair }: Omit<LineProps, "lit" | "first" | "onHand" | "onToggle">) {
  const corpus = useCorpus();
  const goes = reaches(point.stance);
  const first = shown(point, pair);
  const all = shown(point, pair, whole);
  const nav = useRef<HTMLElement>(null);
  const quote = (sid: string) => <Quote key={sid} point={point} pair={pair?.id} sid={sid} sources={whole} />;
  return (
    <div className="opened">
      {SIDES.map((side) => {
        const said = !pair && point.said_elsewhere?.[side];
        return (first[side].length > 0 || said) && (
          <div key={side} className="fold-out fold-out--words" data-essay={side}>
            {narrow && first[side].length > 0 && <Across side={side} strips={strips} width={width} lit={new Set(all[side])} compared={compared} low />}
            {pair && <p className="opened__claim">{pair.titles[side]}</p>}
            {first[side].slice(0, 1).map(quote)}
            {said && <p className="opened__said"><SaidElsewhere point={point} side={side} /></p>}
          </div>
        );
      })}
      <div className="fold-out fold-out--ours">
        <p><strong>{PICTURE.reading}</strong> {pair ? pair.reading : point.crux}</p>
        <div className="dis opened__rest" data-open={whole ? "" : undefined}>
          <button type="button" className="dis__head" aria-expanded={whole} onClick={() => onWhole(!whole)}>
            <span className="dis__mark" aria-hidden="true" />
            <span className="dis__text">{whole ? PICTURE.less : PICTURE.whole}</span>
          </button>
        </div>
      </div>
      {whole && SIDES.map((side) => {
        const more = all[side].slice(first[side].length ? 1 : 0);
        return (
          <div key={side} className="opened__more" data-essay={side}>
            {more.length > 0 && !goes[side] && !pair && <h3 className="opened__near">{PICTURE.nearest(corpus.short(side))}</h3>}
            {more.map(quote)}
            <OutsideEvidence point={point} side={side} pair={pair?.id} />
          </div>
        );
      })}
      {whole && (
        <div className="opened__links">
          {!!point.pairs?.length && (
            <nav ref={nav} className="pt__links" aria-label={COMPARISON.pairs} onClick={() => onPair(nav.current!.getBoundingClientRect().top)}>
              <p className="pt__links-head">{COMPARISON.pairs}</p>
              <ul>
                <li><a href={href({ view: "compare", row: point.id })} aria-current={pair ? undefined : "true"}>{COMPARISON.allPassages}</a></li>
                {point.pairs.map((each) => (
                  <li key={each.id}><a href={href({ view: "compare", row: point.id, pair: each.id })} aria-current={each.id === pair?.id ? "true" : undefined}>{each.label}</a></li>
                ))}
              </ul>
            </nav>
          )}
          {pair && <PairTest point={point} pair={pair} />}
          <ComparisonActions point={point} pair={pair?.id}>
            {!!point.pairs?.length && <a className="textlink comparison-link" href={href({ view: "map", row: point.id, pair: pair?.id, test: testing })}>{MAP_COMPARE.map}</a>}
          </ComparisonActions>
        </div>
      )}
    </div>
  );
}

function Quote({ point, pair, sid, sources }: { point: Comparison; pair?: string; sid: string; sources: boolean }) {
  const corpus = useCorpus();
  const side = corpus.editionOf(sid)!;
  const edition = corpus.editions[side];
  const to = { view: "read", edition: side, sentence: sid, row: point.id, pair } as const;
  return (
    <p className="face__passage">
      <a className="face__quote" href={href({ ...to, pane: "compare" })}>
        <span className="face__words"><Words edition={edition} sentence={sid} /></span>
        <span className="face__place" aria-hidden="true">{corpus.short(side)} {sentenceLabel(edition, sid)}</span>
        <span className="sr-only">. {corpus.short(side)}, {spokenPlace(edition, sid)}</span>
      </a>
      {sources && <> <a className="face__sources" href={href({ ...to, pane: "sources" })} title={COMPARISON.passages}>{COMPARISON.sources}</a></>}
    </p>
  );
}

/**
 * An essay's sentences under the pointer. A line is 2 or 3px tall, so the sentence nearest to the
 * pointer is the one in hand: its words show beside it, and a press opens the essay there. The
 * arrow keys do the same from one stop for Tab.
 */
function Marks({ side, drawn, shape, edition, name, points, peek, onPeek }: { side: EditionId; drawn: Sheet; shape: Shape; edition: Edition; name: string; points: Comparison[]; peek: string | null; onPeek(sid: string | null): void }) {
  const lines = drawn.lines[side];
  const [top, bottom] = [lines[0].y - 10, lines[lines.length - 1].y + 10];
  const left = side === "amodei" ? 0 : drawn.edge.openai - 6;
  const width = side === "amodei" ? drawn.edge.amodei + 6 : shape.w - left;
  const line = lines.find((each) => each.sid === peek);
  const sids = useMemo(() => lines.map((each) => each.sid), [lines]);
  const place = { left, top, width, height: bottom - top };
  const link = useRef<HTMLAnchorElement>(null);
  const touched = useRef(false);
  const card = useRef<HTMLDivElement>(null);
  const move = (event: PointerEvent) => {
    const near = nearest(lines, top + event.clientY - link.current!.getBoundingClientRect().top).sid;
    // The first touch shows the sentence; a second on the same one opens it.
    touched.current = event.type === "pointerdown" && event.pointerType !== "mouse" && near !== peek;
    if (near !== peek) flushSync(() => onPeek(near));
  };
  useLayoutEffect(() => {
    const el = card.current;
    if (el && line) el.style.top = `${Math.round(Math.max(0, Math.min(shape.h - el.offsetHeight, line.y - el.offsetHeight / 2)))}px`;
  });
  // The arrow keys can go further than the window shows.
  useLayoutEffect(() => {
    if (line && focusByKeys()) card.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [line]);
  return (
    <>
      <a ref={link} className="face__marks" aria-hidden="true" tabIndex={-1} style={place}
        href={href({ view: "read", edition: side, sentence: line?.sid ?? lines[0].sid, pane: "notes" })}
        onPointerMove={move} onPointerDown={move} onPointerLeave={(event) => event.pointerType === "mouse" && onPeek(null)}
        onClick={(event) => touched.current && event.preventDefault()} />
      <SentenceStop id={`face-${side}`} label={PICTURE.strokes(name)} unchosen={PICTURE.unchosen} sids={sids} at={peek} style={place}
        say={(sid) => PICTURE.stroke(spokenPlace(edition, sid), edition.text(sid), points.filter((point) => point.sides[side].includes(sid)).map((point) => point.title))}
        onAt={onPeek} onOpen={() => { touched.current = false; link.current!.click(); }} />
      {line && (
        <div ref={card} className="term-tip face__peek" aria-hidden="true" style={side === "amodei" ? { left: drawn.edge.amodei + 16 } : { right: shape.w - drawn.edge.openai + 16 }}>
          <span className="face__words"><Words edition={edition} sentence={line.sid} /></span>
          <span className="face__place">{name} {sentenceLabel(edition, line.sid)}</span>
        </div>
      )}
    </>
  );
}

/** An essay across a narrow page: one upright stroke for each sentence, both essays at one scale. */
export function Across({ side, strips, width, lit, compared, low }: { side: EditionId; strips: Record<EditionId, Strip>; width: number; lit: ReadonlySet<string>; compared: ReadonlySet<string>; low?: boolean }) {
  const tall = low ? 30 : 52;
  const pitch = (width - 2) / strips.amodei.units;
  const thick = Math.max(1, pitch * 0.6);
  const perChar = tall / Math.max(...SIDES.flatMap((each) => strips[each].marks.map((mark) => mark.chars)));
  const high = Math.max(...strips[side].marks.map((mark) => mark.chars)) * perChar;
  return (
    <svg className="face__across" width={width} height={high} aria-hidden="true" data-lit={lit.size ? "" : undefined}>
      <g className="strokes">
        {strips[side].marks.map((mark) => (
          <rect key={mark.sid} x={mark.at * pitch} y={high - mark.chars * perChar} width={lit.has(mark.sid) ? Math.max(2, thick) : thick} height={mark.chars * perChar}
            data-compared={compared.has(mark.sid) ? "" : undefined} data-lit={lit.has(mark.sid) ? "" : undefined} />
        ))}
      </g>
    </svg>
  );
}
