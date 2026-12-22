// A phone or a small tablet held in the hand: a finger for a pointer and a window no wider than the
// one-column layout (56em, as read/read.css has it). It is asked of the pointer, so a narrow window on
// a desktop keeps the desktop's own ways. The answer is also written on the page (`html[data-phone]`,
// `html[data-touch]`), which is what styles/phone.css hangs on.

import { useSyncExternalStore } from "react";

const TOUCH = "(pointer: coarse)";
const PHONE = `${TOUCH} and (max-width: 56em)`;
/** On its side: the notes and the map's panel then stand beside what they are about. */
const SIDEWAYS = `${PHONE} and (orientation: landscape) and (max-height: 31.25em)`;

const matches = (query: string) => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(query).matches;

export const phone = (): boolean => matches(PHONE);
export const touch = (): boolean => matches(TOUCH);
export const sideways = (): boolean => matches(SIDEWAYS);

const watch = (query: string) => (change: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener("change", change);
  return () => media.removeEventListener("change", change);
};
const onPhone = watch(PHONE);
const onTouch = watch(TOUCH);

export const usePhone = (): boolean => useSyncExternalStore(onPhone, phone, () => false);
export const useTouch = (): boolean => useSyncExternalStore(onTouch, touch, () => false);

/** Keep something an address brought into view where it stands while the page above it is still being
    drawn, for a second and a half or until the reader touches the page. */
export function keepInView(node: Element): void {
  const until = performance.now() + 1500;
  let stop = false;
  window.addEventListener("touchstart", () => (stop = true), { capture: true, passive: true, once: true });
  const step = () => {
    if (stop || !node.isConnected || performance.now() > until) return;
    node.scrollIntoView({ block: "start", behavior: "instant" });
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** A tap that closed a menu does nothing else: the click it ends in reaches nothing underneath. */
export function swallowTap(): void {
  const stop = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    done();
  };
  const done = () => {
    window.removeEventListener("click", stop, true);
    window.clearTimeout(timer);
  };
  const timer = window.setTimeout(done, 700);
  window.addEventListener("click", stop, true);
}

/** The bar shows its upper row again when a finger pulls the page down, and gives it up going on. */
function watchBar(): void {
  let y = window.scrollY;
  let turned = y;
  let up = false;
  let finger = 0;
  window.addEventListener("touchmove", () => (finger = performance.now()), { passive: true });
  window.addEventListener("scroll", () => {
    if (!phone()) return;
    const now = window.scrollY;
    if (now < y !== up) {
      up = now < y;
      turned = y;
    }
    y = now;
    // A scroll the page makes by itself (a link, the way back) never brings it down over the words.
    const show = up && performance.now() - finger < 1500 && turned - now > 40;
    if (show || (!up && now - turned > 8) || performance.now() - finger >= 1500) document.documentElement.toggleAttribute("data-bar", show);
  }, { passive: true });
}

/** Write the answer on the page, now and whenever it changes. */
export function markPhone(): void {
  const mark = () => {
    const root = document.documentElement;
    root.toggleAttribute("data-phone", phone());
    root.toggleAttribute("data-touch", touch());
    root.toggleAttribute("data-sideways", sideways());
  };
  mark();
  watchBar();
  for (const query of [PHONE, TOUCH, SIDEWAYS]) window.matchMedia(query).addEventListener("change", mark);
}
