// The keyboard's rules, shared by every page.
//
// Single keys (`/`, `?`, `1` to `5`, `e`, `j`, `k`, `c`, `q`) and the arrows act on the page. They do
// nothing while the keyboard is on a button, a link or a field outside the essay's sentences, where
// a key belongs to that control. A control the reader clicked is different: the pointer left the
// focus there, and the keys go on working for the page. The list of keys in About this site has a
// switch that turns the single keys off, remembered in this browser; the arrows, Enter and Escape always stay.

import { useSyncExternalStore } from "react";

const KEY = "fer-keys";

const stored = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
};

let on = stored();
const listeners = new Set<() => void>();

export const singleKeys = {
  on: (): boolean => on,
  set(next: boolean) {
    on = next;
    try {
      if (next) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, "off");
    } catch {
      /* storage unavailable: the choice lasts until the page closes */
    }
    for (const listener of listeners) listener();
  },
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useSingleKeys = (): boolean => useSyncExternalStore(subscribe, singleKeys.on, () => true);

/** Whether a key acts on the page. `held`: the keyboard is on a control outside the sentences. */
export function keyActs(key: string, now: { on: boolean; held: boolean }): boolean {
  if (key === "Escape") return true;
  if (now.held) return false;
  return key.length > 1 || now.on;
}

// How the reader last acted, and how the focus reached where it is.
let last: "pointer" | "keys" = "keys";
let byKeys = false;
/** Written on the page as well (`html[data-keys]`): the styles ring a sentence or a tab only for a reader who moves by keyboard. */
const setByKeys = (now: boolean) => {
  if (now === byKeys) return;
  byKeys = now;
  document.documentElement.toggleAttribute("data-keys", now);
};

if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => {
    last = "pointer";
    setByKeys(false);
  }, { capture: true, passive: true });
  window.addEventListener("wheel", () => (last = "pointer"), { capture: true, passive: true });
  window.addEventListener("keydown", (event) => {
    if (!["Shift", "Control", "Alt", "Meta"].includes(event.key)) last = "keys";
  }, { capture: true, passive: true });
  document.addEventListener("focusin", () => setByKeys(last === "keys"), true);
}

/** The keyboard last set the focus, wherever it is now: a pressed link may have gone with its page. */
export const keysLead = (): boolean => byKeys;

/** The focus is somewhere, and the keyboard put it there. */
export const focusByKeys = (): boolean => byKeys && !!document.activeElement && document.activeElement !== document.body;

/** The reader's last action was a key, or the keyboard set the focus last. */
export const usingKeys = (): boolean => last === "keys" || byKeys;

const CONTROL = "a[href], button, summary, input, select, textarea, [contenteditable='true'], [tabindex='0']";

/** The keyboard is on a control outside the essay's sentences. */
export function onControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element) || !focusByKeys()) return false;
  return !target.closest(".s[data-s]") && !!target.closest(CONTROL);
}

const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

/** Whether a key pressed now acts on the page: no field, no open sheet, no control in the way. */
export function acts(event: KeyboardEvent): boolean {
  if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector("dialog[open]")) return false;
  // The switch in the list of keys is an input that takes no text, so it is only a control.
  const box = event.target instanceof HTMLInputElement && event.target.type === "checkbox";
  if (editable(event.target) && !box) return false;
  return keyActs(event.key, { on, held: onControl(event.target) });
}

/** Move the focus without scrolling and without changing how it is said to have arrived. */
export function moveFocus(el: HTMLElement): void {
  const was = byKeys;
  el.focus({ preventScroll: true });
  setByKeys(was);
}

/** The next of a row of tabs for a key, going round; undefined for a key that moves nothing. */
export function nextTab(key: string, at: number, count: number): number | undefined {
  if (!count) return undefined;
  if (key === "ArrowRight") return (at + 1) % count;
  if (key === "ArrowLeft") return (at - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return undefined;
}

const ALONG: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, PageDown: 10, PageUp: -10 };

/**
 * The next of a long row for a key, stopping at its ends; undefined for a key that moves nothing. With
 * none in hand the first arrow takes up `left`, the place the reader left.
 */
export function nextAlong(key: string, at: number | null, left: number, count: number): number | undefined {
  if (!count) return undefined;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  const step = Object.hasOwn(ALONG, key) ? ALONG[key] : 0;
  if (!step) return undefined;
  return Math.max(0, Math.min(count - 1, at === null ? left : at + step));
}

/** Tab goes round inside an open sheet, never out to the browser's own bar or the page beneath. */
export function stayInside(event: { key: string; shiftKey: boolean; preventDefault(): void }, sheet: HTMLElement | null): void {
  if (event.key !== "Tab" || !sheet) return;
  const stops = [...sheet.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input, select, textarea, [tabindex='0']")]
    .filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
  if (!stops.length) return;
  const at = stops.indexOf(document.activeElement as HTMLElement);
  const edge = event.shiftKey ? at <= 0 : at < 0 || at === stops.length - 1;
  if (!edge) return;
  event.preventDefault();
  stops[event.shiftKey ? stops.length - 1 : 0].focus();
}
