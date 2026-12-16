// The way back. Every link followed inside the site leaves one button in the top bar, "Back to <the
// place>", that returns to exactly where the link was pressed: the same page, at the same height.
//
// Each history entry carries, in history.state:
//   wayKey  it has been seen here, so it is not a new entry
//   way     the place to go back to and how many entries back it is; null when it was not reached by a link
//   wayY    how far down the page was when the reader last pressed a link in it
// A further choice on the same page (another sentence) makes an entry too. It keeps the way back, one
// step longer, so the button stays until it is used or the reader leaves the page.

import { useSyncExternalStore } from "react";

export interface Way {
  label: string;
  steps: number;
}

interface Place {
  /** The page an address is on, without what is selected in it. */
  page(hash: string): string;
  /** The name of the page on screen, as it follows "Back to". */
  label(hash: string): string;
}

/** A pressed link that has made no entry by then went nowhere new. */
const WAIT = 1500;
const stateNow = () => (window.history.state ?? {}) as Record<string, unknown> & { wayKey?: 1; way?: Way | null; wayY?: number };

/** What an entry keeps when its address is replaced. */
export function wayState(): { wayKey?: 1; way?: Way | null; wayY?: number } | null {
  const { wayKey, way, wayY } = stateNow();
  return wayKey ? { wayKey, way, wayY } : null;
}

const listeners = new Set<() => void>();

export function installWay(place: Place): void {
  let last = window.location.hash;
  let held: Way | null = stateNow().way ?? null;
  let pressed: { label: string; hash: string; at: number } | null = null;
  let stop: (() => void) | null = null;

  const stamp = (more: object) => window.history.replaceState({ ...stateNow(), ...more }, "");
  if (!stateNow().wayKey) stamp({ wayKey: 1, way: null });

  document.addEventListener("click", (event) => {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href^='#']") : null;
    if (!link || (link.target && link.target !== "_self")) return;
    stamp({ wayY: window.scrollY });
    const hash = window.location.hash;
    pressed = { label: place.label(hash), hash, at: performance.now() };
  }, true);

  /** Put the page back at the height it was left at, once enough of it is drawn again. */
  const restore = (y: number) => {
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
      if (still > 45 || performance.now() > until) return off();
      frame = requestAnimationFrame(step);
    };
    stop = off;
    frame = requestAnimationFrame(step);
  };

  const arrive = () => {
    const hash = window.location.hash;
    const state = stateNow();
    if (hash === last && state.wayKey) return;
    const from = last;
    last = hash;
    if (!state.wayKey) {
      const link = pressed && pressed.hash === from && performance.now() - pressed.at < WAIT ? pressed : null;
      const same = place.page(from) === place.page(hash);
      stamp({ wayKey: 1, way: link ? { label: same ? "" : link.label, steps: 1 } : same && held ? { ...held, steps: held.steps + 1 } : null });
    } else {
      stop?.();
      if (state.wayY !== undefined) restore(state.wayY);
    }
    pressed = null;
    held = stateNow().way ?? null;
    listeners.forEach((listener) => listener());
  };
  window.addEventListener("popstate", arrive);
  window.addEventListener("hashchange", arrive);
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
