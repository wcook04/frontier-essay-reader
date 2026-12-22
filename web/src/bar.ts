// How much of the window the top bar covers. It stays at the top as the page scrolls, except in a
// very short window, where it scrolls away with the page (styles/app.css) and covers nothing.

import { phone } from "./phone";

const bar = () => document.querySelector<HTMLElement>(".topbar");

/** The height the bar takes from the top of the window wherever the page is scrolled to. */
export function barOver(): number {
  const el = bar();
  if (!el || getComputedStyle(el).position !== "sticky") return 0;
  // On a phone the upper row goes up with the page (styles/phone.css); the rest of it stays.
  return phone() ? el.offsetHeight - parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bar-away") || "0") : el.offsetHeight;
}

/** The bar's lower edge as it stands now; the window's top once the bar has scrolled away. */
export const barFoot = (): number => Math.max(0, bar()?.getBoundingClientRect().bottom ?? 0);

/** A window with no room for the essay and the notes together, one above the other: under about 500px tall
 *  (an ordinary window at 200% zoom or more). read/read.css and styles/app.css use the same measures. */
export const cramped = (): boolean =>
  typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(max-height: 31.25em) and (max-width: 56em)").matches;
