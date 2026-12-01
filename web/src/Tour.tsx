// The guided tour: four steps, each a small card beside the thing it describes, with that thing
// ringed in amber. It starts only when asked for (the "?" in the top bar, the invitation under an
// essay's title, or the "?" key), it can be left at any step with Skip or Escape, and it ends
// where it began. Steps three and four open the view they describe, so the card sits over the
// real page. A step whose subject is not on this screen (a phone has no graph) is passed over.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { href, useRoute, type Route } from "./router";
import { place } from "./read/place";
import { tour } from "./tourState";

interface Step {
  /** The address the step is shown at. */
  at(route: Route): string;
  /** What the step describes: the first element this selector finds. */
  target: string;
  title: string;
  body: ReactNode;
}

/** The essay being read with its notes open, at the sentence in hand when there is one. */
const reading = (route: Route): string =>
  route.view === "read" ? href({ view: "read", edition: route.edition, sentence: route.sentence, pane: "notes" }) : href({ view: "read", edition: place.edition, pane: "notes" });

const Key = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>;

const STEPS: Step[] = [
  {
    at: reading,
    target: ".mode-switch",
    title: "Auto select and Manual",
    body: (
      <>
        <p>This panel explains one sentence of the essay. On Auto select it shows the sentence you are reading and changes as you scroll. Click a sentence, or choose Manual, and it stays on that sentence.</p>
        <p className="tour__keys">
          <span>
            <Key>←</Key> <Key>→</Key> move one sentence
          </span>
          <span>
            <Key>1</Key>–<Key>4</Key> change the tab
          </span>
          <span>
            <Key>Esc</Key> back to Auto select
          </span>
        </p>
      </>
    ),
  },
  {
    at: reading,
    target: ".dock",
    title: "The graph",
    body: <p>The framed card is the claim this sentence makes. On its left are the claims that back it, and on its right the claims it leads to. Click a card and the essay marks the sentences that make that claim. “Back to the sentence” returns you.</p>,
  },
  {
    at: () => href({ view: "compare" }),
    target: '.topbar__view[data-view="compare"]',
    title: "Compare",
    body: <p>Compare takes the two essays one point at a time. For each point it gives each essay’s position in a line and says where they agree and where they differ.</p>,
  },
  {
    at: () => href({ view: "map" }),
    target: '.topbar__view[data-view="map"]',
    title: "Reasoning map",
    body: <p>The reasoning map shows every claim of an essay and which claims support which. Click a claim to read it and to go to the sentences that make it.</p>,
  },
];

const EDGE = 12;
const GAP = 12;

/** Change the address without adding to the history: a tour should not fill the Back button. */
function show(hash: string) {
  if (hash === window.location.hash) return;
  window.history.replaceState(null, "", hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

const boxOf = (selector: string): DOMRect | null => {
  const rect = document.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
  return rect && rect.width > 0 && rect.height > 0 ? rect : null;
};

export function Tour() {
  const route = useRoute();
  const latest = useRef(route);
  latest.current = route;
  const [n, setN] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const began = useRef(window.location.hash);
  const way = useRef<1 | -1>(1);
  const card = useRef<HTMLDialogElement>(null);
  const step = STEPS[n];

  const end = () => {
    tour.end();
    show(began.current || href({ view: "read", edition: place.edition, pane: "notes" }));
  };
  const move = (by: 1 | -1) => {
    way.current = by;
    if (n + by < 0) return;
    if (n + by >= STEPS.length) return end();
    setN(n + by);
  };

  // Open the step's page, then find what it describes and keep its box current while the page settles.
  useEffect(() => {
    show(step.at(latest.current));
    setBox(null);
    let waited = 0;
    const look = () => {
      const found = boxOf(step.target);
      if (found) return setBox((was) => (was && was.x === found.x && was.y === found.y && was.width === found.width && was.height === found.height ? was : found));
      waited += 1;
      // It is on the page but not shown (a phone has no graph), or two seconds have gone without
      // it: this screen does not have it. Pass on in the direction of travel.
      const there = document.querySelector<HTMLElement>(step.target);
      if ((there && getComputedStyle(there).display === "none") || waited > 16) {
        const next = n + way.current;
        if (next < 0 || next >= STEPS.length) end();
        else setN(next);
      }
    };
    look();
    const timer = window.setInterval(look, 125);
    window.addEventListener("resize", look);
    window.addEventListener("scroll", look, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", look);
      window.removeEventListener("scroll", look, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  // The card goes under its subject when there is room, else over it, else beside it.
  useLayoutEffect(() => {
    const node = card.current;
    if (!node || !box) return;
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const top = (document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0) + EDGE;
    const within = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));
    const x = within(box.left, EDGE, window.innerWidth - w - EDGE);
    const y = within(box.top, top, window.innerHeight - h - EDGE);
    const places = [
      box.bottom + GAP + h <= window.innerHeight - EDGE && { left: x, top: box.bottom + GAP, side: "below" },
      box.top - GAP - h >= top && { left: x, top: box.top - GAP - h, side: "above" },
      box.left - GAP - w >= EDGE && { left: box.left - GAP - w, top: y, side: "left" },
      box.right + GAP + w <= window.innerWidth - EDGE && { left: box.right + GAP, top: y, side: "right" },
    ].filter(Boolean) as { left: number; top: number; side: string }[];
    const at = places[0] ?? { left: x, top: within(box.bottom - h - GAP, top, window.innerHeight - h - EDGE), side: "over" };
    node.style.left = `${Math.round(at.left)}px`;
    node.style.top = `${Math.round(at.top)}px`;
    node.dataset.side = at.side;
  }, [box, n]);

  useEffect(() => {
    if (box) card.current?.querySelector<HTMLElement>(".tour__next")?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, box !== null]);

  // Escape leaves; the arrows step. They are taken here so the page under the card does not also act on them.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") end();
      else if (event.key === "ArrowRight") move(1);
      else if (event.key === "ArrowLeft") move(-1);
      else return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  if (!box) return null;
  return (
    <>
      <div className="tour-ring" aria-hidden="true" style={{ left: box.left - 5, top: box.top - 5, width: box.width + 10, height: box.height + 10 }} />
      <dialog ref={card} open className="tour" aria-labelledby="tour-title">
        <p className="tour__count num">
          {n + 1} of {STEPS.length}
        </p>
        <h2 id="tour-title" className="tour__title">
          {step.title}
        </h2>
        <div className="tour__body">{step.body}</div>
        <p className="tour__foot">
          <button type="button" className="tour__skip" onClick={end}>
            Skip the tour
          </button>
          {n > 0 && (
            <button type="button" className="control" onClick={() => move(-1)}>
              Back
            </button>
          )}
          <button type="button" className="control tour__next" onClick={() => move(1)}>
            {n + 1 === STEPS.length ? "Done" : "Next"}
          </button>
        </p>
      </dialog>
    </>
  );
}
