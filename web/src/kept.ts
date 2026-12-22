// The keyboard's place, when what it was on goes.
//
// A link inside an opened row goes when Escape closes the row; a link to another page goes with the
// page it was on. The browser then starts the reader again at the top of the document. This puts them
// on the nearest thing left instead: the head of that row, else the sentence in hand on an essay,
// else the page that opened. The reading pane looks after its own (Pane.tsx, `useKeptFocus`).

import { focusByKeys, keysLead, moveFocus } from "./keys";

/** What holds a whole page: an opened row is always inside one of these. */
const PAGE = "main, header, dialog, .page, .read, .map";

/** The head of the smallest row still here, of those the element stood in, nearest first. */
export function headLeft(stood: readonly Element[]): HTMLElement | null {
  for (const row of stood) {
    if (row.matches(PAGE)) return null;
    const head = row.isConnected ? row.querySelector<HTMLElement>("[aria-expanded]") : null;
    if (head) return head;
  }
  return null;
}

/** The page's own start: an essay's one stop for Tab, or the page itself. Nothing while it is loading. */
export function pageStart(): HTMLElement | null {
  const main = document.getElementById("main");
  if (!main || main.querySelector(".app-state")) return null;
  return main.querySelector<HTMLElement>(".s[tabindex='0']") ?? main;
}

/** An address has brought this row into view. For a reader who followed the link by keyboard, the focus goes with it. */
export function landOn(row: Element | null): void {
  if (!row || !keysLead() || row.contains(document.activeElement)) return;
  const head = row.querySelector<HTMLElement>("[aria-expanded]");
  if (head) moveFocus(head);
}

/** What was pressed to follow a link, as a selector that finds it again when the reader comes back. */
export function markOf(link: Element): string {
  const at = document.activeElement;
  // The pictures press a hidden link of their own, for whichever stop has the focus.
  return at?.id && !link.contains(at) && at.matches("[role='slider']") ? `[id=${JSON.stringify(at.id)}]` : `a[href=${JSON.stringify(link.getAttribute("href"))}]`;
}

/** Back on a page: put the keyboard on what was pressed there. False while it is not drawn yet. At the
    `last` look, if it is not there and the keyboard is nowhere, it goes to the page's start. */
export function takeUp(mark: string, last = false): boolean {
  if (!keysLead()) return true;
  const middle = window.innerHeight / 2;
  const far = (el: Element) => Math.abs(el.getBoundingClientRect().top - middle);
  const found = [...document.querySelectorAll<HTMLElement>(mark)].filter((el) => el.getClientRects().length > 0 && el.tabIndex >= 0);
  if (!found.length) {
    const start = last && document.activeElement === document.body && pageStart();
    if (start) moveFocus(start);
    return false;
  }
  moveFocus(found.reduce((best, el) => (far(el) < far(best) ? el : best)));
  return true;
}

const TRIES = 16;
const PAUSE = 110;

export function keepFocus(): () => void {
  let timer = 0;
  const onKey = (event: KeyboardEvent) => {
    window.clearTimeout(timer);
    const was = document.activeElement;
    if (!["Escape", "Enter", " "].includes(event.key) || !was || !focusByKeys()) return;
    const stood: Element[] = [];
    for (let up = was.parentElement; up; up = up.parentElement) stood.push(up);
    let tries = 0;
    const look = () => {
      const now = document.activeElement;
      if (now && now !== document.body) return;
      if (!was.isConnected) {
        const head = headLeft(stood);
        if (head) return head.focus();
        const start = pageStart();
        if (start) return moveFocus(start);
      }
      if ((tries += 1) < TRIES) timer = window.setTimeout(look, PAUSE);
    };
    timer = window.setTimeout(look, 40);
  };
  window.addEventListener("keydown", onKey, true);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("keydown", onKey, true);
  };
}
