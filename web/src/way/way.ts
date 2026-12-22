// The way back. Every link followed inside the site leaves one button in the top bar, "Back to <the
// place>", that returns to exactly where the link was pressed: the same page, at the same height.
//
// Each history entry carries, in history.state:
//   wayKey  its own number: it has been seen here, so it is not a new entry
//   way     the place to go back to and how many entries back it is; null when it was not reached by a link
//   wayY    how far down the page was when the reader last pressed a link in it
//   wayAt   what was pressed there, so that a reader who uses the keyboard goes on from it
// A further choice on the same page (another sentence) makes an entry too. It keeps the way back, one
// step longer, so the button stays until it is used or the reader leaves the page.

//
// On a phone one entry is a page, or one thing open on it (layers.ts), so a link to another place on
// the same page changes the entry in hand. Its way back then holds the address and the height it came from.

import { useSyncExternalStore } from "react";
import { phone } from "../phone";
import { installLayers, overPage } from "./layers";

export interface Way {
  label: string;
  steps: number;
  /** On a phone, after a link within the page: where it was pressed, and the way back there was before. */
  to?: { hash: string; y: number };
  was?: Way | null;
}

interface Place {
  /** The page an address is on, without what is selected in it. */
  page(hash: string): string;
  /** The name of the page on screen, as it follows "Back to". */
  label(hash: string): string;
  /** What was pressed, in words that find it again, and the keyboard put back on it (kept.ts). */
  markOf(link: Element): string;
  takeUp(mark: string, last?: boolean): boolean;
}

/** A pressed link that has made no entry by then went nowhere new. */
const WAIT = 1500;
const stateNow = () => (window.history.state ?? {}) as Record<string, unknown> & { wayKey?: number; way?: Way | null; wayY?: number; wayAt?: string; layers?: string };

/** What an entry keeps when its address is replaced. */
export function wayState(): { wayKey?: number; way?: Way | null; wayY?: number; wayAt?: string; layers?: string } | null {
  const { wayKey, way, wayY, wayAt, layers } = stateNow();
  return wayKey ? { wayKey, way, wayY, wayAt, ...(layers ? { layers } : {}) } : null;
}

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
let goTo: (way: Way) => void = () => undefined;

/** Go back to where the link was pressed. */
export const goBack = (way: Way): void => (way.to ? goTo(way) : window.history.go(-way.steps));

export function installWay(place: Place): void {
  let last = window.location.hash;
  let held: Way | null = stateNow().way ?? null;
  let pressed: { label: string; hash: string; at: number } | null = null;
  let stop: (() => void) | null = null;

  // Counted from the clock, so an entry keeps a number of its own over a reload.
  let made = Date.now();
  const stamp = (more: object) => window.history.replaceState({ ...stateNow(), ...more }, "");
  if (!stateNow().wayKey) stamp({ wayKey: (made += 1), way: null });
  let lastKey = stateNow().wayKey;
  installLayers(place.page, () => held, () => {
    held = stateNow().way ?? null;
    tell();
  });

  document.addEventListener("click", (event) => {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    // On a phone a button that goes on to another page (a claim's place in the essay, a search result) leaves a way back as a link does.
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(phone() ? "a[href^='#/'], button" : "a[href^='#/']") : null;
    if (!link || (link.target && link.target !== "_self")) return;
    stamp({ wayY: window.scrollY, wayAt: place.markOf(link) });
    const hash = window.location.hash;
    pressed = { label: place.label(hash), hash, at: performance.now() };
  }, true);

  /** Put the page back at the height it was left at, once enough of it is drawn again. */
  const restore = (y: number, at?: string) => {
    stop?.();
    const until = performance.now() + 2500;
    let still = 0;
    let frame = 0;
    const off = () => {
      cancelAnimationFrame(frame);
      for (const kind of ["wheel", "touchstart", "keydown", "pointerdown"]) window.removeEventListener(kind, off, true);
      stop = null;
    };
    for (const kind of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(kind, off, { capture: true, passive: true });
    const step = () => {
      if (Math.abs(window.scrollY - y) > 1) {
        still = 0;
        window.scrollTo({ top: y, behavior: "instant" });
      } else still += 1;
      if (at && still > 3 && place.takeUp(at)) at = undefined;
      if (still > 45 || performance.now() > until) {
        if (at) place.takeUp(at, true);
        return off();
      }
      frame = requestAnimationFrame(step);
    };
    stop = off;
    frame = requestAnimationFrame(step);
  };

  const arrive = (event: Event) => {
    const hash = window.location.hash;
    const state = stateNow();
    // Two entries can have one address: an event opened, then closed, is again the page it was opened from.
    if (hash === last && state.wayKey && state.wayKey === lastKey) return;
    const from = last;
    last = hash;
    if (!state.wayKey) {
      const link = pressed && pressed.hash === from && performance.now() - pressed.at < WAIT ? pressed : null;
      const same = place.page(from) === place.page(hash);
      stamp({ wayKey: (made += 1), way: link ? { label: same ? "" : link.label, steps: 1 } : same && held ? { ...held, steps: held.steps + 1 } : null });
    } else if (event.isTrusted) {
      // Back or Forward. An address the page replaces by itself (router.ts tells of it) is the same
      // place, and the reader may have moved on in it.
      stop?.();
      if (state.wayY !== undefined) restore(state.wayY, state.wayAt);
    }
    pressed = null;
    lastKey = stateNow().wayKey;
    held = stateNow().way ?? null;
    tell();
  };
  window.addEventListener("popstate", arrive);
  window.addEventListener("hashchange", arrive);

  const change = (state: object | null, hash: string) => {
    window.history.replaceState(state, "", hash);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  // After the page's own handlers: they may have dealt with the link themselves.
  document.addEventListener("click", (event) => {
    if (!phone() || event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href^='#/']") : null;
    const to = link?.getAttribute("href");
    const from = window.location.hash;
    if (!link || !to || to === from || (link.target && link.target !== "_self")) return;
    const same = place.page(to) === place.page(from);
    if (!same && !overPage()) return;
    event.preventDefault();
    change(same ? { ...wayState(), way: { label: "", steps: 0, to: { hash: from || "#/", y: window.scrollY }, was: held } } : null, to);
  });
  goTo = (way) => {
    change({ ...wayState(), way: way.was ?? null }, way.to!.hash);
    restore(way.to!.y);
  };
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The way back from the link that led here, or null. */
export function useWay(): Way | null {
  const kept = useSyncExternalStore(subscribe, () => JSON.stringify(stateNow().way ?? null));
  return JSON.parse(kept) as Way | null;
}
