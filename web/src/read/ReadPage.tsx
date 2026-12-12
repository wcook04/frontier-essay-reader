// One essay beside its notes. Three things decide what the pane holds, in this order: a sentence
// the reader selected (Manual), the sentence under the pointer (a preview), and the sentence on
// the reading line as the essay scrolls (Auto select). The address holds only a selection.
//
// A link to a sentence opens the essay at that sentence in Auto select: the pane is on the
// sentence and the address then drops it, so the pane follows as soon as you scroll.
// Links to a specific question, comparison, claim, event or source keep the selection.

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { prefetch, useComparisons, useCorpus } from "../corpus";
import { navigate, PANES, type PaneView, type QuestionKey, type Route } from "../router";
import { reducedMotion } from "../theme";
import { Contents } from "./Contents";
import { Essay, sentenceAt, type Pick } from "./Essay";
import { Pane, type PaneState } from "./Pane";
import { place, setPeer } from "./place";
import "./read.css";

const EssaySources = lazy(() => import("../sources/EssaySources").then((m) => ({ default: m.EssaySources })));

type ReadRoute = Extract<Route, { view: "read" }>;
type PickEvidence = { ask?: QuestionKey; note?: string; cite?: number };

const editable = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
const POINT_DWELL = 160;
/** How long a preview outlasts the pointer leaving its sentence: long enough to reach the pane that shows it. */
const LEAVE_DWELL = 450;

function essayBottom() {
  const pane = document.querySelector<HTMLElement>(".read .pane");
  return pane && getComputedStyle(pane).position === "fixed" ? pane.getBoundingClientRect().top : window.innerHeight;
}

export function ReadPage({ route }: { route: ReadRoute }) {
  const corpus = useCorpus();
  const edition = corpus.editions[route.edition];
  const other = corpus.other(route.edition);
  const column = useRef<HTMLDivElement>(null);
  const pin = route.sentence && edition.marks.has(route.sentence) ? route.sentence : null;
  const [follow, setFollow] = useState<string | null>(null);
  const [point, setPoint] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [spot, setSpot] = useState<string | null>(null);
  const [contents, setContents] = useState(false);
  // The sentence a link opened on. While it is on the reading line the pane stays on it, though a
  // neighbour may share that line. Links to specific evidence stay pinned. A pointer that was
  // resting where the essay appeared previews nothing until it is moved.
  const held = useRef<{ sentence: string; settled: number } | null>(null);
  const pointer = useRef({ x: -1, y: -1, free: true });
  const subject = pin ?? point ?? follow;
  const comparison = route.row && pin && edition.marks.get(pin)?.comparison_ids.includes(route.row) ? route.row : undefined;
  const rows = useComparisons(!!comparison && !!route.pair);
  const pair = rows?.find((r) => r.id === comparison)?.pairs?.find((p) =>
    p.id === route.pair && pin && p.sides[route.edition].includes(pin));
  const state: PaneState = pin ? "selected" : point ? "preview" : "following";

  const span = useCallback((sentence: string) => column.current?.querySelector<HTMLElement>(`.s[data-s="${CSS.escape(sentence)}"]`) ?? null, []);
  const readingLine = () => {
    const top = document.querySelector<HTMLElement>(".topbar")?.offsetHeight ?? 56;
    // On a phone the bottom part of the window belongs to Context.
    const bottom = essayBottom();
    return top + (bottom - top) * 0.3;
  };

  /** Put a sentence on the reading line, at once. */
  const placeOn = useCallback(
    (sentence: string) => {
      const el = span(sentence);
      if (!el) return;
      const top = Math.max(0, window.scrollY + el.getBoundingClientRect().top - readingLine() + 8);
      if (Math.abs(top - window.scrollY) > 2) window.scrollTo({ top });
    },
    [span],
  );

  // Arriving in an essay: at the selected sentence, else where this essay was last read, else its top.
  useLayoutEffect(() => {
    place.edition = route.edition;
    const target = pin ?? place.last[route.edition];
    const el = target ? span(target) : null;
    if (el) window.scrollTo({ top: Math.max(0, window.scrollY + el.getBoundingClientRect().top - readingLine() + 8) });
    else window.scrollTo({ top: 0 });
    setPoint(null);
    if (pin && !route.claim && !route.note && !route.cite && !route.ask && !comparison && !route.event) {
      // For half a second the page is still settling (its typeface arrives, a scroll begun on the
      // page before may still be running): the sentence is put back on the line if it is moved.
      held.current = { sentence: pin, settled: performance.now() + 500 };
      pointer.current = { x: -1, y: -1, free: false };
      setFollow(pin);
      navigate({ view: "read", edition: route.edition, pane: route.pane }, { replace: true });
      const sentence = pin;
      void document.fonts?.ready.then(() => held.current?.sentence === sentence && placeOn(sentence));
    } else {
      held.current = null;
      setFollow(window.scrollY < 24 ? edition.order[0] : sentenceAt(column.current!, readingLine()));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.edition]);
  useEffect(() => {
    const moved = (event: PointerEvent) => {
      const was = pointer.current;
      if (was.free) return;
      if (was.x < 0) pointer.current = { x: event.clientX, y: event.clientY, free: false };
      else if (Math.hypot(event.clientX - was.x, event.clientY - was.y) > 6) was.free = true;
    };
    window.addEventListener("pointermove", moved, { passive: true });
    return () => window.removeEventListener("pointermove", moved);
  }, []);

  // Auto select: the sentence on the reading line.
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      const root = column.current;
      if (!root) return;
      if (held.current) {
        if (performance.now() < held.current.settled) return placeOn(held.current.sentence);
        // Still on the reading line, give or take a line: the pane stays on it.
        const rects = span(held.current.sentence)?.getClientRects();
        const line = readingLine();
        if (rects?.length && rects[0].top <= line + 14 && rects[rects.length - 1].bottom >= line - 14) return;
        held.current = null;
      }
      const next = window.scrollY < 24 ? edition.order[0] : sentenceAt(root, readingLine());
      setFollow((was) => (was === next ? was : next));
    };
    const onScroll = () => {
      // Scrolling ends a preview: the pane goes back to the reading line.
      window.clearTimeout(dwell.current);
      setPoint(null);
      if (!frame) frame = requestAnimationFrame(read);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [edition]);

  // The three states are written onto the sentence spans directly; the essay itself never re-renders.
  const lit = useRef<Record<string, HTMLElement[]>>({});
  const light = useCallback((attr: string, sentence: string | readonly string[] | null) => {
    for (const el of lit.current[attr] ?? []) el.removeAttribute(attr);
    const root = column.current;
    const wanted = typeof sentence === "string" ? [sentence] : (sentence ?? []);
    lit.current[attr] = root ? wanted.flatMap((id) => [...root.querySelectorAll<HTMLElement>(`[data-s="${CSS.escape(id)}"], [data-band="${CSS.escape(id)}"], [data-sign="${CSS.escape(id)}"]`)]) : [];
    for (const el of lit.current[attr]) el.setAttribute(attr, "");
  }, []);
  useEffect(() => light("data-pin", pin), [light, pin, edition]);
  useEffect(() => light("data-follow", pin ? null : follow), [light, follow, pin, edition]);
  useEffect(() => light("data-point", pin ? null : point), [light, point, pin, edition]);

  // A selection made off screen (a step, a search result, a link) is brought to the reading line.
  const inView = useCallback((el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const top = (document.querySelector<HTMLElement>(".topbar")?.offsetHeight ?? 56) + 24;
    return rect.top >= top && rect.bottom <= essayBottom() - 16;
  }, []);
  const bring = useCallback(
    (el: HTMLElement | null) => {
      if (!el || inView(el)) return;
      window.scrollTo({ top: Math.max(0, window.scrollY + el.getBoundingClientRect().top - readingLine()), behavior: reducedMotion() ? "auto" : "smooth" });
    },
    [inView],
  );
  useEffect(() => bring(pin ? span(pin) : null), [pin, span, bring]);

  // The small graph is also a way into the essay. The sentences that make the claim opened in it
  // are marked, and the nearest is brought into view unless one is on screen already. The
  // sentences of the card under the pointer are marked while the pointer is there, without a
  // scroll. Leaving the opened claim brings the sentence in hand back.
  const [made, setMade] = useState<{ claim: string | null; sentences: readonly string[] }>({ claim: null, sentences: [] });
  const onPlaces = useCallback(
    (kind: "open" | "point", claim: string | null, sentences: readonly string[]) => {
      if (kind === "point") light("data-claim-point", sentences);
      else setMade((was) => (was.claim === claim && was.sentences.join(" ") === sentences.join(" ") ? was : { claim, sentences }));
    },
    [light],
  );
  const opened = route.claim ?? null;
  useEffect(() => light("data-claim", opened && made.claim === opened ? made.sentences : []), [light, made, opened, edition]);
  // A claim named in the address the page opened on does not move the essay off its sentence.
  const shown = useRef<string | null>(opened);
  useEffect(() => {
    if (!opened) {
      if (shown.current && pin) bring(span(pin));
      shown.current = null;
      return;
    }
    if (made.claim !== opened || shown.current === opened) return;
    shown.current = opened;
    const spans = made.sentences.flatMap((id) => span(id) ?? []);
    if (!spans.length || spans.some(inView)) return;
    const from = edition.position.get(pin ?? "") ?? 0;
    const nearest = [...made.sentences].sort((a, b) => Math.abs((edition.position.get(a) ?? 0) - from) - Math.abs((edition.position.get(b) ?? 0) - from))[0];
    bring(span(nearest));
  }, [opened, made, pin, edition, span, bring, inView]);

  // Where the essay switch lands, and where this essay reopens.
  useEffect(() => {
    if (!subject) return;
    place.last[route.edition] = subject;
    const row = edition.marks.get(subject);
    const point = comparison ?? row?.comparison_ids[0];
    if (!point) return setPeer(null);
    // Switching back should recover the paragraph we were reading, even if
    // several passages in the other essay answer the same question.
    const last = place.last[other];
    const candidates = pair?.sides[other] ?? corpus.editions[other].order.filter(
      (id) => corpus.editions[other].marks.get(id)?.comparison_ids.includes(point));
    const peer = comparison && last && candidates.includes(last) ? last : candidates[0];
    setPeer(peer ?? null);
  }, [subject, route.edition, edition, corpus, other, comparison, pair]);
  useEffect(() => () => setPeer(null), []);

  // The notes of the sentences either side are fetched ahead, so a step shows at once.
  useEffect(() => {
    if (!subject) return;
    const at = edition.position.get(subject) ?? 0;
    const idle = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 120));
    const handle = idle(() => {
      for (const id of [edition.order[at + 1], edition.order[at - 1], edition.order[at + 2]]) if (id) prefetch(edition.contexts.get(id) ?? edition.statements.get(id));
    });
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(handle as number);
  }, [subject, edition]);

  const dwell = useRef(0);
  const select = useCallback(
    (sentence: string, view: PaneView = route.pane, replace = false, question = comparison) => {
      const row = question && edition.marks.get(sentence)?.comparison_ids.includes(question) ? question : undefined;
      navigate({ view: "read", edition: route.edition, sentence, pane: view, row,
        pair: row === comparison && pair?.sides[route.edition].includes(sentence) ? pair.id : undefined }, { replace });
    },
    [route.edition, route.pane, edition, comparison, pair],
  );
  const onPick = useCallback(
    (pick: Pick) => {
      setFocus(pick.reference ?? null);
      // The author's link opens under Sources; a footnote mark opens its footnote under the explanation.
      select(pick.sentence, pick.compare ? "compare" : pick.reference ? (pick.source ? "sources" : "notes") : route.pane);
    },
    [select, route.pane],
  );
  const onPoint = useCallback((sentence: string | null) => {
    if (sentence && !pointer.current.free) return;
    window.clearTimeout(dwell.current);
    dwell.current = window.setTimeout(() => setPoint(sentence), sentence ? POINT_DWELL : LEAVE_DWELL);
  }, []);
  // The pane shows the sentence under the pointer. So that what it shows can be reached (a dotted
  // word, a question), the preview is kept while the pointer crosses to the pane and while it is
  // there. It ends a moment after the pointer leaves the pane for anywhere but another sentence.
  const overPane = useCallback((inside: boolean) => {
    window.clearTimeout(dwell.current);
    if (!inside) dwell.current = window.setTimeout(() => setPoint(null), 200);
  }, []);
  useEffect(() => () => window.clearTimeout(dwell.current), []);

  const release = useCallback(() => {
    setPoint(null);
    navigate({ view: "read", edition: route.edition, pane: route.pane });
  }, [route.edition, route.pane]);
  const step = useCallback(
    (by: 1 | -1) => {
      const from = pin ?? follow;
      const at = from ? (edition.position.get(from) ?? -1) : -1;
      const next = edition.order[Math.min(edition.order.length - 1, Math.max(0, at + by))];
      if (next && next !== pin) select(next, route.pane, !!pin);
    },
    [pin, follow, edition, select, route.pane],
  );
  const setView = useCallback(
    (view: PaneView, target?: PickEvidence) => {
      // The URL of an opened note, answer or citation is also its share link.
      navigate({ view: "read", edition: route.edition, sentence: subject ?? undefined, pane: view,
        claim: route.claim, row: comparison, pair: pair?.id, ...target }, { replace: !!pin });
    },
    [pin, subject, route.edition, route.claim, comparison, pair],
  );
  const setClaim = useCallback(
    (claim: string | null) => {
      const sentence = pin ?? point ?? follow;
      navigate({ ...route, sentence: sentence ?? undefined, claim: claim ?? undefined });
    },
    [pin, point, follow, route],
  );

  // A topic in the contents column is a way through the essays: selecting it fades the other
  // topics and goes to its first sentence here, and each further click goes to its next one. After
  // its last sentence in this essay comes its first in the other essay, and so on round.
  const stepTopic = useCallback(
    (topic: string, back: boolean) => {
      const on = (id: typeof route.edition) => corpus.editions[id].order.filter((sid) => corpus.editions[id].marks.get(sid)!.topic_ids.includes(topic));
      const here = on(route.edition);
      const there = on(other);
      const from = spot === topic ? (pin ?? follow) : null;
      setSpot(topic);
      const at = from ? (edition.position.get(from) ?? -1) : back ? Infinity : -1;
      const next = back ? [...here].reverse().find((sid) => edition.position.get(sid)! < at) : here.find((sid) => edition.position.get(sid)! > at);
      if (next) return select(next);
      const across = back ? there[there.length - 1] : there[0];
      if (across) return navigate({ view: "read", edition: other, sentence: across, pane: route.pane });
      const round = back ? here[here.length - 1] : here[0];
      if (round) select(round);
    },
    [corpus, route.edition, route.pane, other, edition, spot, pin, follow, select],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || editable(event.target) || document.querySelector("dialog[open]")) return;
      // Inside the graph the arrows and number keys belong to it. Escape still leaves an opened claim.
      if ((event.target as HTMLElement).closest?.(".lg") && !(event.key === "Escape" && route.claim)) return;
      const onSentence = !!(event.target as HTMLElement).dataset?.s;
      if (event.key === "ArrowRight" || event.key === "j" || (onSentence && event.key === "ArrowDown")) step(1);
      else if (event.key === "ArrowLeft" || event.key === "k" || (onSentence && event.key === "ArrowUp")) step(-1);
      else if (event.key === "Escape") {
        if (route.claim) setClaim(null);
        else if (pin) release();
        else if (spot) setSpot(null);
        else return;
      } else if (event.key === "c") {
        const sentence = pin ?? follow;
        if (sentence && edition.marks.get(sentence)!.comparison_ids.length) setView(route.pane === "compare" ? "notes" : "compare");
        else return;
      } else if (event.key >= "1" && event.key <= "4") {
        setView(PANES[Number(event.key) - 1]);
      } else if (event.key === "e") {
        navigate({ view: "read", edition: other, sentence: place.peer ?? undefined, pane: place.peer ? route.pane : "notes", row: comparison, pair: pair?.id });
      } else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, release, setView, setClaim, pin, follow, edition, other, route.pane, route.claim, spot, comparison, pair]);

  return (
    <div className="read" data-contents={contents ? "open" : undefined}>
      {spot && <style>{`.essay .s:not([data-topics~="${spot}"]) { color: var(--ink-3); background: none; } .essay .rail i:not([data-tone="${spot}"]), .ribbon i:not([data-tone="${spot}"]) { opacity: 0.22; }`}</style>}
      <Contents edition={edition} subject={subject} lit={point ?? pin ?? follow} spot={spot} onSpot={setSpot} onTopic={stepTopic} onSentence={(id) => select(id)} open={contents} onClose={() => setContents(false)} />
      <div className="read__column" ref={column}>
        <button type="button" className="control read__contents" onClick={() => setContents(true)}>
          Contents and topics
        </button>
        <Essay edition={edition} otherName={corpus.short(other)} onPick={onPick} onPoint={onPoint} />
        <Suspense fallback={null}>
          <EssaySources edition={route.edition} />
        </Suspense>
      </div>
      <Pane
        edition={edition}
        sentence={subject}
        state={state}
        view={route.pane}
        claim={route.claim ?? null}
        focus={focus}
        ask={route.ask ?? null}
        note={route.note}
        cite={route.cite}
        comparison={comparison}
        pair={pair}
        event={route.event}
        onAuto={release}
        onReturn={() => subject && placeOn(subject)}
        onManual={() => subject && select(subject)}
        onView={setView}
        onSentence={(id, view, row) => select(id, view, false, row)}
        onClaim={setClaim}
        onPlaces={onPlaces}
        onInside={overPane}
        onEngage={() => point && !pin && select(point)}
      />
    </div>
  );
}
