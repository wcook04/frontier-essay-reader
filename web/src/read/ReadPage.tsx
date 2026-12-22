// One essay beside its notes. Exactly one sentence is lit, and the pane is about that sentence: the
// one the reader selected (Manual), else the one on the reading line as the essay scrolls (Auto
// select). Pointing at a sentence washes it and changes nothing else. The address holds only a
// selection.
//
// A link to a sentence opens the essay at that sentence in Auto select: the pane is on the
// sentence and the address then drops it, so the pane follows as soon as you scroll. The place
// being read is kept with the history entry, so a reload or Back returns to the same sentence.
// Links to a specific question, comparison, claim, event or source keep the selection.

import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { barOver, cramped } from "../bar";
import { holdPlace } from "../compare/place";
import { phone, sideways, usePhone } from "../phone";
import { useLayer } from "../way/layers";
import { prefetch, useComparisons, useCorpus } from "../corpus";
import { useGlossary } from "../glossary/gloss";
import { acts, focusByKeys, moveFocus } from "../keys";
import { lostIn } from "../lost";
import { LostLine } from "../LostLine";
import { navigate, PANES, type PaneView, type QuestionKey, type Route } from "../router";
import { reducedMotion } from "../theme";
import type { AskAt } from "../ask/AskCard";
import { SentenceAsk } from "../ask/SentenceAsk";
import { READING, SKIP_NOTES } from "../words";
import { Contents, Where } from "./Contents";
import { Essay, sentenceAt, type Pick } from "./Essay";
import { Pane, type PaneState } from "./Pane";
import { place, setPeer } from "./place";
import { setStop } from "./stops";
import "./read.css";

const EssaySources = lazy(() => import("../sources/EssaySources").then((m) => ({ default: m.EssaySources })));

type ReadRoute = Extract<Route, { view: "read" }>;
type PickEvidence = { ask?: QuestionKey; note?: string; cite?: number; row?: string };

/** Keep the sentence being followed with the current history entry, beside whatever else it holds. */
function keep(edition: string, sentence: string) {
  const state = (window.history.state ?? {}) as Record<string, unknown>;
  const was = state.reading as { edition: string; sentence: string } | undefined;
  if (was?.edition === edition && was.sentence === sentence) return;
  window.history.replaceState({ ...state, reading: { edition, sentence } }, "", window.location.href);
}

/** The sentence a reader was following in this essay, kept with the current history entry. */
function keptPlace(edition: string): string | undefined {
  const kept = (window.history.state as { reading?: { edition: string; sentence: string } } | null)?.reading;
  return kept?.edition === edition ? kept.sentence : undefined;
}

/** Where the lit sentence's first line stood in the window, kept with the history entry, so Back puts
 *  it at the same height. */
function keepLine(sentence: string, top: number) {
  const state = (window.history.state ?? {}) as Record<string, unknown>;
  const was = state.line as { sentence: string; top: number } | undefined;
  if (was?.sentence === sentence && was.top === top) return;
  window.history.replaceState({ ...state, line: { sentence, top } }, "", window.location.href);
}

function keptLine(sentence: string): number | undefined {
  const line = (window.history.state as { line?: { sentence: string; top: number } } | null)?.line;
  return line?.sentence === sentence ? line.top : undefined;
}

/** The top of the notes where they lie over the foot of the essay (a narrow window), else undefined. */
function sheetTop(): number | undefined {
  const pane = document.querySelector<HTMLElement>(".read .pane");
  // A phone on its side has the notes beside the essay.
  if (sideways()) return undefined;
  return pane && getComputedStyle(pane).position === "fixed" ? pane.getBoundingClientRect().top : undefined;
}

/** In a very short window the open notes cover the whole of it. */
const covered = () => (sheetTop() ?? Infinity) < window.innerHeight * 0.2;

/** The foot of the essay's part of the window. Notes that cover it all leave the essay the place it
 *  will have once they are closed. */
const essayBottom = () => (covered() ? window.innerHeight : sheetTop() ?? window.innerHeight);

export function ReadPage({ route }: { route: ReadRoute }) {
  const corpus = useCorpus();
  const edition = corpus.editions[route.edition];
  const other = corpus.other(route.edition);
  const column = useRef<HTMLDivElement>(null);
  // A plain link to a sentence (no question, note or claim) opens in Auto select on that sentence.
  // The address goes on naming it, so a reload or Back returns there, until the reader moves on.
  const [loose, setLoose] = useState<string | null>(null);
  const pin = route.sentence && edition.marks.has(route.sentence) && route.sentence !== loose ? route.sentence : null;
  const [follow, setFollow] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [spot, setSpot] = useState<string | null>(null);
  const [contents, setContents] = useState(false);
  // The drawer takes the keyboard when it opens, and gives it back to the block that opened it.
  const openContents = useCallback(() => {
    setContents(true);
    if (focusByKeys()) requestAnimationFrame(() => document.querySelector<HTMLElement>(".contents__close")?.focus({ preventScroll: true }));
  }, []);
  const closeContents = useCallback(() => {
    const inside = focusByKeys() && !!document.activeElement?.closest(".contents");
    setContents(false);
    if (inside) document.querySelector<HTMLElement>(".read__where .where")?.focus({ preventScroll: true });
  }, []);
  // The sentence a Control-click or the q key asked about, while its questions card is open.
  const [asked, setAsked] = useState<{ sentence: string; at: AskAt } | null>(null);
  // The pane put away. It comes back when a sentence is selected, by a click, a key or an address.
  const [away, putAway] = useState(place.alone);
  // On a phone the essay has the window. The notes are out while a sentence is selected, and only then.
  const small = usePhone();
  const alone = small ? !pin : away;
  const setAlone = useCallback((on: boolean) => {
    place.alone = on;
    putAway(on);
  }, []);
  // The sentence a link (or a reload) opened on. While it is on the reading line the pane stays on
  // it, though a neighbour may share that line. Links to specific evidence stay pinned.
  const held = useRef<{ sentence: string; settled: number } | null>(null);
  // The sentence the page was opened on, by a link, a reload or Back, until one is selected here.
  const arrived = useRef<string | null>(null);
  const subject = pin ?? follow;
  const comparison = route.row && pin && edition.marks.get(pin)?.comparison_ids.includes(route.row) ? route.row : undefined;
  const rows = useComparisons(!!comparison && !!route.pair);
  const pair = rows?.find((r) => r.id === comparison)?.pairs?.find((p) =>
    p.id === route.pair && pin && p.sides[route.edition].includes(pin));
  const state: PaneState = pin ? "selected" : "following";

  const span = useCallback((sentence: string) => column.current?.querySelector<HTMLElement>(`.s[data-s="${CSS.escape(sentence)}"]`) ?? null, []);
  const readingLine = () => {
    const top = barOver();
    // On a phone the bottom part of the window belongs to Context.
    const bottom = essayBottom();
    return top + (bottom - top) * 0.3;
  };

  /** How far the window should scroll to seat a sentence on the reading line, raised when that keeps
   *  the whole sentence clear of the bar and (on a phone) the pane. */
  const seat = (el: HTMLElement, lift = 8) => {
    const rect = el.getBoundingClientRect();
    const bar = barOver();
    const bottom = essayBottom();
    const floor = bottom - 12;
    let at = readingLine() - lift;
    if (at + rect.height > floor) at = floor - rect.height >= bar + 12 ? floor - rect.height : bar + (rect.height > bottom - bar ? 12 : (bottom - bar - rect.height) / 2);
    return Math.max(0, window.scrollY + rect.top - at);
  };

  /** Put a sentence on the reading line, at once. */
  const placeOn = useCallback(
    (sentence: string) => {
      const el = span(sentence);
      if (!el) return;
      const top = seat(el);
      if (Math.abs(top - window.scrollY) > 2) window.scrollTo({ top });
    },
    [span],
  );

  // The essay puts the reader back itself (on the sentence the address names, or the one kept with
  // the history entry), so the browser's own scroll restoration is off for reading entries. It is
  // restored for whatever page comes next.
  useEffect(() => {
    window.history.scrollRestoration = "manual";
  });
  useEffect(() => () => {
    window.history.scrollRestoration = "auto";
  }, []);

  // Arriving in an essay: at the selected sentence, else where this essay was last read (in this
  // visit, or in this history entry before a reload), else its top.
  useLayoutEffect(() => {
    place.edition = route.edition;
    // An address whose sentence is not here opens at the top, where the page says so.
    const kept = pin || route.sentence ? undefined : (place.last[route.edition] ?? keptPlace(route.edition));
    const target = pin ?? kept;
    const el = target ? span(target) : null;
    // Back to an entry the reader left: the sentence goes back to the height it stood at, if all of it
    // fits there; it stays the sentence in hand, as it was.
    const was = pin && el ? keptLine(pin) : undefined;
    const bar = barOver();
    const back = el && was !== undefined && was >= bar + 4 && was + el.getBoundingClientRect().height <= essayBottom() - 4 ? was : undefined;
    if (el) window.scrollTo({ top: back !== undefined ? Math.max(0, window.scrollY + el.getBoundingClientRect().top - back) : seat(el) });
    else window.scrollTo({ top: 0 });
    const plain = pin && !route.claim && !route.note && !route.cite && !route.ask && !comparison && !route.event;
    arrived.current = plain ? pin : null;
    if (pin && back !== undefined) {
      held.current = null;
      setLoose(null);
      setFollow(pin);
      keep(route.edition, pin);
    } else if (plain || (!pin && kept && el)) {
      // For half a second the page is still settling (its typeface arrives, the browser may restore
      // an old scroll position, a scroll begun on the page before may still be running): the
      // sentence is put back on the line if it is moved.
      const sentence = (pin ?? kept)!;
      held.current = { sentence, settled: performance.now() + 500 };
      setFollow(sentence);
      // On a phone the sentence stays the one selected, with its notes out, until they are closed.
      setLoose(plain && !phone() ? sentence : null);
      keep(route.edition, sentence);
      void document.fonts?.ready.then(() => held.current?.sentence === sentence && placeOn(sentence));
    } else {
      held.current = null;
      setLoose(null);
      setFollow(window.scrollY < 24 ? edition.order[0] : sentenceAt(column.current!, readingLine()));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.edition]);

  // Where the sentence in hand stands is kept with this history entry once the page is still.
  useEffect(() => {
    if (!subject) return;
    let timer = 0;
    const note = () => {
      const rect = span(subject)?.getClientRects()[0];
      if (rect) keepLine(subject, Math.round(rect.top));
    };
    const later = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(note, 300);
    };
    later();
    window.addEventListener("scroll", later, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", later);
    };
  }, [subject, span, route.edition]);

  // The sentence being followed is kept with this history entry, after the reading settles, so a
  // reload of an address that names no sentence returns to it. The address itself is unchanged.
  useEffect(() => {
    if (pin || !follow) return;
    const timer = window.setTimeout(() => keep(route.edition, follow), 400);
    return () => window.clearTimeout(timer);
  }, [pin, follow, route.edition]);

  // Once the reader moves on from the sentence a plain link named, the address stops naming it. Only
  // the reader's own scrolling counts (wheel, touch, keys, the scroll bar), not a scroll the page or
  // the browser makes by itself.
  const touched = useRef(0);
  useEffect(() => {
    const mark = () => (touched.current = performance.now());
    const events = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    for (const name of events) window.addEventListener(name, mark, { passive: true, capture: true });
    return () => {
      for (const name of events) window.removeEventListener(name, mark, { capture: true });
    };
  }, []);
  useEffect(() => {
    if (!loose || !follow || follow === loose) return;
    const drop = () => {
      if (performance.now() - touched.current > 1500) return false;
      setLoose(null);
      // Only while this essay's address is still the one showing (a click away has not replaced it).
      const showing = window.location.hash.split("?")[0] === `#/read/${route.edition}/${loose}`;
      if (route.sentence === loose && showing) navigate({ view: "read", edition: route.edition, pane: route.pane }, { replace: true });
      return true;
    };
    if (drop()) return;
    const later = () => drop() && window.removeEventListener("scroll", later);
    window.addEventListener("scroll", later, { passive: true });
    return () => window.removeEventListener("scroll", later);
  }, [loose, follow, route.sentence, route.edition, route.pane]);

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
  useEffect(() => light("data-follow", pin || alone ? null : follow), [light, follow, pin, alone, edition]);
  useEffect(() => light("data-ask", asked?.sentence ?? null), [light, asked, edition]);
  useEffect(() => {
    // Where the notes would cover the essay, a link to a sentence shows the sentence and leaves them shut.
    if (pin && !phone() && place.alone && !(cramped() && arrived.current === pin)) setAlone(false);
  }, [pin, setAlone]);

  // The essay is one stop for Tab: the sentence in hand with its own links and terms (stops.ts). The
  // terms are marked once the glossary arrives, so the stop is written again then.
  const glossary = useGlossary();
  const stops = useRef<HTMLElement[]>([]);
  useEffect(() => {
    const at = subject ?? edition.order[0];
    stops.current = setStop(at ? span(at) : null, !!pin || (!!follow && !alone), stops.current);
  }, [subject, pin, follow, alone, edition, glossary, span]);
  /** The focus goes with the sentence chosen by a key. A reader who has only used the pointer and the
   *  arrows sees the sentence light up as before, without a ring round it as well (read.css). */
  const focusSentence = useCallback((el: HTMLElement | null) => {
    if (el) moveFocus(el);
  }, []);
  // Enter on a sentence, and "Skip to the notes", move the focus to the open tab, once the notes are out.
  const entering = useRef<string | null>(null);
  const [, again] = useState(0);
  const enterNotes = useCallback((sentence = "") => {
    entering.current = sentence;
    again((n) => n + 1);
  }, []);
  useEffect(() => {
    if (entering.current === null || alone || (entering.current && entering.current !== pin)) return;
    const tab = document.querySelector<HTMLElement>(".pane [role=tab][aria-selected=true]:not(:disabled)");
    if (!tab) return;
    entering.current = null;
    tab.focus({ preventScroll: true });
  });

  // A selection made off screen (a step, a search result, a link) is brought to the reading line.
  const inView = useCallback((el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const top = barOver() + 24;
    return rect.top >= top && rect.bottom <= essayBottom() - 16;
  }, []);
  const bring = useCallback(
    (el: HTMLElement | null) => {
      if (!el || inView(el)) return;
      window.scrollTo({ top: seat(el, 0), behavior: reducedMotion() ? "auto" : "smooth" });
    },
    [inView],
  );
  // A sentence that was clicked is where the reader is looking: it stays there. Only on a phone, where
  // the notes come up over the foot of the window, is it raised, by no more than uncovers it.
  const clicked = useRef(false);
  const uncover = useCallback((el: HTMLElement) => {
    const floor = essayBottom();
    if (floor >= window.innerHeight) return;
    const bar = barOver();
    const rect = el.getBoundingClientRect();
    const by = Math.min(rect.bottom - (floor - 6), rect.top - (bar + 8));
    if (rect.bottom > floor && by > 0) window.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" });
  }, []);
  useEffect(() => {
    const el = pin ? span(pin) : null;
    if (!clicked.current) return bring(el);
    clicked.current = false;
    if (!el) return;
    // After the notes are drawn: they may have been put away until this click.
    const frame = requestAnimationFrame(() => uncover(el));
    return () => cancelAnimationFrame(frame);
  }, [pin, span, bring, uncover]);

  // The graph is also a way into the essay. The sentences that make the claim opened in it are marked,
  // as are those of the card under the pointer while it is there. Neither scrolls the essay: the places
  // under the drawing do that. Leaving the opened claim brings the sentence in hand back into view.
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
  const was = useRef<string | null>(opened);
  useEffect(() => {
    if (!opened && was.current && pin) bring(span(pin));
    was.current = opened;
  }, [opened, pin, span, bring]);

  // Where the essay switch lands, and where this essay reopens.
  useEffect(() => {
    if (!subject) return;
    place.last[route.edition] = subject;
    // Straight after the essay switch, pressing it again goes back to the sentence it was pressed at.
    const crossed = place.crossed;
    if (crossed && crossed.from === other) {
      crossed.landed ??= subject;
      if (crossed.landed === subject && corpus.editions[other].marks.has(crossed.left)) return setPeer(crossed.left);
    }
    place.crossed = null;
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
  // Leaving this essay for the other one: what was in hand here is where the switch comes back to.
  const inHand = useRef(subject);
  inHand.current = subject;
  useEffect(() => {
    const from = route.edition;
    return () => {
      if (inHand.current && edition.marks.has(inHand.current)) place.crossed = { from, left: inHand.current, landed: null };
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.edition]);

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

  const select = useCallback(
    (sentence: string, view: PaneView = route.pane, replace = false, question = comparison) => {
      setLoose(null);
      arrived.current = null;
      const row = question && edition.marks.get(sentence)?.comparison_ids.includes(question) ? question : undefined;
      navigate({ view: "read", edition: route.edition, sentence, pane: view, row,
        pair: row === comparison && pair?.sides[route.edition].includes(sentence) ? pair.id : undefined }, { replace });
    },
    [route.edition, route.pane, edition, comparison, pair],
  );
  const onPick = useCallback(
    (pick: Pick) => {
      setFocus(pick.reference ?? null);
      clicked.current = pick.sentence !== pin;
      // The author's link opens under Sources; a footnote mark opens its footnote under the explanation.
      const show = () => select(pick.sentence, pick.compare ? "compare" : pick.reference ? (pick.source ? "sources" : "notes") : route.pane);
      // The essay is set again, narrower, beside the notes: the sentence pressed keeps its height.
      if (sideways() && !pin) holdPlace(span(pick.sentence), show);
      else show();
      if (pick.enter) enterNotes(pick.sentence);
    },
    [select, route.pane, pin, enterNotes, span],
  );
  const onAsk = useCallback((sentence: string, at: AskAt) => setAsked({ sentence, at }), []);
  const closeAsk = useCallback(() => setAsked(null), []);
  // The same card from the keyboard, under the sentence in hand.
  const askHere = useCallback((sentence: string) => {
    const el = span(sentence);
    if (!el) return;
    const show = () => {
      const lines = el.getClientRects();
      const [first, last] = [lines[0], lines[lines.length - 1]];
      if (first) setAsked({ sentence, at: { x: el.getBoundingClientRect().left + 28, top: first.top, bottom: last.bottom } });
    };
    const rect = el.getBoundingClientRect();
    const bar = barOver();
    if (rect.bottom > bar + 8 && rect.top < essayBottom() - 8) return show();
    // Off the screen, the sentence comes back first; the card closes on a scroll, so it waits for this one.
    placeOn(sentence);
    requestAnimationFrame(() => requestAnimationFrame(show));
  }, [span, placeOn]);
  const release = useCallback(() => {
    setLoose(null);
    navigate({ view: "read", edition: route.edition, pane: route.pane });
  }, [route.edition, route.pane]);
  const step = useCallback(
    (by: 1 | -1) => {
      const from = pin ?? follow;
      const at = from ? (edition.position.get(from) ?? -1) : -1;
      const next = edition.order[Math.min(edition.order.length - 1, Math.max(0, at + by))];
      if (!next || next === pin) return;
      select(next, route.pane, !!pin);
      focusSentence(span(next));
    },
    [pin, follow, edition, select, route.pane, focusSentence, span],
  );
  // The other essay's sentence takes the focus when a key crossed over.
  const crossing = useRef<string | null>(null);
  useEffect(() => {
    if (crossing.current !== route.edition || !subject || !edition.marks.has(subject)) return;
    crossing.current = null;
    focusSentence(span(subject));
  }, [route.edition, edition, subject, span, focusSentence]);
  /** Put the notes away. The focus goes back to the sentence, which is where the reader will be. */
  const closeNotes = useCallback((back = true) => {
    const keys = focusByKeys();
    if (phone()) {
      const here = pin && span(pin);
      const shown = here && here.getBoundingClientRect().bottom > 0 && here.getBoundingClientRect().top < window.innerHeight;
      if (sideways() && shown) holdPlace(here, release);
      else release();
      return;
    }
    if (pin) release();
    setAlone(true);
    if (back && keys && follow) focusSentence(span(follow));
  }, [pin, release, setAlone, follow, span, focusSentence]);
  useLayer(small && !!pin, () => closeNotes(false));
  useLayer(contents, closeContents, { modal: true });
  // Notes that cover the window close when the focus leaves them for something underneath.
  useEffect(() => {
    if (alone) return;
    const left = (event: FocusEvent) => {
      const at = event.target as Element;
      if (!place.alone && at.closest(".read__column, .read__sources, .contents, .topbar") && covered()) closeNotes(false);
    };
    document.addEventListener("focusin", left);
    return () => document.removeEventListener("focusin", left);
  }, [alone, closeNotes]);
  const setView = useCallback(
    (view: PaneView, target?: PickEvidence, push = false) => {
      // The URL of an opened note, answer or citation is also its share link. Changing tab replaces
      // the entry; a link pressed inside the pane adds one, so Back returns to the line it was on.
      setLoose(null);
      navigate({ view: "read", edition: route.edition, sentence: subject ?? undefined, pane: view,
        claim: route.claim, pair: pair?.id, ...target, row: target?.row ?? comparison }, { replace: !!pin && !push });
    },
    [pin, subject, route.edition, route.claim, comparison, pair],
  );
  const setClaim = useCallback(
    (claim: string | null) => {
      const sentence = pin ?? follow;
      setLoose(null);
      navigate({ ...route, pane: "graph", sentence: sentence ?? undefined, claim: claim ?? undefined });
    },
    [pin, follow, route],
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
      if (!acts(event)) return;
      const away = route.pane === "graph" && !!route.claim;
      const onSentence = !!(event.target as HTMLElement).dataset?.s;
      if (event.key === "ArrowRight" || event.key === "j" || (onSentence && event.key === "ArrowDown")) step(1);
      else if (event.key === "ArrowLeft" || event.key === "k" || (onSentence && event.key === "ArrowUp")) step(-1);
      else if (event.key === "Escape") {
        // One thing at a time: a definition, the contents drawer, the opened claim, then the answer, note or number opened in
        // the pane, then the pane itself if the keyboard is in it, then the selection.
        if (document.querySelector(".term-tip")) return;
        if (contents) {
          closeContents();
          return event.preventDefault();
        }
        const inNotes = focusByKeys() && !!document.activeElement?.closest(".pane");
        const inText = !!document.activeElement?.closest(".s[data-s]");
        if (away) setClaim(null);
        else if (route.ask || route.note || route.cite) setView(route.pane);
        else if (inNotes && subject) {
          if (covered()) setAlone(true);
          bring(span(subject));
          focusSentence(span(subject));
        } else if (pin) {
          release();
          if (inText && follow) focusSentence(span(follow));
        } else if (spot) setSpot(null);
        else return;
      } else if (event.key === "c") {
        const sentence = pin ?? follow;
        if (sentence && edition.marks.get(sentence)!.comparison_ids.length) setView(route.pane === "compare" ? "notes" : "compare");
        else return;
      } else if (event.key >= "1" && event.key <= String(PANES.length)) {
        setView(PANES[Number(event.key) - 1]);
      } else if (event.key === "q") {
        const sentence = pin ?? follow;
        if (!sentence || event.repeat) return;
        askHere(sentence);
      } else if (event.key === "e") {
        crossing.current = other;
        navigate({ view: "read", edition: other, sentence: place.peer ?? undefined, pane: place.peer ? route.pane : "notes", row: comparison, pair: pair?.id });
      } else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, release, setView, setClaim, askHere, bring, span, focusSentence, setAlone, contents, closeContents, subject, pin, follow, edition, other, route.pane, route.claim, route.ask, route.note, route.cite, spot, comparison, pair]);

  // The top bar takes the block as its last row where the contents are a drawer. The bar's height,
  // which the pane, the drawer and the reading line work from, is then measured, not assumed.
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const [skips, setSkips] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setSkips(document.getElementById("skips"));
    const header = document.querySelector<HTMLElement>(".topbar");
    setBar(header);
    if (!header) return;
    const root = document.documentElement;
    const fit = () => {
      const row = header.querySelector<HTMLElement>(".read__where");
      // On a phone the rest of the bar goes up with the page (styles/phone.css), and this row stays.
      if (phone()) root.style.removeProperty("--topbar-h");
      else if (row && getComputedStyle(row).display !== "none") root.style.setProperty("--topbar-h", `${header.offsetHeight}px`);
      else root.style.removeProperty("--topbar-h");
    };
    const sizes = new ResizeObserver(fit);
    sizes.observe(header);
    window.addEventListener("resize", fit);
    fit();
    return () => {
      sizes.disconnect();
      window.removeEventListener("resize", fit);
      root.style.removeProperty("--topbar-h");
    };
  }, []);

  const claims = useMemo(() => new Set(Object.values(corpus.editions).flatMap((each) => [...each.marks.values()].flatMap((row) => row.claim_ids))), [corpus]);
  const lost = lostIn(route, {
    sentence: (id) => edition.marks.has(id),
    claim: (id) => claims.has(id),
    comparison: (id) => Object.values(corpus.editions).some((each) => [...each.marks.values()].some((row) => row.comparison_ids.includes(id))),
  });
  // What the pane last said to a screen reader; null until the page has settled (Pane.tsx).
  const said = useRef<string | null>(null);

  return (
    <div className="read" data-contents={contents ? "open" : undefined} data-alone={alone ? "" : undefined}>
      {spot && <style>{`.essay .s:not([data-topics~="${spot}"], [data-pin], [data-follow]) { color: var(--ink-3); background: none; } .essay .rail i:not([data-tone="${spot}"]), .ribbon i:not([data-tone="${spot}"]) { opacity: 0.22; }`}</style>}
      <Contents edition={edition} subject={subject} spot={spot} onSpot={setSpot} onTopic={stepTopic} open={contents} onOpen={openContents} onClose={closeContents} />
      {skips && !alone && createPortal(
        <a className="skip-link" href="#notes" onClick={(event) => {
          event.preventDefault();
          enterNotes();
        }}>{SKIP_NOTES}</a>,
        skips,
      )}
      <div className="read__column" ref={column}>
        <LostLine kind={lost} />
        {/* Where the contents are a drawer: the part and topic of the sentence in hand, which opens it.
            It is a row of the site's top bar, so the essay scrolls beneath the bar alone. */}
        {bar && createPortal(
          <div className="read__where">
            <Where edition={edition} subject={subject} spot={spot} expanded={contents} controls="contents-list" onPress={openContents} />
          </div>,
          bar,
        )}
        <Essay edition={edition} otherName={corpus.short(other)} onPick={onPick} onAsk={onAsk} />
      </div>
      {asked && edition.marks.has(asked.sentence) && (
        <SentenceAsk edition={edition} sentence={asked.sentence} at={asked.at} onClose={closeAsk}
          onOpen={(view, ask) => {
            setLoose(null);
            navigate({ view: "read", edition: route.edition, sentence: asked.sentence, pane: view, ask });
            if (focusByKeys()) enterNotes(asked.sentence);
          }} />
      )}
      {alone && !small && (
        <button type="button" className="pane-open" onClick={() => {
          setAlone(false);
          if (focusByKeys()) enterNotes();
        }}>{READING.open}</button>
      )}
      {!alone && <Pane
        said={said}
        onClose={() => closeNotes()}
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
        onSentence={(id) => select(id, route.pane)}
        onClaim={setClaim}
        onPlaces={onPlaces}
      />}
      {/* After the notes, so Tab and a screen reader come to the notes straight after the essay. */}
      <div className="read__sources">
        <Suspense fallback={null}>
          <EssaySources edition={route.edition} />
        </Suspense>
      </div>
    </div>
  );
}
