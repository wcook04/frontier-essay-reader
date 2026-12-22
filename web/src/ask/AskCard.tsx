// The questions card. Control-click a sentence of an essay, or a claim on the map, and a small card
// opens under it with a few questions about the thing clicked; `q` does the same for the sentence in hand. Choosing one closes the card
// and shows the answer in the panel on the right. Opening the card changes nothing else on the page.
//
// On a Mac a Control-click arrives as `contextmenu` with ctrlKey set; elsewhere it is a `click` with
// ctrlKey set. The browser's own menu (a plain right-click, a two-finger press) is left alone.

import { useEffect, useLayoutEffect, useRef, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { swallowTap } from "../phone";
import { useLayer } from "../way/layers";
import { ASK } from "../words";
import "./ask.css";

const GAP = 8;
const EDGE = 12;

export interface AskItem {
  id: string;
  label: string;
  run(): void;
}

/** Where the card opens: the pointer's x, and the top and bottom of the line or card clicked, which stays in view. */
export interface AskAt {
  x: number;
  top: number;
  bottom: number;
  /** The foot of the whole sentence, when the line clicked is not its last. */
  end?: number;
}

/** Sent on the window by the guided tour when it leaves the step that opened a card. */
export const CLOSE_CARD = "askcard-close";

/** The card's top: under the whole sentence where it fits, else under the line clicked, else over that line. */
export function askTop(at: AskAt, height: number, room: number): number {
  const under = [at.end ?? at.bottom, at.bottom].map((foot) => foot + GAP).find((top) => top + height <= room - EDGE);
  return Math.max(EDGE, Math.min(under ?? at.top - GAP - height, room - height - EDGE));
}

/** A Control-click that asks about something, on either kind of keyboard. A real link keeps its own menu. */
export function asks(event: ReactMouseEvent): boolean {
  if (!event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
  return !(event.target as HTMLElement).closest("a[href]:not([href='#'])");
}

/** The line of text under the pointer, or the whole box of something that is not text. */
export function askAt(event: ReactMouseEvent, box: Element): AskAt {
  const lines = [...box.getClientRects()];
  const whole = box.getBoundingClientRect();
  const line = lines.find((r) => event.clientY >= r.top - 2 && event.clientY <= r.bottom + 2) ?? whole;
  return { x: event.clientX, top: line.top, bottom: line.bottom, end: whole.bottom };
}

export function AskCard({ at, title, items, onClose }: { at: AskAt; title: string; items: readonly AskItem[]; onClose(): void }) {
  const card = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayer(true, onClose, { modal: true });

  useLayoutEffect(() => {
    const el = card.current!;
    const { offsetWidth: w, offsetHeight: h } = el;
    el.style.left = `${Math.max(EDGE, Math.min(at.x - 28, window.innerWidth - w - EDGE))}px`;
    el.style.top = `${askTop(at, h, window.innerHeight)}px`;
    el.dataset.placed = "";
  }, [at, items]);

  useEffect(() => {
    if (!card.current?.contains(document.activeElement)) back.current = document.activeElement as HTMLElement | null;
    card.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    const away = (event: PointerEvent) => {
      if (card.current?.contains(event.target as Node)) return;
      close.current();
      if (event.pointerType === "touch") swallowTap();
    };
    const gone = () => close.current();
    // The press that opened the card must not close it.
    const timer = window.setTimeout(() => window.addEventListener("pointerdown", away, true));
    window.addEventListener("scroll", gone, { passive: true });
    window.addEventListener("resize", gone);
    window.addEventListener("hashchange", gone);
    window.addEventListener(CLOSE_CARD, gone);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("scroll", gone);
      window.removeEventListener("resize", gone);
      window.removeEventListener("hashchange", gone);
      window.removeEventListener(CLOSE_CARD, gone);
    };
  }, []);

  const leave = () => {
    onClose();
    back.current?.focus({ preventScroll: true });
  };
  return createPortal(
    <div
      ref={card}
      className="askcard"
      role="menu"
      aria-label={ASK.about(title)}
      onKeyDown={(event) => {
        // The page's own arrows and Escape wait while the card is open.
        event.stopPropagation();
        const rows = [...card.current!.querySelectorAll<HTMLElement>("button")];
        const on = rows.indexOf(document.activeElement as HTMLElement);
        if (event.key === "ArrowDown") rows[(on + 1) % rows.length]?.focus();
        else if (event.key === "ArrowUp") rows[(on - 1 + rows.length) % rows.length]?.focus();
        else if (event.key === "Home") rows[0]?.focus();
        else if (event.key === "End") rows[rows.length - 1]?.focus();
        else if (event.key === "Escape" || event.key === "Tab") leave();
        else return;
        event.preventDefault();
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) => (
        <button key={item.id} type="button" role="menuitem" className="askcard__row" onClick={() => {
          onClose();
          item.run();
        }}>
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}
