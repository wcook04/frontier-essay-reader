// Back on a phone. One rule everywhere: Back closes what was opened last, then goes to the page
// before, and only then leaves the site.
//
// Whatever can be open on a page (a sentence's notes, a question, an event, a claim, the menu, a
// sheet) says so with `useLayer`. While it is open, one more entry stands in the browser's history, at
// the same address, so Back has something to take away; when the reader closes it by its own Close, that
// entry is taken away too. An entry's `layers` has one letter for each thing open when it was made:
//   s  it stays with the page, and is there again when the reader comes back to it
//   m  it lies over the page (a menu, a sheet) and goes when the reader goes on to another page
// On a desktop none of this runs: every choice there has an entry of its own (router.ts, way.ts).

import { useLayoutEffect, useRef } from "react";
import { phone } from "../phone";
import type { Way } from "./way";

interface Layer {
  close(): void;
  modal: boolean;
  /** The guided tour: what it opens and closes on the pages beneath is its own business. */
  solo: boolean;
}

/** What the history must do for the things now open to match the entry in hand. */
export function plan(want: string, have: string): { push: string[] } | { back: number } | { rename: string } | null {
  if (want === have) return null;
  if (want.length > have.length) return { push: Array.from({ length: want.length - have.length }, (_, i) => want.slice(0, have.length + i + 1)) };
  if (want.length < have.length) return { back: have.length - want.length };
  return { rename: want };
}

/** A way back seen from `by` entries further on (or, below nought, nearer). */
export const further = (way: Way | null | undefined, by: number): Way | null =>
  way ? { ...way, steps: way.steps + by, ...(way.was ? { was: further(way.was, by) } : {}) } : null;

let open: Layer[] = [];
/** An entry this file is taking away: what the entry under it is to be, once the browser is on it. */
let leaving: { hash: string; way?: Way | null } | null = null;
/** Just come to an entry with things open that the page may not have drawn yet: wait until then. */
let arriving = 0;
/** The entry the guided tour runs in; null when it is not running. */
let frozen: string | null = null;
let timer = 0;
let pageOf: (hash: string) => string = (hash) => hash;
let told: () => void = () => undefined;

const WAIT = 3000;
const state = () => (window.history.state ?? {}) as Record<string, unknown> & { layers?: string; way?: Way | null };
const have = () => state().layers ?? "";

function settle(): void {
  if (!phone() || leaving) return;
  // The tour moves from page to page in one entry of its own, and puts everything back itself.
  const touring = open.some((each) => each.solo);
  if (touring && frozen !== null) return;
  if (frozen !== null) {
    frozen = null;
    leaving = { hash: window.location.hash };
    return window.history.go(-1);
  }
  if (touring) frozen = `${have()}m`;
  const want = frozen ?? open.map((each) => (each.modal ? "m" : "s")).join("");
  if (want.length < have().length && performance.now() < arriving) return later(arriving - performance.now() + 20);
  arriving = 0;
  const next = plan(want, have());
  if (!next) return;
  if ("push" in next) {
    // The height is kept with the entry underneath, for a page left from a menu.
    window.history.replaceState({ ...state(), wayY: window.scrollY }, "");
    // The tour turns pushes into replacements while it runs (tour/Tour.tsx). These must be real ones.
    for (const layers of next.push) History.prototype.pushState.call(window.history, { ...state(), layers, way: further(state().way, 1) }, "");
    told();
  } else if ("back" in next) {
    leaving = { hash: window.location.hash, way: further(state().way, -next.back) };
    window.history.go(-next.back);
  } else window.history.replaceState({ ...state(), layers: next.rename }, "");
}
function later(ms = 0): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(settle, ms);
}

/** A sheet or a menu is on top: going on to another page takes its entry's place. */
export const overPage = (): boolean => phone() && have().endsWith("m");

/** Called by installWay before it listens itself, since this settles which address it will see. */
export function installLayers(page: (hash: string) => string, wayNow: () => Way | null, tell: () => void): void {
  told = tell;
  pageOf = page;
  let last = window.location.hash;
  if (phone() && have()) arriving = performance.now() + WAIT;
  later();
  window.addEventListener("popstate", (event) => {
    if (leaving) {
      const { hash, way } = leaving;
      leaving = null;
      window.history.replaceState(way === undefined ? state() : { ...state(), way }, "", hash || window.location.href);
      event.stopImmediatePropagation();
      told();
      return later();
    }
    if (!event.isTrusted || !phone()) return;
    const was = last;
    last = window.location.hash;
    // An address typed or pasted over this one makes an entry that nothing here has numbered: it is not Back.
    if (!state().wayKey) return later();
    const left = have().length;
    if (page(was) !== page(last)) {
      open = open.filter((each) => each.modal);
      if (left) arriving = performance.now() + WAIT;
      return later();
    }
    const shut = frozen !== null && left < frozen.length ? open.filter((each) => each.solo) : open.slice(left);
    open = open.filter((each) => !shut.includes(each));
    frozen = null;
    if (left > open.length) arriving = performance.now() + WAIT;
    if (!shut.length) return later();
    // The page as it stands, with one thing fewer: the address and the way back are those on screen.
    window.history.replaceState({ ...state(), way: further(wayNow(), -shut.length) }, "", was || window.location.href);
    for (const each of shut.reverse()) each.close();
    told();
    later();
  });
  window.addEventListener("hashchange", () => (last = window.location.hash));
}

/**
 * Something on the page is open (or `count` things, one inside the other): Back closes it, by calling
 * `close`, once for each.
 */
export function useLayer(count: number | boolean, close: () => void, kind: { modal?: boolean; solo?: boolean } = {}): void {
  const latest = useRef(close);
  latest.current = close;
  const mine = useRef<Layer[]>([]);
  const n = Number(count);
  const { modal = false, solo = false } = kind;
  // What is open on one page is not open on the next, though the same component draws both essays.
  const page = modal ? "" : pageOf(typeof window === "undefined" ? "" : window.location.hash);
  const at = useRef(page);
  useLayoutEffect(() => {
    if (at.current !== page) {
      open = open.filter((each) => !mine.current.includes(each));
      at.current = page;
    }
    mine.current = mine.current.filter((each) => open.includes(each));
    while (mine.current.length < n) {
      const layer: Layer = { modal, solo, close: () => latest.current() };
      mine.current.push(layer);
      open.push(layer);
    }
    while (mine.current.length > n) {
      const gone = mine.current.pop();
      open = open.filter((each) => each !== gone);
    }
    // The tour changes the page at once: its entry has to be there first.
    if (solo && n) settle();
    else later();
  }, [n, modal, solo, page]);
  useLayoutEffect(() => () => {
    open = open.filter((each) => !mine.current.includes(each));
    mine.current = [];
    later();
  }, []);
}
