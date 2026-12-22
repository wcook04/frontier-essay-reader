// The author's phrases that carry a claim, washed inside the sentences quoted in the panel. The page
// marks them with the browser's own highlight ranges, so the quoted sentence stays one run of text
// to read, copy and search. A browser without highlight ranges shows the sentences as they are.

import { useLayoutEffect, type RefObject } from "react";

export const PHRASES = "claim-phrase";

/** The range of a phrase inside an element, across the text nodes a footnote mark splits it into. */
export function phraseRange(el: Element, phrase: string): Range | null {
  const at = (el.textContent ?? "").indexOf(phrase);
  if (at < 0 || !phrase) return null;
  const range = document.createRange();
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let seen = 0, open = false;
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const length = node.textContent!.length;
    if (!open && at < seen + length) {
      range.setStart(node, at - seen);
      open = true;
    }
    if (open && at + phrase.length <= seen + length) {
      range.setEnd(node, at + phrase.length - seen);
      return range;
    }
    seen += length;
  }
  return null;
}

export function usePhrases(list: RefObject<HTMLElement | null>, phrases: readonly { sentence_id: string; text: string }[] | undefined): void {
  useLayoutEffect(() => {
    if (!phrases || !list.current || typeof CSS === "undefined" || !CSS.highlights) return;
    const ranges = phrases.flatMap(({ sentence_id, text }) => {
      const quote = list.current!.querySelector(`[data-sentence="${CSS.escape(sentence_id)}"]`);
      const range = quote && phraseRange(quote, text);
      return range ? [range] : [];
    });
    CSS.highlights.set(PHRASES, new Highlight(...ranges));
    return () => void CSS.highlights.delete(PHRASES);
  }, [list, phrases]);
}
