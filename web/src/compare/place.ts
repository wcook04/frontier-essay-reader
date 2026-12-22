// Two things every list page needs. Opening one row closes another, and the row that was pressed
// stays where it was on the screen. Escape closes the last thing opened and shows the row it was in.

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { barOver } from "../bar";
import { useLayer } from "../way/layers";

/** Make a change, then put `node` back at the height it had. */
export function holdPlace(node: Element | null, change: () => void): void {
  const before = node?.getBoundingClientRect().top;
  flushSync(change);
  if (before === undefined || !node?.isConnected) return;
  const moved = node.getBoundingClientRect().top - before;
  if (Math.abs(moved) > 0.5) window.scrollBy({ top: moved, behavior: "instant" });
}

/** Close what is open under a row. If the row's head is above the window, bring it back into view. */
export function closeRow(id: string, change: () => void): void {
  flushSync(change);
  const top = document.getElementById(id)?.getBoundingClientRect().top;
  const edge = barOver() + 12;
  if (top !== undefined && top < edge) window.scrollBy({ top: top - edge, behavior: "instant" });
}

/** Everything open that waits for Escape, the latest last. */
const waiting: object[] = [];

/** Escape runs `close`, unless something opened later, a field, a dialog, the menu or the tour has the key.
    `layers`: how many of the things it closes Back closes too on a phone (way/layers.ts). */
export function useEscape(close: (() => void) | null, layers = 0): void {
  useLayer(close ? layers : 0, () => close?.());
  const latest = useRef(close);
  latest.current = close;
  const on = !!close;
  useEffect(() => {
    if (!on) return;
    waiting.push(latest);
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || waiting.at(-1) !== latest) return;
      if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(event.target.tagName)) return;
      if (document.querySelector("dialog[open], .tour, .topbar-menu")) return;
      event.preventDefault();
      latest.current?.();
    };
    window.addEventListener("keydown", key);
    return () => {
      waiting.splice(waiting.indexOf(latest), 1);
      window.removeEventListener("keydown", key);
    };
  }, [on]);
}

/** What each page's folded groups were left at, so a way back finds the page as it was. */
const kept = new Map<string, ReadonlyMap<string, boolean>>();

/** Which of a page's groups are open. `last` is the one the reader opened most recently. */
export function useFolds(page: string) {
  const [folds, change] = useState<ReadonlyMap<string, boolean>>(() => kept.get(page) ?? new Map());
  const set = (key: string, open: boolean) =>
    change((was) => {
      const next = new Map(was);
      next.delete(key);
      next.set(key, open);
      kept.set(page, next);
      return next;
    });
  return {
    isOpen: (key: string, atFirst = false) => folds.get(key) ?? atFirst,
    set,
    last: [...folds].filter(([, open]) => open).pop()?.[0],
  };
}
