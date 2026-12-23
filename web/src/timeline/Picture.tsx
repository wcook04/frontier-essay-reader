// The picture at the top of the Timeline page. Above, both essays as their sentences: one upright
// stroke for each, as tall as the sentence is long, standing on the day they were published. Below,
// every dated event at its own date, before that day and since. A thread joins an event to the
// sentences it bears on. Point at an event and its date and title are named in one fixed place;
// press it and the list below opens it. Point at a sentence and threads run to everything that
// bears on it. The arrow keys do the same from three stops for Tab: each essay, and the events.

import { memo, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { DatedEvent, EditionId, TimelineDoc } from "../api";
import { useCorpus } from "../corpus";
import { focusByKeys } from "../keys";
import { href, type Route } from "../router";
import { SentenceStop } from "../SentenceStop";
import { firstWords, sentenceLabel, spokenPlace } from "../sources/where";
import { PICTURE, TIME_PICTURE, dayKey, dayWords } from "../words";
import { Close } from "./Close";
import { compose, nearest, thread, type Drawing } from "./layout";
import { isAhead } from "./spans";
import "./picture.css";

const SIDES: EditionId[] = ["amodei", "openai"];

/** What the reader is pointing at, or has reached with the arrow keys. */
type Hand = { event: string; sentence?: undefined } | { sentence: string; event?: undefined };
/** A pointer that moves away lets go; a finger or the arrow keys hold on until they are told to. */
type Held = Hand & { stays?: boolean };

interface Props {
  doc: TimelineDoc;
  /** The events the list shows: its filters and its search act on the picture too. */
  shown: readonly DatedEvent[];
  /** The event open in the list. */
  event?: string;
  /** The event highlighted above the full chart, until the reader picks another. */
  featured?: DatedEvent;
  /** The sentence the list is about. */
  sentence?: string;
  /** The list shows every event. */
  whole: boolean;
  /** In the short chronology, show connections from before publication too. */
  keyOnly: boolean;
  /** Close the event open in the list. */
  onClose(): void;
  /** The list's own address for an event. */
  to(event: string): Route;
}

export function Picture({ doc, shown, event, featured, sentence, whole, keyOnly, onClose, to }: Props) {
  const corpus = useCorpus();
  const { amodei, openai } = corpus.editions;
  const box = useRef<HTMLDivElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const [size, setSize] = useState<{ w: number; rem: number }>();
  const [at, setAt] = useState<Held>();
  const touch = useRef(false);
  // In a short window the words can be out of sight above the stop that names them.
  const say = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (at?.stays && focusByKeys()) say.current!.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [at]);

  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => setSize({ w: el.clientWidth, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) });
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const drawing = useMemo(() => size && compose(doc, amodei, openai, size.w, size.rem), [doc, amodei, openai, size]);
  const on = useMemo(() => new Set(shown.map((each) => each.id)), [shown]);
  const dated = useMemo(() => [...shown].sort((a, b) => dayKey(a.start).localeCompare(dayKey(b.start))), [shown]);
  const connected = useMemo(() => dated.filter((each) => each.sentences.length > 0 && (keyOnly || happenedSince(each, doc))), [dated, doc, keyOnly]);
  const touched = useMemo(() => new Set(connected.flatMap((each) => each.sentences)), [connected]);

  const hand: Hand | undefined = at ?? (event ? { event } : sentence ? { sentence } : undefined);
  const chosen = hand?.event ? doc.events.find((each) => each.id === hand.event) : undefined;
  const said = hand?.sentence;
  const tied = said ? dated.filter((each) => each.sentences.includes(said)) : chosen ? [chosen] : [];
  // Related to the sentence, and in the list under it, but not about it: marked, with no thread.
  const near = new Set(said ? dated.filter((each) => each.context.includes(said) && !each.sentences.includes(said)).map((each) => each.id) : []);
  const lit = new Set([...tied.map((each) => each.id), ...(said ? [said] : chosen?.sentences ?? [])]);
  // With no editorial lead (including in filtered lists), demonstrate the most connections.
  const widest = useMemo(() => connected.reduce<DatedEvent | undefined>((best, each) => (each.sentences.length > (best?.sentences.length ?? 0) ? each : best), undefined), [connected]);
  const example = featured ?? (drawing?.narrow ? undefined : widest);
  const threads = drawing ? (hand ? tied : example ? [example] : []).flatMap((each) => (said ? [said] : each.sentences).map((sid) => join(drawing, sid, each.id))) : [];

  const under = (x: number, y: number): Hand | undefined => {
    if (!drawing || !size) return;
    if (y < drawing.ground + 0.8 * size.rem) {
      const stroke = nearest(drawing.strokes, x, drawing.ground - 1, 1.5 * size.rem);
      return stroke && { sentence: stroke.sid };
    }
    const mark = nearest(drawing.marks.filter((each) => on.has(each.event.id)), x, y, 3.5 * size.rem);
    return mark && { event: mark.event.id };
  };
  const point = (e: { clientX: number; clientY: number }) => {
    const from = box.current!.getBoundingClientRect();
    return under(e.clientX - from.left, e.clientY - from.top);
  };
  // A real link, so the way back in the top bar returns to the picture.
  const open = (what: Hand | undefined) => {
    if (!what) return;
    link.current!.href = href(what.event ? to(what.event) : { view: "timeline", keyOnly, sentence: what.sentence });
    link.current!.click();
  };
  const place = chosen ? dated.indexOf(chosen) : -1;
  /** Where the arrow keys start: where the reader left them, or the latest event that has happened. */
  const left = useRef<string>(undefined);
  const start = Math.max(0, dated.some((each) => each.id === left.current) ? dated.findIndex((each) => each.id === left.current) : dated.findLastIndex((each) => !isAhead(each, doc.as_of)));
  const walkTo = (next: DatedEvent) => {
    left.current = next.id;
    setAt({ event: next.id, stays: true });
  };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[e.key];
    const next = step ? (place < 0 ? start : Math.min(dated.length - 1, Math.max(0, place + step))) : e.key === "Home" ? 0 : e.key === "End" ? dated.length - 1 : -1;
    if (next >= 0 && dated[next]) walkTo(dated[next]);
    else if (e.key === "Enter" && at) open(at);
    else if (e.key === "Escape" && at) setAt(undefined);
    else return;
    e.preventDefault();
  };

  /** The weeks, the month or the year the event in hand covers, along the time line. */
  const over = chosen && drawing?.marks.find((each) => each.event.id === chosen.id && each.over);
  const side = said ? corpus.editionOf(said) : null;
  const close = !chosen ? undefined : !at ? onClose : at.stays ? () => setAt(undefined) : undefined;
  return (
    <div className="tpic" data-narrow={drawing?.narrow ? "" : undefined}>
      <div ref={say} className="tpic__say" style={drawing && !drawing.narrow ? { width: drawing.say } : undefined}>
        {chosen ? (
          <>
            <p className="tpic__when num">
              {dayWords(chosen.start)}{chosen.end && chosen.end !== chosen.start && ` to ${dayWords(chosen.end)}`}{chosen.planned && `, ${TIME_PICTURE.planned}`}
              {close && <Close onClose={close} />}
            </p>
            <p className="tpic__title"><a href={href(to(chosen.id))} tabIndex={-1}>{chosen.title}</a></p>
            {!chosen.sentences.length && <p className="tpic__when">{TIME_PICTURE.untied}</p>}
          </>
        ) : side && said ? (
          <>
            <p className="tpic__when"><b data-essay={side}>{corpus.short(side)}</b> {sentenceLabel(corpus.editions[side], said)}</p>
            {(at || !sentence) && <p className="tpic__quote">{firstWords(corpus.editions[side].text(said), 14)}</p>}
          </>
        ) : (
          <>
            <p className="tpic__title">
              {keyOnly ? TIME_PICTURE.keyCount(dated.length, touched.size)
                : connected.length ? TIME_PICTURE.since(connected.length, touched.size, amodei.order.length + openai.order.length, !whole)
                : dated.some((each) => happenedSince(each, doc)) ? TIME_PICTURE.noneTied : TIME_PICTURE.none}
            </p>
            {featured ? <p className="tpic__when">{TIME_PICTURE.keyEvent(dayWords(featured.start), featured.sentences.length)}</p>
              : widest && connected.length > 1 && !drawing?.narrow && <p className="tpic__when">{TIME_PICTURE.widest(widest.title)}</p>}
          </>
        )}
      </div>
      <a ref={link} hidden aria-hidden="true" tabIndex={-1} href="#/timeline" />
      <div className="tpic__frame">
      <div ref={box} id="tpic-events" className="tpic__box" style={drawing && { height: drawing.height }} data-hand={hand ? "" : undefined}
        role="slider" tabIndex={0} aria-label={TIME_PICTURE.walk} aria-valuemin={1} aria-valuemax={dated.length}
        aria-valuenow={(place < 0 ? start : place) + 1} aria-valuetext={chosen ? `${dayWords(chosen.start)}: ${chosen.title}` : TIME_PICTURE.unchosen}
        onKeyDown={keys} onFocus={(e) => !event && dated[start] && e.currentTarget.matches(":focus-visible") && walkTo(dated[start])} onBlur={() => !touch.current && setAt(undefined)}
        onPointerMove={(e) => e.pointerType === "mouse" && setAt(point(e))}
        onPointerLeave={(e) => e.pointerType === "mouse" && setAt(undefined)}
        onPointerDown={(e) => void (touch.current = e.pointerType !== "mouse")}
        onClick={(e) => {
          const what = point(e);
          // A finger names the event first; the second press opens it.
          if (touch.current && (what?.event !== at?.event || what?.sentence !== at?.sentence)) setAt(what && { ...what, stays: true });
          // What is named is what opens. A click is placed to the whole pixel and a move is not.
          else open(touch.current ? what : at ?? what);
        }}>
        {drawing && size && (
          <>
            <svg width={size.w} height={drawing.height} aria-hidden="true">
              <Rest drawing={drawing} on={on} touched={touched} />
              <g className="tpic__near">
                {drawing.marks.filter((each) => near.has(each.event.id)).map((each) => <EventMark key={each.event.id} mark={each} />)}
              </g>
              <g className="tpic__lit">
                {over && <path className="tpic__over" data-vague={over.vague ? "" : undefined} d={`M${over.over!.x} ${drawing.axis + 0.5}h${over.over!.w}`} />}
                {drawing.strokes.filter((each) => lit.has(each.sid)).map((each) => <rect key={each.sid} x={each.x} y={each.y} width={each.w} height={each.h} />)}
                {drawing.marks.filter((each) => lit.has(each.event.id)).map((each) => <EventMark key={each.event.id} mark={each} />)}
              </g>
              <path className="tpic__thread" data-many={threads.length > 12 ? "" : undefined} d={threads.join("")} />
            </svg>
            {SIDES.map((each) => (
              <p key={each} className="tpic__who" style={drawing.who[each]}>
                <b data-essay={each}>{corpus.short(each)}</b>{TIME_PICTURE.own}
              </p>
            ))}
            <p className="tpic__who" style={drawing.count}>{TIME_PICTURE.events(doc.events.length, dated.length)}<br />{TIME_PICTURE.scale}</p>
            {drawing.dates.map(({ x, label, main, end }) => (
              <span key={label} className="tpic__date num" data-main={main ? "" : undefined} data-end={end} style={{ left: x, top: drawing.axis + 8 }}>{label}</span>
            ))}
          </>
        )}
      </div>
      {drawing && SIDES.map((each) => {
        const edition = corpus.editions[each];
        const own = drawing.strokes.filter((stroke) => corpus.editionOf(stroke.sid) === each);
        return (
          <SentenceStop key={each} id={`tpic-${each}`} label={corpus.short(each) + TIME_PICTURE.own} unchosen={PICTURE.unchosen} sids={own.map((stroke) => stroke.sid)} at={at?.sentence}
            style={{ left: own[0].x, top: drawing.who[each].top, width: own.at(-1)!.x + own.at(-1)!.w - own[0].x, height: drawing.ground + 3 }}
            say={(sid) => TIME_PICTURE.stroke(spokenPlace(edition, sid), edition.text(sid), dated.filter((event) => event.sentences.includes(sid)).length)}
            onAt={(sid) => setAt(sid ? { sentence: sid, stays: true } : undefined)} onOpen={(sid) => open({ sentence: sid })} />
        );
      })}
      </div>
    </div>
  );
}

/** Has happened since the day of the essays: later than that day, and not only planned. */
const happenedSince = (event: DatedEvent, doc: TimelineDoc) =>
  dayKey(event.start) > dayKey(doc.essays.amodei) && !isAhead(event, doc.as_of);

const join = (drawing: Drawing, sid: string, event: string) => {
  const stroke = drawing.byId.get(sid)!;
  const mark = drawing.byId.get(event)!;
  return thread(stroke.x + stroke.w / 2, drawing.ground + 5, mark.x + mark.w / 2, mark.y, drawing.width);
};

/** Everything that stays put while the pointer moves. */
const Rest = memo(function Rest({ drawing, on, touched }: { drawing: Drawing; on: ReadonlySet<string>; touched: ReadonlySet<string> }) {
  const { strokes, marks, ground, axis, line, today, width } = drawing;
  return (
    <g className="tpic__rest">
      <path className="tpic__day" d={`M${strokes[0].x} ${ground + 2}H${strokes.at(-1)!.x + strokes.at(-1)!.w}M${line} ${ground + 2}V${axis}`} />
      {strokes.map(({ sid, x, y, w, h }) => {
        const quiet = !touched.has(sid);
        return <rect key={sid} className="tpic__s" x={quiet ? x + w / 4 : x} y={y} width={quiet ? w / 2 : w} height={h} data-quiet={quiet ? "" : undefined} />;
      })}
      <path className="tpic__axis" d={`M0 ${axis + 0.5}H${today}`} />
      <path className="tpic__axis" data-ahead="" d={`M${today} ${axis + 0.5}H${width}`} />
      <path className="tpic__axis" d={drawing.ticks.map((tick) => `M${tick.x} ${axis + 0.5}v${tick.label ? 7 : 4}`).join("")} />
      {marks.map((each) => <EventMark key={each.event.id} mark={each} off={!on.has(each.event.id)} />)}
    </g>
  );
});

/** One event: a level mark on its day. Hollow if it is planned, broken in two if no day is recorded, thin if it bears on no sentence. */
function EventMark({ mark: { event, vague, x, y, w, h }, off }: { mark: Drawing["marks"][number]; off?: boolean }) {
  const quiet = !event.sentences.length;
  const state = { "data-off": off ? "" : undefined, "data-quiet": quiet ? "" : undefined };
  if (event.planned) return <rect className="tpic__plan" x={x + 0.5} y={y} width={w - 1} height={h} data-vague={vague ? "" : undefined} {...state} />;
  const [top, tall] = quiet ? [y + h / 4, h / 2] : [y, h];
  if (!vague) return <rect className="tpic__e" x={x} y={top} width={w} height={tall} {...state} />;
  const half = w * 0.36;
  return <path className="tpic__e" d={`M${x} ${top}h${half}v${tall}h${-half}zM${x + w} ${top}h${-half}v${tall}h${half}z`} {...state} />;
}
