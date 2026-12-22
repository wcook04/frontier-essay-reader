// The definition of the term under the pointer or the keyboard focus. One card for the whole
// page, after the Plectis site's term tip (sites/microcosm/assets/docs.js): it opens above the
// word, over text already read, and below only when there is no room above. It stays while the
// pointer is on the word or on the card, and Escape closes it. From the keyboard, Enter on the word
// goes to the card's own links, and Escape or Tab comes back to the word.
//
// The card is one or two sentences with no label on them. Where a term means something
// particular in the sentence being read, the card gives that meaning. "More" opens the general
// definition, the longer account, the source, and a link to every place the term is used.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { barFoot } from "../bar";
import { focusByKeys } from "../keys";
import { OutGlyph } from "../read/glyphs";
import { href } from "../router";
import { host } from "../words";
import { useGlossary } from "./gloss";

const EDGE = 8;
const GAP = 7;

export function TermTip() {
  const doc = useGlossary();
  const [at, setAt] = useState<{ id: string; where: string; el: HTMLElement } | null>(null);
  const [more, setMore] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const held = useRef(0);
  const [place, setPlace] = useState(0);
  const word = useRef<HTMLElement | null>(null);
  // The word is tied to its card, so a screen reader reads the definition with it.
  useEffect(() => {
    const el = (word.current = at?.el ?? null);
    el?.setAttribute("aria-describedby", "term-tip");
    return () => el?.removeAttribute("aria-describedby");
  }, [at]);

  useEffect(() => {
    const term = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>("[data-term]") : null);
    const show = (el: HTMLElement, wait: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        setMore(false);
        setAt({ id: el.dataset.term!, where: el.dataset.at ?? "", el });
      }, wait);
    };
    const hide = (wait: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAt(null), wait);
    };
    const over = (event: PointerEvent) => {
      const el = term(event.target);
      // A finger on a word in the essay also selects its sentence, and the page then moves to seat it:
      // for a moment that movement carries the card along instead of closing it.
      if (el && event.pointerType === "touch") held.current = performance.now() + 900;
      // Long enough that a pointer crossing the line opens nothing; with a card already open, the next term answers at once.
      if (el) show(el, card.current ? 0 : 40);
      else if (card.current?.contains(event.target as Node)) window.clearTimeout(timer.current);
    };
    const out = (event: PointerEvent) => {
      // A finger lifting leaves the term at once: a tapped card stays until the next tap elsewhere.
      if (event.pointerType === "touch") return;
      if (term(event.target) || card.current?.contains(event.target as Node)) hide(180);
    };
    const tap = (event: PointerEvent) => {
      if (event.pointerType === "touch" && !term(event.target) && !card.current?.contains(event.target as Node)) hide(0);
    };
    const focus = (event: FocusEvent) => {
      const el = term(event.target);
      if (el && el.matches(":focus-visible")) show(el, 0);
    };
    const mine = (target: EventTarget | null) => !!term(target) || !!card.current?.contains(target as Node);
    const blur = (event: FocusEvent) => mine(event.target) && !card.current?.contains(event.relatedTarget as Node) && hide(0);
    const key = (event: KeyboardEvent) => {
      if (event.key === "Enter" && term(event.target)) {
        const first = card.current?.querySelector<HTMLElement>("button, a");
        if (first) event.preventDefault();
        first?.focus({ preventScroll: true });
      }
      // Back to the word, whose definition then goes with Escape and stays with Tab.
      else if ((event.key === "Escape" || event.key === "Tab") && card.current?.contains(event.target as Node)) {
        const stops = [...card.current.querySelectorAll<HTMLElement>("button, a")];
        const next = event.key === "Tab" ? stops[stops.indexOf(event.target as HTMLElement) + (event.shiftKey ? -1 : 1)] : undefined;
        event.preventDefault();
        (next ?? word.current)?.focus({ preventScroll: true });
      }
      if (event.key === "Escape") hide(0);
    };
    // A scroll of the page closes an open card. It does not cancel one about to open: the pointer may have just arrived.
    const away = (event: Event) => {
      if (performance.now() < held.current) return setPlace((n) => n + 1);
      if (!(event.target instanceof Node) || !card.current?.contains(event.target)) setAt(null);
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", tap);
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
      document.removeEventListener("pointerdown", tap);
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
    const top = barFoot();
    const above = word.top - GAP - node.offsetHeight;
    const y = above >= top + EDGE ? above : Math.min(word.bottom + GAP, window.innerHeight - node.offsetHeight - EDGE);
    const x = Math.min(Math.max(EDGE, word.left - 10), window.innerWidth - node.offsetWidth - EDGE);
    node.style.left = `${Math.round(x)}px`;
    node.style.top = `${Math.round(Math.max(top + EDGE, y))}px`;
    node.dataset.placement = above >= top + EDGE ? "above" : "below";
  }, [at, more, place]);

  const entry = at && doc ? doc[at.id] : null;
  if (!entry || !at) return null;
  const here = at.where ? entry.local?.[at.where] : undefined;
  const places = entry.places?.length ?? 0;
  return (
    <div ref={card} id="term-tip" className="term-tip" role="tooltip" data-more={more ? "" : undefined}>
      <p className="term-tip__label">{entry.label}</p>
      {/* Where the term means something particular in this sentence, that meaning is the definition. The general one waits behind More. */}
      <p className="term-tip__text">{here ?? entry.definition}</p>
      {more && here && <p className="term-tip__text term-tip__text--more">{entry.definition}</p>}
      {more && entry.more && <p className="term-tip__text term-tip__text--more">{entry.more}</p>}
      <p className="term-tip__from">
        {!more && (entry.more || entry.source || here) && (
          <button type="button" className="textlink" onClick={() => {
            const keys = focusByKeys();
            setMore(true);
            // The button goes with what it opened: the keyboard goes on to the card's first link.
            if (keys) requestAnimationFrame(() => (card.current?.querySelector<HTMLElement>("a") ?? word.current)?.focus({ preventScroll: true }));
          }}>
            More
          </button>
        )}
        {more && entry.source && (
          <a className="out" href={entry.source.url} target="_blank" rel="noopener" title={entry.locator || undefined}>
            {entry.source.title || host(entry.source.url)}
            <OutGlyph />
          </a>
        )}
        {places > 0 && (
          <a href={href({ view: "glossary", term: at.id })}>
            {places === 1 ? "Used at one sentence" : `Used at ${places} sentences`}
          </a>
        )}
      </p>
    </div>
  );
}
