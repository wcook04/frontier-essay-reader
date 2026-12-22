// The guided tour. Each step is a small card beside the thing it describes, with that thing ringed
// in amber and the rest of the page dimmed. Between steps the card fades out where it is, the page
// is opened and scrolled so the next thing is in view, then the ring glides and resizes from the
// last thing to the next and the card comes back beside it. A step whose thing is not on this
// screen is passed over.
//
// It plays by itself and a click anywhere goes on. It is modal: focus stays in the card, the arrow
// keys and Enter move through it, Escape closes it. Closing returns to the address, the history
// entry and the scroll position the reader started from. With reduced motion everything cuts.
//
// A step can light more than its own thing (`also`), join two lit things with a line (`link`), and
// show what its thing does (`demo`): a drawn pointer goes to a control and presses it, on the real
// page, so the reader sees the result. While a step moves to another page the dimming closes over
// the page, so the next one is never seen loading in (preload.ts fetches every page beforehand).

import { CLOSE_CARD } from "../ask/AskCard";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCorpus } from "../corpus";
import { useRoute } from "../router";
import { barFoot } from "../bar";
import { tour } from "../tourState";
import { TOUR } from "../words";
import { firstStep, keyAction, lineCrosses, linkPath, overlap, pickTarget, placeCard, stepFrom, type Box } from "./logic";
import { warmTour } from "./preload";
import { phone, touch } from "../phone";
import { useLayer } from "../way/layers";
import { PHONE_STEPS, STEPS, TOUCH_STEPS } from "./steps";
import "./tour.css";


/** The button the tour was started from, where the first glide begins and focus returns. */
const helpOpener = () => document.querySelector<HTMLElement>(".topbar__tour");

const NARROW = "(max-width: 37.5em)";
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const narrow = () => window.matchMedia(NARROW).matches;
/** Whether there is a pointer that can rest on a thing without pressing it: a mouse, not a finger. */
const hovers = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches && !narrow();

/** Change the address without adding to the history: a tour should not fill the Back button. */
/**
 * The address `was` with the pane's tab of `wanted`: the tab a step asks for, without moving the
 * essay to another sentence. A claim is kept only with the graph, where it belongs.
 */
function withTab(was: string, wanted: string): string {
  const [path, query = ""] = was.split("?");
  const params = new URLSearchParams(query);
  const tab = new URLSearchParams(wanted.split("?")[1] ?? "").get("v");
  if (tab === params.get("v") && (tab === "graph" || !params.has("c"))) return was;
  if (tab) params.set("v", tab);
  else params.delete("v");
  if (tab !== "graph") params.delete("c");
  const rest = params.toString();
  return path + (rest ? `?${rest}` : "");
}

function go(hash: string) {
  if (hash === window.location.hash) return;
  window.history.replaceState(null, "", hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

const topEdge = barFoot;
const drawn = (el: HTMLElement) => {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};
/** The space a step's thing should sit in: under the bar, and above the sheet on a narrow window. */
const room = (sheet: number) => ({ top: topEdge() + 8, bottom: window.innerHeight - sheet - 8 });
const inRoom = (el: HTMLElement, sheet = 0) => {
  const rect = el.getBoundingClientRect();
  const { top, bottom } = room(sheet);
  // A thing taller than the room is in view when its top is.
  return rect.top >= top && (rect.bottom <= bottom || (rect.height > bottom - top && rect.top < top + 80));
};
/** In the window, and not under something else of the page (the notes sheet on a phone covers the text). */
const onScreen = (el: HTMLElement) => {
  const rect = el.getBoundingClientRect();
  if (!(rect.bottom > topEdge() && rect.top < window.innerHeight)) return false;
  const x = Math.max(0, Math.min(window.innerWidth - 1, rect.left + rect.width / 2));
  const y = Math.max(topEdge() + 1, Math.min(window.innerHeight - 1, rect.top + rect.height / 2));
  const top = document.elementsFromPoint(x, y).find((each) => !each.closest(".tour, .tour-dim, .tour-ring, .tour-cursor"));
  return !top || el.contains(top) || top.contains(el);
};
const find = (selectors: readonly string[]) =>
  pickTarget(selectors, (selector) => [...document.querySelectorAll<HTMLElement>(selector)], drawn, onScreen);
const asBox = (rect: DOMRect): Box => ({ left: rect.left, top: rect.top, width: rect.width, height: rect.height });
const same = (a: Box | null, b: Box | null) => !!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;

/** Bring a thing into the room, smoothly unless the reader asked for less motion. */
function bringIntoView(el: HTMLElement, sheet: number, instant = false) {
  const tall = el.getBoundingClientRect().height > room(sheet).bottom - room(sheet).top;
  const keep = { top: el.style.scrollMarginTop, bottom: el.style.scrollMarginBottom };
  el.style.scrollMarginTop = `${Math.round(topEdge() + 16)}px`;
  el.style.scrollMarginBottom = `${Math.round(sheet + 16)}px`;
  el.scrollIntoView({ behavior: still() || instant ? "instant" : "smooth", block: tall || sheet ? "start" : "center", inline: "nearest" });
  el.style.scrollMarginTop = keep.top;
  el.style.scrollMarginBottom = keep.bottom;
}

interface Began {
  hash: string;
  state: unknown;
  y: number;
}

/** Put the reader back where the tour found them: the address, its history entry, the scroll, and focus on Help. */
function restore(began: Began) {
  if (window.location.hash !== began.hash) {
    window.history.replaceState(began.state, "", began.hash || "#/");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else window.history.replaceState(began.state, "", began.hash || "#/");
  const focus = () => helpOpener()?.focus({ preventScroll: true });
  focus();
  // The page draws after the address changes, loads its parts, and may bring itself to a place of its
  // own. Hold the scroll where the reader was until it has needed no correction for half a second
  // (at most three seconds). A scroll, key or press of the reader's own ends this at once.
  const t0 = performance.now();
  let fixed = t0;
  let stop = false;
  const mine = () => (stop = true);
  // The page moves focus to its heading when it arrives; on this return it is the Help button's.
  const keep = (event: FocusEvent) => {
    const opener = helpOpener();
    if (!stop && opener && event.target !== opener) focus();
  };
  const opts = { capture: true, passive: true } as const;
  // The reader's own scroll, key or press also ends the hold on focus, for as long as it lasts: a
  // tour started again at once must not have its card's focus pulled back to the Help button.
  document.addEventListener("focusin", keep);
  window.addEventListener("wheel", mine, opts);
  window.addEventListener("touchstart", mine, opts);
  window.addEventListener("keydown", mine, opts);
  window.addEventListener("pointerdown", mine, opts);
  window.setTimeout(() => {
    document.removeEventListener("focusin", keep);
    window.removeEventListener("wheel", mine, opts);
    window.removeEventListener("touchstart", mine, opts);
    window.removeEventListener("keydown", mine, opts);
    window.removeEventListener("pointerdown", mine, opts);
  }, 3200);
  const done = () => {
    if (!stop) focus();
  };
  const hold = () => {
    if (stop) return done();
    const now = performance.now();
    if (Math.abs(window.scrollY - began.y) > 1) {
      window.scrollTo({ top: began.y, behavior: "instant" as ScrollBehavior });
      fixed = now;
    }
    if (now - t0 < 3000 && now - fixed < 500) requestAnimationFrame(hold);
    else done();
  };
  requestAnimationFrame(hold);
}

/** The ring's box: six pixels round its thing, kept two pixels inside the window so all of it shows. */
function ring(box: Box, floor = 2) {
  const left = Math.max(2, box.left - 6);
  const top = Math.max(floor, box.top - 6);
  const right = Math.min(window.innerWidth - 2, box.left + box.width + 6);
  const bottom = Math.min(window.innerHeight - 2, box.top + box.height + 6);
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** What the stage is lighting now: read every frame by the loop that draws the dimming, the rings and the line. */
interface Lit {
  el: HTMLElement | null;
  /** No thing for this step: only the dimming. */
  none: boolean;
  also: readonly (readonly string[])[];
  link: boolean;
  words: string;
  /** Between two pages: no holes, so the page is not seen changing under the dimming. */
  shut: boolean;
  /** The tour is closing: the hole opens out to the whole window, and the page is back. */
  wide: boolean;
  /** The rings glide to their things until this time, then keep to them exactly. */
  glideUntil: number;
}

const hole = (box: Box) => {
  const r = Math.min(10, box.width / 2, box.height / 2);
  const { left: x, top: y, width: w, height: h } = box;
  return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
};
const round = (box: Box): Box => ({ left: Math.round(box.left), top: Math.round(box.top), width: Math.round(box.width), height: Math.round(box.height) });

/** Where the reader clicked to go on: a ring opens there at once, so the click is seen to have landed. */
function ripple(x: number, y: number) {
  if (still() || (!x && !y)) return;
  const mark = document.createElement("div");
  mark.className = "tour-click";
  mark.style.left = `${Math.round(x)}px`;
  mark.style.top = `${Math.round(y)}px`;
  document.body.append(mark);
  window.setTimeout(() => mark.remove(), 520);
}

/** Presses made by a demo: a link among them changes the address without adding to the history. */
let demoPress = false;

export function Tour() {
  const route = useRoute();
  const latest = useRef(route);
  latest.current = route;
  const { manifest } = useCorpus();
  const [steps] = useState(() => (phone() ? PHONE_STEPS : touch() ? TOUCH_STEPS : STEPS));
  const [began] = useState<Began>(() => {
    return { hash: window.location.hash, state: window.history.state as unknown, y: window.scrollY };
  });
  // A step whose thing is not on this screen is passed over, never shown ringing nothing. So is one
  // about resting a pointer on a thing, where the reader has only a finger.
  const [skip] = useState(() => new Set<string>(hovers() ? [] : steps.filter((each) => each.hover).map((each) => each.id)));
  const way = useRef<1 | -1>(1);
  const [n, setN] = useState(() => firstStep(steps, (step) => skip.has(step.id)) ?? 0);
  // The ring starts on the Help button, so the first glide comes from where the reader clicked.
  const [box, setBox] = useState<Box | null>(() => {
    const opener = helpOpener();
    return opener && drawn(opener) ? asBox(opener.getBoundingClientRect()) : null;
  });
  // The step whose thing has been found (or given up on); until then the card is out of sight.
  const [found, setFound] = useState(-1);
  const [missing, setMissing] = useState(false);
  const [travel, setTravel] = useState(false);
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(0);
  // Down while the tour goes from one page to another: the dimming closes over the page, the page
  // changes and settles unseen, and the dimming opens again on the next thing.
  const [curtain, setCurtain] = useState(false);
  useEffect(() => warmTour(manifest), [manifest]);
  const [sheet, setSheet] = useState(narrow);
  const card = useRef<HTMLDivElement>(null);
  const placedFor = useRef(-1);
  /** The box of the thing the card was last placed beside, and the step it was that step's own thing for. */
  const stoodBy = useRef<Box | null>(null);
  const stoodFor = useRef(-1);
  const step = steps[n];
  const ended = useRef(false);
  const lit = useRef<Lit>({ el: helpOpener(), none: false, also: [], link: false, words: "", shut: false, wide: false, glideUntil: 0 });
  const edgeLabel = useRef<HTMLDivElement>(null);
  const dim = useRef<SVGPathElement>(null);
  const veil = useRef<SVGPathElement>(null);
  const light = useRef<SVGRadialGradientElement>(null);
  const edge = useRef<SVGGElement>(null);
  const mainRing = useRef<HTMLDivElement>(null);
  const alsoRings = useRef<(HTMLDivElement | null)[]>([]);
  const cursor = useRef<HTMLDivElement>(null);
  /** The other lit things' boxes as last drawn, so the card is placed clear of them. */
  const alsoBoxes = useRef<Box[]>([]);

  const [leaving, setLeaving] = useState(false);
  // The tour plays by itself: each step stays for its demo and a moment more, then the next comes.
  // Going on or back by hand, or asking for less motion, hands the pace to the reader.
  const [auto, setAuto] = useState(() => !still());
  const end = () => {
    if (ended.current) return;
    ended.current = true;
    const close = () => {
      tour.end();
      restore(began);
    };
    if (still()) return close();
    // The lit hole opens out to the whole window as the dimming lifts, then the reader is back where they began.
    lit.current = { ...lit.current, wide: true, shut: false };
    setLeaving(true);
    window.setTimeout(close, 300);
  };
  // Back on a phone closes the tour, and leaves the page as the tour found it.
  useLayer(true, () => {
    if (ended.current) return;
    ended.current = true;
    tour.end();
    restore(began);
  }, { modal: true, solo: true });
  /** When the tour last went on by itself. */
  const wentOn = useRef(-Infinity);
  /** A press of the reader's. One made as the tour goes on by itself asks for that same step, so it moves nothing more. */
  const press = (by: 1 | -1) => {
    setAuto(false);
    if (by === 1 && performance.now() - wentOn.current < 900) return;
    move(by);
  };
  const move = (by: 1 | -1) => {
    way.current = by;
    const next = stepFrom(steps, n, by, (each) => skip.has(each.id));
    if (next === null) {
      if (by === 1) end();
      return;
    }
    setN(next);
  };

  useEffect(() => {
    const media = window.matchMedia(NARROW);
    const change = () => setSheet(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  // Open the step's page, find its thing, bring it into view, wait for the page to stop moving, then
  // move the ring there and show the card. After that the ring keeps to its thing as the page scrolls.
  useEffect(() => {
    setReady(false);
    lit.current = { ...lit.current, also: [], link: false, words: "" };
    // After a change of page, give the new page a moment to replace the old one before looking, so the
    // old page's copy of a thing (both Summary and More detail have a pane) is never the one ringed.
    const was = window.location.hash;
    const wanted = step.at(latest.current);
    // Already at that passage or page, with only the notes' own state different (a tab a demo opened):
    // stay as it is. Changing the address would make the page bring its passage back to the reading
    // line, against the scroll this step is about to make.
    // A step can ask for one of the pane's tabs (the graph): only the tab changes then.
    // A step on the map names its address in full: which claim is selected is the step's subject.
    const next = !step.exact && wanted.split("?")[0] === was.split("?")[0] ? withTab(was, wanted) : wanted;
    const page = (hash: string) => hash.replace(/^#\/?/, "").split(/[/?]/)[0];
    // Another page: close the dimming first, change the page under it, and scroll there at once.
    const paging = next !== was && page(next) !== page(was || "#/") && !still();
    let wait = next === was ? 0 : 3;
    let pageTimer = 0;
    if (paging) {
      lit.current = { ...lit.current, shut: true };
      setCurtain(true);
      wait = 4;
      pageTimer = window.setTimeout(() => {
        go(next);
        // The new page starts at its top, not where the last one was scrolled to.
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      }, 150);
    } else go(next);
    const t0 = performance.now();
    const sheetHeight = () => (narrow() ? (card.current?.offsetHeight ?? 0) : 0);
    let el: HTMLElement | null = null;
    let phase: "seek" | "settle" | "landed" = "seek";
    let covered = paging;
    /** The other lit things that were off the screen when the step's own thing was found. */
    let sought: HTMLElement[] = [];
    let again = 0;
    let last: Box | null = null;
    let steady = 0;
    let frame = 0;
    let gone = false;
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms));
    const land = (to: Box | null) => {
      phase = "landed";
      gone = !to;
      setMissing(!to);
      // With nothing to ring, the ring shrinks to a point in the middle of the window and only the dimming stays.
      setBox(to ?? { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0, height: 0 });
      setCurtain(false);
      lit.current = { shut: false, wide: false, el: to ? el : null, none: !to, also: step.also ?? [], link: !!step.link, words: step.linkWords ?? "", glideUntil: still() ? 0 : performance.now() + 760 };
      setFound(n);
      setTravel(true);
      // The other things the step lights are brought on screen too (a chart for the charts switch),
      // and the card waits for that scroll so it is placed clear of them.
      const others: HTMLElement[] = [];
      for (const selectors of to ? (step.also ?? []) : []) {
        const other = find(selectors);
        if (!other) continue;
        others.push(other);
      }
      const began = performance.now();
      let before = "";
      const show = () => {
        const now = others.map((other) => Math.round(other.getBoundingClientRect().top)).join();
        if ((now === before && others.every(onScreen)) || performance.now() - began > 1500 || still()) {
          setReady(true);
          // Placed once more a moment later, in case one of them was still on its way.
          later(() => setTick((was) => was + 1), 450);
        }
        else {
          before = now;
          later(show, 90);
        }
      };
      if (others.length) later(show, 60);
      else later(() => setReady(true), 50);
      later(() => setTravel(false), 780);
      // The page may move itself a moment after it opens (bringing a selected passage to the reading
      // line). If that has carried the thing out of view, bring it back once.
      if (to) later(() => el && el.isConnected && !inRoom(el, sheetHeight()) && bringIntoView(el, sheetHeight()), 900);
    };
    // Each frame while settling: the thing's box, until it has held still for four frames (or a second).
    const settle = (startedAt: number) => {
      if (!el || !el.isConnected) {
        phase = "seek";
        return;
      }
      const now = asBox(el.getBoundingClientRect());
      steady = same(now, last) ? steady + 1 : 0;
      last = now;
      if (steady >= 3 || performance.now() - startedAt > 1100) {
        // The page may have taken the scroll back for itself (it brings a newly selected passage to
        // the reading line): put the far thing on screen again, a few times at most, then land.
        const lost = sought.filter((other) => other.isConnected && !onScreen(other));
        if (lost.length && again < 4) {
          again += 1;
          for (const other of lost) bringIntoView(other, sheetHeight(), true);
          steady = 0;
          frame = requestAnimationFrame(() => settle(performance.now()));
          return;
        }
        land(now);
      }
      else frame = requestAnimationFrame(() => settle(startedAt));
    };
    const seek = () => {
      if (phase === "landed") {
        // Keep to the thing as the page scrolls or redraws; find it again if the page replaced it.
        if (gone) return;
        if (step.follow || !el?.isConnected || !drawn(el)) el = find(step.target) ?? el;
        // A new thing (the sentence a demo selected): the ring glides to it.
        if (el && lit.current.el !== el) lit.current = { ...lit.current, el, glideUntil: still() ? 0 : performance.now() + 620 };
        if (el) {
          const now = asBox(el.getBoundingClientRect());
          setBox((was) => (same(was, now) ? was : now));
        }
        return;
      }
      if (phase === "settle") return;
      if (wait > 0) {
        wait -= 1;
        return;
      }
      el = find(step.target);
      if (el) {
        phase = "settle";
        const found = el;
        const begin = () => {
          // Under cover the page jumps to its place; in the open it scrolls there.
          for (const other of far) bringIntoView(other, sheetHeight(), true);
          if (!inRoom(found, sheetHeight())) bringIntoView(found, sheetHeight(), covered);
          steady = 0;
          last = null;
          const startedAt = performance.now();
          frame = requestAnimationFrame(() => settle(startedAt));
        };
        // Another lit thing is off the screen (a chart far down the page): close the dimming, jump
        // there, and open on it, so no long scroll is watched.
        const far = (step.also ?? []).flatMap((selectors) => {
          const other = find(selectors);
          return other && !onScreen(other) ? [other] : [];
        });
        sought = far;
        if (far.length && !covered && !still()) {
          covered = true;
          lit.current = { ...lit.current, shut: true };
          setCurtain(true);
          later(begin, 140);
        } else begin();
        return;
      }
      // A second and a half without it: this page does not have it now. Pass over it in the direction of travel.
      if (performance.now() - t0 > 1600) {
        window.clearInterval(timer);
        skip.add(step.id);
        const next = stepFrom(steps, n, way.current, (each) => skip.has(each.id)) ?? stepFrom(steps, n, 1, (each) => skip.has(each.id));
        if (next === null) end();
        else setN(next);
      }
    };
    seek();
    const timer = window.setInterval(seek, 60);
    const onMove = () => phase === "landed" && seek();
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(pageTimer);
      cancelAnimationFrame(frame);
      timers.forEach((each) => window.clearTimeout(each));
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  // The card goes beside the ring, on the first of the step's sides with room. On a narrow window it
  // is a sheet at the foot and the stylesheet places it.
  useLayoutEffect(() => {
    const node = card.current;
    if (!node || !ready) return;
    if (sheet) {
      delete node.dataset.flat;
      // A sheet at the foot of what the reader can see: the visual viewport, which a page wider than a
      // phone's window would otherwise push part of the card out of.
      const seen = window.visualViewport;
      node.style.width = seen ? `${Math.round(seen.width)}px` : "";
      node.style.left = seen ? `${Math.round(seen.offsetLeft)}px` : "";
      node.style.bottom = seen ? "auto" : "";
      // The sheet never covers what it names. Where a lit thing sits at the foot (the Auto select
      // switch), the card stands just above it instead, or failing that at the top of the window. The
      // lit things can still be moving into place, so this is looked at again until the step changes.
      const place = () => {
        const lit = [...(missing || !box ? [] : [ring(box)]), ...(step.also ?? []).flatMap((selectors) => {
          const other = find(selectors);
          return other ? [ring(asBox(other.getBoundingClientRect()))] : [];
        })].filter((each) => each.height > 0);
        const top0 = seen ? seen.offsetTop : 0;
        const foot = top0 + (seen ? seen.height : window.innerHeight);
        const height = node.offsetHeight;
        const clear = (y: number) => y >= top0 && y + height <= foot + 1 && lit.every((each) => y >= each.top + each.height + 8 || y + height <= each.top - 8);
        const highest = Math.min(...lit.map((each) => each.top), foot);
        const under = Math.max(...lit.map((each) => each.top + each.height), 0) + 12;
        const y = [foot - height, highest - height - 12, under, topEdge() + 4, top0].find(clear) ?? foot - height;
        if (Math.abs(parseFloat(node.style.top) - y) < 2 && node.dataset.side?.startsWith("sheet")) return;
        node.style.top = `${Math.round(y)}px`;
        node.dataset.side = y === foot - height ? "sheet" : "sheet-up";
      };
      place();
      const again = window.setInterval(place, 250);
      return () => window.clearInterval(again);
    }
    const view = { width: window.innerWidth, height: window.innerHeight, top: topEdge() };
    // Clear of the other lit things as they will be: found now, since the loop draws them a frame later.
    const others = (step.also ?? []).flatMap((selectors) => {
      const other = find(selectors);
      return other ? [ring(asBox(other.getBoundingClientRect()), view.top)] : [];
    });
    const subject = missing || !box ? null : ring(box);
    // What a card inside its thing must leave in view, as drawn now (a copy kept out of sight for measuring is not).
    const kept = (step.clearOf ?? []).flatMap((selector) =>
      [...document.querySelectorAll<HTMLElement>(selector)]
        .filter((each) => drawn(each) && getComputedStyle(each).visibility !== "hidden")
        .map((each) => asBox(each.getBoundingClientRect())),
    );
    // Where the step's thing moves about, the card stays where it first stood while nothing lit is
    // under it there. Its pointer is for the thing it stood beside, so it goes once that has moved.
    if (step.steady && stoodFor.current === n) {
      const now = asBox(node.getBoundingClientRect());
      // A card inside its thing is over what is drawn there, not over the thing as a whole.
      const within = !!subject && subject.left <= now.left && subject.top <= now.top && now.left + now.width <= subject.left + subject.width && now.top + now.height <= subject.top + subject.height;
      const lit = within ? kept : subject ? [subject] : [];
      if (![...lit, ...others].some((each) => overlap(now, each))) {
        if (!same(subject, stoodBy.current) && node.dataset.side !== "over") node.dataset.side = "apart";
        return;
      }
    }
    stoodBy.current = subject;
    // Until the step's own thing is found, the box in hand is still the last step's: no place to keep.
    if (found === n) stoodFor.current = n;
    node.style.width = "";
    node.style.bottom = "";
    delete node.dataset.flat;
    let placed = placeCard(subject, { width: node.offsetWidth, height: node.offsetHeight }, view, step.sides, others, kept);
    if (!placed.clear) {
      // It would cover another lit thing: a narrower card may fit beside it (the contents column is narrow).
      node.style.width = "19rem";
      const slim = placeCard(subject, { width: node.offsetWidth, height: node.offsetHeight }, view, step.sides, others, kept);
      if (slim.clear) placed = slim;
      else {
        // Or a wide, flat one, its words and its buttons in one row, in a gap between the rows of a map.
        node.style.width = "";
        node.dataset.flat = "";
        const flat = kept.length ? placeCard(subject, { width: node.offsetWidth, height: node.offsetHeight }, view, step.sides, others, kept) : null;
        if (flat?.clear) placed = flat;
        else delete node.dataset.flat;
      }
    }
    // A new step's card opens in its place; only within a step does it glide to a better one.
    const fresh = placedFor.current !== n;
    placedFor.current = n;
    if (fresh) node.dataset.jump = "";
    node.style.left = `${placed.left}px`;
    node.style.top = `${placed.top}px`;
    if (fresh) {
      void node.offsetWidth;
      delete node.dataset.jump;
    }
    node.style.setProperty("--caret", `${placed.caret}px`);
    node.dataset.side = placed.side;
  }, [box, n, ready, found, sheet, missing, step.sides, step.also, step.clearOf, tick]);

  const shown = found === n && ready;
  useEffect(() => {
    if (shown) card.current?.querySelector<HTMLElement>(".tour__next")?.focus({ preventScroll: true });
  }, [n, shown]);

  // The stage: every frame, the dimming with a hole for each lit thing, a ring round each, and the
  // line between two of them. The boxes glide to their things for a moment after a step lands and
  // keep to them exactly after that, through scrolling and the page's own changes.
  useEffect(() => {
    let frame = 0;
    let then = performance.now();
    const drawn0 = lit.current.el;
    let main: Box | null = drawn0 && drawn(drawn0) ? ring(asBox(drawn0.getBoundingClientRect())) : null;
    const also: (Box | null)[] = [];
    let sought: Lit["also"] | null = null;
    let soughtAt = 0;
    let others: (HTMLElement | null)[] = [];
    let wrote = "";
    let wasShut = false;
    const centre = (box: Box): Box => ({ left: box.left + box.width / 2, top: box.top + box.height / 2, width: 0, height: 0 });
    // Closing over a page change is quick and has no bounce: the hole must be shut before the page changes.
    const close = (box: Box | null, dt: number): Box | null => {
      if (!box) return null;
      const f = dt > 0 ? 1 - Math.exp(-dt * 30) : 1;
      const to = centre(box);
      return { left: box.left + (to.left - box.left) * f, top: box.top + (to.top - box.top) * f, width: box.width * (1 - f), height: box.height * (1 - f) };
    };
    // Each box is carried to its thing on a spring (a little past, then back), one speed per edge.
    const speeds = new Map<number, [number, number, number, number]>();
    const toward = (slot: number, from: Box | null, to: Box | null, dt: number): Box | null => {
      if (!to || !from || dt <= 0) {
        speeds.delete(slot);
        return to;
      }
      const v = speeds.get(slot) ?? [0, 0, 0, 0];
      const step = (i: number, x: number, target: number) => {
        v[i] += ((target - x) * 230 - v[i] * 23) * dt;
        return x + v[i] * dt;
      };
      speeds.set(slot, v);
      return { left: step(0, from.left, to.left), top: step(1, from.top, to.top), width: Math.max(0, step(2, from.width, to.width)), height: Math.max(0, step(3, from.height, to.height)) };
    };
    const put = (node: HTMLElement | null | undefined, box: Box | null) => {
      if (!node) return;
      node.hidden = !box;
      if (!box) return;
      node.style.left = `${box.left}px`;
      node.style.top = `${box.top}px`;
      node.style.width = `${box.width}px`;
      node.style.height = `${box.height}px`;
    };
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const state = lit.current;
      const dt = Math.min(0.032, (now - then) / 1000);
      const k = now < state.glideUntil || state.wide ? dt : 0;
      // The frame the dimming opens again after a page change: each hole opens out from its own middle.
      const reopen = wasShut && !state.shut;
      wasShut = state.shut;
      then = now;
      const width = window.innerWidth;
      const height = window.innerHeight;
      const floor = topEdge() + 2;
      if (state.wide) main = toward(0, main ?? { left: width / 2, top: height / 2, width: 0, height: 0 }, { left: -60, top: -60, width: width + 120, height: height + 120 }, k);
      else if (state.shut) main = close(main, dt);
      else if (state.none) main = null;
      else if (state.el?.isConnected && drawn(state.el)) {
        const want = ring(asBox(state.el.getBoundingClientRect()));
        main = toward(0, reopen || !main ? centre(want) : main, want, k);
      }
      // The other lit things are looked up a few times a second, not every frame, and measured every frame.
      if (state.also !== sought || now - soughtAt > 220 || others.some((each) => each && !each.isConnected)) {
        sought = state.also;
        soughtAt = now;
        others = state.also.map((selectors) => find(selectors));
      }
      const count = Math.max(also.length, state.also.length);
      for (let i = 0; i < count; i += 1) {
        const other = state.also[i] ? others[i] : null;
        let want = other ? ring(asBox(other.getBoundingClientRect()), other.closest(".topbar") ? 2 : floor) : null;
        // Nothing of it in the window, or it is the step's own thing: no second hole.
        if (want && (want.width < 8 || want.height < 8)) want = null;
        if (state.shut) also[i] = close(also[i] ?? null, dt);
        else if (state.wide) also[i] = null;
        else also[i] = toward(i + 1, want && (reopen || !also[i]) ? centre(want) : (also[i] ?? null), want, k);
      }
      also.length = state.also.length;
      alsoBoxes.current = also.flatMap((each) => (each ? [each] : []));
      const least = state.shut ? 6 : 0;
      const holes = [main, ...also].flatMap((each) => (each && each.width > least && each.height > least ? [round(each)] : []));
      // One lit thing inside another is already lit: a second hole there would darken it again.
      const inside = (a: Box, b: Box) => a !== b && a.left >= b.left - 12 && a.top >= b.top - 12 && a.left + a.width <= b.left + b.width + 12 && a.top + a.height <= b.top + b.height + 12;
      const open = holes.filter((each) => !holes.some((other) => inside(each, other) && !(inside(other, each) && holes.indexOf(other) > holes.indexOf(each))));
      const d = `M0 0H${width}V${height}H0Z${open.map(hole).join("")}`;
      // Nothing moved since the last frame: nothing to draw.
      const key = `${d}|${state.link}|${state.words}`;
      if (key === wrote) return;
      wrote = key;
      dim.current?.setAttribute("d", d);
      veil.current?.setAttribute("d", d);
      // The dimming is lightest round the lit thing and deepens away from it, like a lamp held to it.
      const spot = light.current;
      if (spot && main) {
        spot.setAttribute("cx", String(Math.round(main.left + main.width / 2)));
        spot.setAttribute("cy", String(Math.round(main.top + main.height / 2)));
        spot.setAttribute("r", String(Math.round(Math.max(width, height) * 0.62 + Math.max(main.width, main.height) / 2)));
      }
      put(mainRing.current, !state.shut && !state.wide && main && main.width > 0 ? round(main) : null);
      for (let i = 0; i < 2; i += 1) put(alsoRings.current[i], !state.shut && also[i] ? round(also[i] as Box) : null);
      const between = !state.shut && !state.wide && state.link && main && also[0] ? linkPath(round(also[0]), round(main)) : null;
      // A line that would run across another lit thing is left out.
      const line = between && lineCrosses(between.d, also.slice(1).filter((each): each is Box => !!each).map(round)) ? null : between;
      // The line's words, in a bordered label the line runs into and out of, where the run is long enough.
      const words = edgeLabel.current;
      if (words) {
        if (words.textContent !== state.words) words.textContent = state.words;
        const fits = !!line && !!state.words && line.label.room >= words.offsetWidth + 28;
        words.dataset.on = fits ? "" : "no";
        if (fits && line) {
          words.style.left = `${line.label.x}px`;
          words.style.top = `${line.label.y}px`;
        }
      }
      const group = edge.current;
      if (group) {
        group.style.display = line ? "" : "none";
        if (line) {
          group.querySelectorAll("path").forEach((each) => each.setAttribute("d", line.d));
          const [from, to] = [...group.querySelectorAll("circle")];
          from?.setAttribute("cx", String(line.start.x));
          from?.setAttribute("cy", String(line.start.y));
          to?.setAttribute("cx", String(line.end.x));
          to?.setAttribute("cy", String(line.end.y));
        }
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  // While the tour runs, what it opens on the page replaces the address in place: the Back button is
  // left as the reader had it. A link pressed by a demo does the same.
  useEffect(() => {
    const push = window.history.pushState;
    window.history.pushState = function (this: History, state: unknown, unused: string, url?: string | URL | null) {
      window.history.replaceState(state, unused, url);
    };
    const link = (event: MouseEvent) => {
      if (!demoPress || event.defaultPrevented) return;
      const anchor = (event.target as Element | null)?.closest?.('a[href^="#"]');
      if (!anchor) return;
      event.preventDefault();
      go(anchor.getAttribute("href") ?? "#/");
    };
    document.addEventListener("click", link);
    return () => {
      window.history.pushState = push;
      document.removeEventListener("click", link);
    };
  }, []);

  // The demo: once the card is up, a drawn pointer goes to each control in turn and presses it on the
  // real page. When the step ends, the charts switch and (on a page's own tour) the address are put back.
  const showing = found === n && ready;
  useEffect(() => {
    if (!showing || !step.demo?.length) return;
    let live = true;
    const timers: number[] = [];
    const wait = (ms: number) => new Promise<void>((done) => timers.push(window.setTimeout(done, ms)));
    const pointer = cursor.current;
    const quiet = still();
    // A control is pressed near its middle. A thing to read is rested on at its far end, so the
    // pointer leaves its words in view.
    const at = (el: HTMLElement, resting = false) => {
      const rect = el.getBoundingClientRect();
      if (resting) return { x: rect.right - Math.min(rect.width / 4, 12), y: rect.top + rect.height * 0.6 };
      return { x: rect.left + Math.min(rect.width / 2, 150), y: rect.top + Math.min(rect.height / 2, 30) };
    };
    const moveTo = (x: number, y: number) => {
      if (!pointer) return;
      pointer.style.transform = `translateX(${Math.round(x)}px)`;
      const inner = pointer.firstElementChild as HTMLElement | null;
      if (inner) inner.style.transform = `translateY(${Math.round(y)}px)`;
    };
    // What a press lands on flashes once, so the eye is on it when it changes.
    const flash = (el: HTMLElement) => {
      if (quiet) return;
      const rect = el.getBoundingClientRect();
      const mark = document.createElement("div");
      mark.className = "tour-flash";
      mark.style.left = `${Math.round(rect.left - 4)}px`;
      mark.style.top = `${Math.round(rect.top - 4)}px`;
      mark.style.width = `${Math.round(Math.min(rect.width, 420) + 8)}px`;
      mark.style.height = `${Math.round(Math.min(rect.height, 64) + 8)}px`;
      document.body.append(mark);
      timers.push(window.setTimeout(() => mark.remove(), 700));
    };
    // The thing the pointer rests on, told so as a real pointer would tell it: the page shows what
    // resting there shows. Going to another thing, or leaving the step, takes the pointer off it.
    let rested: HTMLElement | null = null;
    const rest = (el: HTMLElement | null) => {
      if (rested === el) return;
      if (rested?.isConnected) rested.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
      rested = el;
      if (!el) return;
      // The map takes a link as pointed at only once the pointer has moved since its last selection.
      const { left, top, width, height } = el.getBoundingClientRect();
      const there = { bubbles: true, clientX: left + width / 2, clientY: top + height / 2 };
      el.dispatchEvent(new PointerEvent("pointermove", there));
      el.dispatchEvent(new PointerEvent("pointerover", there));
    };
    const run = async () => {
      await wait(quiet ? 200 : 300);
      let out = false;
      for (let time = 0; live && time < (step.times ?? 1); time += 1) {
        for (const act of step.demo ?? []) {
          if (!live) return;
          if (act.wait) await wait(quiet ? 0 : act.wait);
          if (!live) return;
          const el = find(act.press ?? act.ask ?? act.point ?? []);
          if (!el) continue;
          // Never press a thing out of sight or under the card: bring it clear first, and let the page settle.
          const over = card.current?.getBoundingClientRect();
          const its = el.getBoundingClientRect();
          const hidden = !!over && its.left < over.right && over.left < its.right && its.top < over.bottom && over.top < its.bottom;
          // A thing to rest on is on a drawing that places itself (the map): the card moves off it, the page is left alone.
          if (act.point && !onScreen(el)) continue;
          if (!act.point && (!onScreen(el) || hidden)) {
            bringIntoView(el, narrow() ? (over?.height ?? 0) : 0);
            await wait(quiet ? 60 : 420);
            if (!live) return;
          }
          if (pointer && !quiet) {
            const to = at(el, !!act.point);
            if (!out) {
              // It comes in from just below and right of where it is going.
              pointer.dataset.jump = "";
              moveTo(to.x + 120, to.y + 90);
              void pointer.offsetWidth;
              delete pointer.dataset.jump;
              pointer.dataset.on = "";
              out = true;
            }
            moveTo(to.x, to.y);
            await wait(520);
            if (!live) return;
            // Keep to the control if the page moved under it.
            if (el.isConnected) {
              const now = at(el, !!act.point);
              moveTo(now.x, now.y);
            }
            if (!act.point) pointer.dataset.press = "";
            await wait(150);
            if (!live) return;
          }
          if (act.point) rest(el.isConnected ? el : null);
          else {
            rest(null);
            if (el.isConnected) {
              flash(el);
              demoPress = true;
              try {
                if (act.ask) {
                  const line = el.getClientRects()[0] ?? el.getBoundingClientRect();
                  el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, ctrlKey: true, clientX: line.left + Math.min(line.width / 2, 160), clientY: line.top + line.height / 2 }));
                } else el.click();
              } finally {
                demoPress = false;
              }
            }
            timers.push(window.setTimeout(() => pointer && delete pointer.dataset.press, 260));
          }
          // What the act lit may sit where the card is: place the card again once the page has moved.
          // Resting on a thing lights another at once (a link's far claim): looked at sooner.
          for (const ms of act.point ? [180, 450, 900] : [450, 900]) timers.push(window.setTimeout(() => live && setTick((was) => was + 1), ms));
          // After its last press the pointer goes, so only the result is left to look at. Resting on a
          // thing it stays, since what it shows lasts only while it is there.
          const lastAct = time === (step.times ?? 1) - 1 && act === step.demo?.[step.demo.length - 1];
          if (lastAct && !act.point) timers.push(window.setTimeout(() => pointer && delete pointer.dataset.on, 520));
          await wait(act.hold ?? 1000);
        }
      }
      if (pointer && !rested) delete pointer.dataset.on;
    };
    void run();
    return () => {
      live = false;
      rest(null);
      timers.forEach((each) => window.clearTimeout(each));
      if (pointer) {
        delete pointer.dataset.on;
        delete pointer.dataset.press;
      }
      document.querySelectorAll(".tour-flash").forEach((each) => each.remove());
      // What the demo opened and the page does not close for itself (a menu) is closed again.
      if (step.demo?.some((act) => act.ask)) window.dispatchEvent(new Event(CLOSE_CARD));
      const open = step.leave && find(step.leave);
      if (open) open.click();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showing, n]);

  // How long a step stays when the tour is playing by itself: its demo, then time to see the result.
  const stay = (() => {
    const demo = (step.demo ?? []).reduce((sum, act) => sum + (act.wait ?? 0) + 670 + (act.hold ?? 1000), 0) * (step.times ?? 1);
    return demo ? 300 + demo + 750 : 2300 + (step.body ? 500 : 0);
  })();
  const lastStep = stepFrom(steps, n, 1, (each) => skip.has(each.id)) === null;
  const playing = auto && showing && !lastStep && !leaving;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      wentOn.current = performance.now();
      move(1);
    }, stay);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, n]);

  // The keys: Escape closes, the arrows and Enter move, Tab stays in the card. The page's own keys
  // wait until the tour is over.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const node = card.current;
      event.stopPropagation();
      if (event.key === "Tab" && node) {
        const stops = [...node.querySelectorAll<HTMLElement>("button:not([disabled])")];
        const at = stops.indexOf(document.activeElement as HTMLElement);
        const next = event.shiftKey ? (at <= 0 ? stops.length - 1 : at - 1) : at === stops.length - 1 ? 0 : at + 1;
        stops[next]?.focus();
        event.preventDefault();
        return;
      }
      // Enter on Back or the close button does what that button says; anywhere else it goes on.
      if (event.key === "Enter" && node?.contains(document.activeElement) && document.activeElement instanceof HTMLButtonElement) return;
      const action = event.key === "Enter" ? "next" : keyAction(event.key);
      if (!action) {
        // Space on a button presses it; other keys are the page's, held back while the tour runs.
        if (!(event.key === " " && document.activeElement instanceof HTMLButtonElement)) event.preventDefault();
        return;
      }
      event.preventDefault();
      if (event.repeat && action !== "close") return;
      if (action === "close") end();
      else press(action === "next" ? 1 : -1);
    };
    // Focus that leaves the card (a click on the dimmed page, a screen reader's jump) comes back to it.
    const back = (event: FocusEvent) => {
      // Once the tour has ended the focus is the Help button's (restore), not the closing card's.
      if (ended.current) return;
      const node = card.current;
      if (node && !node.contains(event.target as Node)) node.querySelector<HTMLElement>(".tour__next")?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", key, true);
    document.addEventListener("focusin", back);
    return () => {
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("focusin", back);
    };
  });

  // A route the reader follows themselves (Back in the browser) ends the tour where they went.
  useEffect(() => {
    const away = () => {
      ended.current = true;
      tour.end();
    };
    window.addEventListener("popstate", away);
    return () => window.removeEventListener("popstate", away);
  }, []);

  const place = steps.slice(0, n + 1).filter((each) => !skip.has(each.id)).length;
  const total = steps.length - skip.size;
  const last = stepFrom(steps, n, 1, (each) => skip.has(each.id)) === null;
  const first = stepFrom(steps, n, -1, (each) => skip.has(each.id)) === null;
  const motion = still() ? "still" : undefined;
  return (
    <>
      {/* The dimming, with a hole for each lit thing, and the line between two of them. A click anywhere on it goes on. */}
      <svg className="tour-dim" aria-hidden="true" data-motion={motion} data-curtain={curtain ? "" : undefined} data-leaving={leaving ? "" : undefined} onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          ripple(event.clientX, event.clientY);
          press(1);
        }}
      >
        <defs>
          <radialGradient ref={light} id="tour-light" gradientUnits="userSpaceOnUse" cx="50%" cy="50%" r="70%">
            <stop offset="0" className="tour-dim__near" />
            <stop offset="0.5" className="tour-dim__mid" />
            <stop offset="1" className="tour-dim__far" />
          </radialGradient>
        </defs>
        {/* Across a page change: the page's own ground colour over the page, with the holes closing in it.
            It lies under the dimming, so the screen keeps its tone and its light while the page changes. */}
        <path ref={veil} className="tour-dim__veil" fillRule="evenodd" />
        <path ref={dim} className="tour-dim__shade" fillRule="evenodd" fill="url(#tour-light)" />
        <g ref={edge} key={found} className="tour-edge" style={{ display: "none" }}>
          <path pathLength={1} />
          {/* A pulse that runs along the line, from the thing chosen to where it opens. */}
          <path className="tour-edge__flow" pathLength={1} />
          <circle r={3.5} />
          <circle r={3.5} />
        </g>
      </svg>
      <div ref={mainRing} className="tour-ring" aria-hidden="true" data-travel={travel ? "" : undefined} data-motion={motion} data-leaving={leaving ? "" : undefined} hidden>
        {/* One pulse each time the ring lands on a new thing. */}
        {!missing && found >= 0 && <span key={found} className="tour-ring__pulse" />}
        {/* A light runs twice round the ring when it lands, then rests. */}
        {!missing && found >= 0 && <span key={`light-${found}`} className="tour-ring__light" />}
      </div>
      {[0, 1].map((each) => (
        <div
          key={each}
          ref={(node) => {
            alsoRings.current[each] = node;
          }}
          className="tour-ring tour-ring--also"
          aria-hidden="true"
          data-motion={motion}
          data-leaving={leaving ? "" : undefined}
          hidden
        />
      ))}
      <div ref={edgeLabel} key={`words-${found}`} className="tour-edge-label" aria-hidden="true" data-on="no" data-motion={motion} data-leaving={leaving ? "" : undefined} />
      <div ref={cursor} className="tour-cursor" aria-hidden="true" data-motion={motion}>
        <span className="tour-cursor__y">
          <span className="tour-cursor__press" />
          <span className="tour-cursor__press tour-cursor__press--late" />
          <svg width="22" height="26" viewBox="0 0 22 26">
            <path d="M2 2v19l5.2-4.6 3.5 8 3-1.3-3.5-7.9H17z" />
          </svg>
        </span>
      </div>
      <div
        ref={card}
        className="tour"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby={step.body ? "tour-body" : undefined}
        tabIndex={-1}
        data-waiting={shown && !leaving ? undefined : ""}
        data-motion={motion}
        onClick={(event) => {
          // Anywhere on the card but its buttons goes on, like the rest of the page.
          if ((event.target as Element).closest("button")) return;
          ripple(event.clientX, event.clientY);
          press(1);
        }}
      >
        <span className="tour__caret" aria-hidden="true" />
        <div className="tour__head">
          <h2 id="tour-title" className="tour__title">
            {step.title}
          </h2>
          <button type="button" className="tour__close" onClick={end} aria-label={TOUR.close} aria-keyshortcuts="Escape">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M3 3l8 8M11 3l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {step.body && (
          <p id="tour-body" className="tour__body">
            {step.body}
          </p>
        )}
        <div className="tour__foot">
          <p className="tour__count visually-hidden">
            {TOUR.count(place, total)}
          </p>
          {/* How far through; the step in hand is a bar that fills with the time left while the tour plays by itself. */}
          <p className="tour__dots" aria-hidden="true">
            {steps.map((each, index) =>
              skip.has(each.id) ? null : (
                <span key={each.id} data-on={index === n ? "" : undefined} data-done={index < n ? "" : undefined}>
                  {index === n && playing && <i key={n} style={{ animationDuration: `${stay}ms` }} />}
                </span>
              ),
            )}
          </p>
          {!first && (
            <button type="button" className="control tour__back" onClick={() => press(-1)}>
              {TOUR.back}
            </button>
          )}
          <button type="button" className="control tour__next" onClick={() => press(1)}>
            {last ? TOUR.done : TOUR.next}
          </button>
        </div>
      </div>
    </>
  );
}
