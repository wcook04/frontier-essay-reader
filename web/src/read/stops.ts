// What Tab reaches in the essay. The arrow keys go from sentence to sentence, so the essay is one
// stop: the sentence in hand, then the author's links, the footnote marks and the defined terms
// inside that sentence, in the order they are read. After them Tab goes on to the notes. Every other
// sentence, link and term is out of the tab order until its sentence is the one in hand.
//
// Like the lit sentence (ReadPage.tsx), this is written onto the spans outside React.

const INSIDE = "a[data-ref], .term";

/** Make `sentence` the essay's stop, and the one a screen reader calls current when it is lit. */
export function setStop(sentence: HTMLElement | null, lit: boolean, was: readonly HTMLElement[]): HTMLElement[] {
  const now = sentence ? [sentence, ...sentence.querySelectorAll<HTMLElement>(INSIDE)] : [];
  for (const el of was) {
    if (!now.includes(el)) el.setAttribute("tabindex", "-1");
    el.removeAttribute("aria-current");
  }
  for (const el of now) el.setAttribute("tabindex", "0");
  if (lit) sentence?.setAttribute("aria-current", "true");
  return now;
}
