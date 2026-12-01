// The definition of the term under the pointer or the keyboard focus. One card for the whole
// page, after the Plectis site's term tip (sites/microcosm/assets/docs.js): it opens above the
// word, over text already read, and below only when there is no room above. It stays while the
// pointer is on the word or on the card, and Escape closes it.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { OutGlyph } from "../read/glyphs";
import { host } from "../words";
import { useGlossary } from "./gloss";

const EDGE = 8;
const GAP = 7;

export function TermTip() {
  const doc = useGlossary();
  const [at, setAt] = useState<{ id: string; el: HTMLElement } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef(0);

  useEffect(() => {
    const term = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>("[data-term]") : null);
    const show = (el: HTMLElement, wait: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAt({ id: el.dataset.term!, el }), wait);
    };
    const hide = (wait: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAt(null), wait);
    };
    const over = (event: PointerEvent) => {
      const el = term(event.target);
      if (el) show(el, 140);
      else if (card.current?.contains(event.target as Node)) window.clearTimeout(timer.current);
    };
    const out = (event: PointerEvent) => {
      if (term(event.target) || card.current?.contains(event.target as Node)) hide(160);
    };
    const focus = (event: FocusEvent) => {
      const el = term(event.target);
      if (el && el.matches(":focus-visible")) show(el, 0);
    };
    const blur = (event: FocusEvent) => term(event.target) && hide(0);
    const key = (event: KeyboardEvent) => event.key === "Escape" && hide(0);
    // A scroll closes an open card. It does not cancel one about to open: the pointer may have just arrived.
    const away = () => setAt(null);
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", blur);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", away, true);
    window.addEventListener("hashchange", away);
    return () => {
      window.removeEventListener("hashchange", away);
      window.clearTimeout(timer.current);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", blur);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", away, true);
    };
  }, []);

  // Above the word when there is room, so the card covers what was already read.
  useLayoutEffect(() => {
    const node = card.current;
    if (!node || !at) return;
    if (!at.el.isConnected) return setAt(null);
    const word = at.el.getClientRects()[0] ?? at.el.getBoundingClientRect();
    const top = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
    const above = word.top - GAP - node.offsetHeight;
    const y = above >= top + EDGE ? above : Math.min(word.bottom + GAP, window.innerHeight - node.offsetHeight - EDGE);
    const x = Math.min(Math.max(EDGE, word.left - 10), window.innerWidth - node.offsetWidth - EDGE);
    node.style.left = `${Math.round(x)}px`;
    node.style.top = `${Math.round(y)}px`;
    node.dataset.placement = above >= top + EDGE ? "above" : "below";
  }, [at]);

  const entry = at && doc ? doc[at.id] : null;
  if (!entry) return null;
  return (
    <div ref={card} className="term-tip" role="tooltip">
      <p className="term-tip__label">{entry.label}</p>
      <p className="term-tip__text">{entry.definition}</p>
      {entry.url && (
        <p className="term-tip__from">
          <a className="out" href={entry.url} target="_blank" rel="noopener" title={entry.source_title}>
            {entry.source_title || host(entry.url)}
            <OutGlyph />
          </a>
        </p>
      )}
    </div>
  );
}
