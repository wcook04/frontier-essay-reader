// The guided tour. Each step is a small card beside the thing it describes, with that thing ringed
// in amber, and each step also does the thing once, so you see what it does before you try it: a
// sentence is selected, a question is opened, a card of the graph is pointed at, a point of the
// comparison is opened, a claim of the map is opened. The page under the card stays live, so every
// step can be tried there and then.
//
// A card is a title, one or two short sentences and one line on what to try. Between steps the
// ring travels from the last thing to the next and the rest of the page is dimmed a little, so the
// eye is led there; the card fades out and comes back beside the ring. Where a step clicks
// something for you, a small ripple marks the place it clicked.
//
// It starts only when asked for (the "?" in the top bar, "Show me around" under an essay's title,
// or the "?" key), it can be left at any step with Skip or Escape, and it ends at the address it
// began on. A step whose subject is not on this screen (a phone has no graph) is passed over.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { href, useRoute, type Route } from "./router";
import { place } from "./read/place";
import { tour } from "./tourState";

type Side = "below" | "above" | "left" | "right";

interface Step {
  /** The address the step is shown at. */
  at(route: Route): string;
  /** What the step describes. */
  target(): HTMLElement | null;
  /** Where the card goes, in order of preference: the first side with room. */
  sides: Side[];
  title: string;
  body: ReactNode;
  /** What to do yourself, in one line. */
  yours: ReactNode;
  /** Do the thing once, a moment after the step opens. What it returns undoes it when the step is left. */
  show?(target: HTMLElement, route: Route): (() => void) | void;
}

const Key = ({ children }: { children: ReactNode }) => <kbd className="kbd">{children}</kbd>;
const first = (selector: string) => () => document.querySelector<HTMLElement>(selector);

/** The essay being read with its notes open, at the sentence in hand when there is one. */
const reading = (route: Route): string =>
  route.view === "read" ? href({ view: "read", edition: route.edition, sentence: route.sentence, pane: "notes" }) : href({ view: "read", edition: place.edition, pane: "notes" });

/** Change the address without adding to the history: a tour should not fill the Back button. */
function go(hash: string) {
  if (hash === window.location.hash) return;
  window.history.replaceState(null, "", hash);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

const onScreen = (el: HTMLElement) => {
  const rect = el.getBoundingClientRect();
  const top = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
  return rect.width > 0 && rect.height > 0 && rect.top >= top && rect.bottom <= window.innerHeight;
};

/** The pointer arriving on an element, as the page's own listeners see it, and leaving again. */
const point = (el: HTMLElement, on: boolean) => el.dispatchEvent(new PointerEvent(on ? "pointerover" : "pointerout", { bubbles: true, relatedTarget: document.body }));

/** A ripple where the tour clicks or points for you, so the change that follows has a visible cause. */
function tap(el: HTMLElement | null | undefined) {
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const mark = document.createElement("span");
  mark.className = "tour-tap";
  mark.setAttribute("aria-hidden", "true");
  mark.style.left = `${Math.round(rect.left + Math.min(rect.width / 2, 120))}px`;
  mark.style.top = `${Math.round(rect.top + rect.height / 2)}px`;
  document.body.append(mark);
  window.setTimeout(() => mark.remove(), 900);
}

// The sentence the first step selects: one a few lines below the one the panel is already on.
let picked: string | null = null;
function aSentence(): HTMLElement | null {
  const spans = [...document.querySelectorAll<HTMLElement>(".essay .s[data-s]")];
  const kept = picked ? spans.find((el) => el.dataset.s === picked) : undefined;
  if (kept) return kept;
  const line = window.innerHeight * 0.42;
  const free = spans.filter((el) => !el.hasAttribute("data-pin") && !el.hasAttribute("data-follow") && onScreen(el));
  const chosen = free.find((el) => el.getBoundingClientRect().top >= line) ?? free[free.length - 1] ?? spans[0];
  picked = chosen?.dataset.s ?? null;
  return chosen ?? null;
}

const STEPS: Step[] = [
  {
    at: reading,
    target: aSentence,
    sides: ["below", "above", "right"],
    title: "Every sentence opens",
    body: <p>Click a sentence and the panel on the right explains it. One has been selected for you.</p>,
    yours: "Click another sentence.",
    show(target, route) {
      tap(target);
      if (route.view === "read" && target.dataset.s) go(href({ view: "read", edition: route.edition, sentence: target.dataset.s, pane: "notes" }));
    },
  },
  {
    at: reading,
    target: first(".mode-switch"),
    sides: ["below", "left", "above"],
    title: "Auto select and Manual",
    body: <p>Auto select follows the sentence you are reading. Manual stays on the one you clicked.</p>,
    yours: (
      <>
        <span className="tour__keys">
          <Key>←</Key> <Key>→</Key>
        </span>{" "}
        step a sentence. <Key>Esc</Key> returns to Auto select.
      </>
    ),
  },
  {
    at: reading,
    target: first(".pane__body"),
    sides: ["left", "above", "below"],
    title: "The notes on a sentence",
    body: <p>What the sentence means, then questions that open. A dotted word has a definition.</p>,
    yours: (
      <>
        Open a question.{" "}
        <span className="tour__keys">
          <Key>1</Key>–<Key>4</Key>
        </span>{" "}
        change the tab.
      </>
    ),
    show(target) {
      if (target.querySelector(".ask[data-open]")) return;
      const question = target.querySelector<HTMLElement>(".asks .ask:not([data-quiet]) .ask__q");
      tap(question);
      question?.click();
      return () => {
        if (question?.getAttribute("aria-expanded") === "true") question.click();
      };
    },
  },
  {
    at: reading,
    target: first(".dock"),
    sides: ["above", "left"],
    title: "The graph of claims",
    body: <p>The framed card is this sentence’s claim, between the claims that back it and the claims it leads to.</p>,
    yours: "Click a card to go to its sentences.",
    show(target) {
      // The first card whose sentences are on screen, so the dashed line can be seen; else the first
      // card. The page marks the sentences a moment after the pointer arrives, so each card is given one.
      const cards = [...target.querySelectorAll<HTMLElement>(".lg__group .claim")];
      let on: HTMLElement | undefined;
      let timer = 0;
      let next = 0;
      const seek = () => {
        if (on && [...document.querySelectorAll<HTMLElement>(".essay .s[data-claim-point]")].some(onScreen)) return;
        if (on) point(on, false);
        on = cards[next++];
        if (!on) {
          on = cards[0];
          if (on) point(on, true);
          return;
        }
        point(on, true);
        timer = window.setTimeout(seek, 160);
        if (next === 1) tap(on);
      };
      seek();
      return () => {
        window.clearTimeout(timer);
        if (on?.isConnected) point(on, false);
      };
    },
  },
  {
    at: () => href({ view: "compare" }),
    target: first(".pt .pt__row"),
    sides: ["above", "below"],
    title: "Compare",
    body: <p>One row for each point, with each essay’s position. A row opens to the authors’ own sentences.</p>,
    yours: "Click a row.",
    show(target) {
      tap(target);
      if (target.getAttribute("aria-expanded") !== "true") target.click();
    },
  },
  {
    at: () => href({ view: "map" }),
    target() {
      // The opened claim, or before one is opened a claim near the middle of the map.
      const cards = [...document.querySelectorAll<HTMLElement>(".map-card")].filter(onScreen);
      const canvas = document.querySelector(".map-canvas")?.getBoundingClientRect();
      if (!canvas || !cards.length) return null;
      const far = (card: HTMLElement) => {
        const rect = card.getBoundingClientRect();
        return Math.hypot(rect.left + rect.width / 2 - (canvas.left + canvas.width * 0.4), rect.top + rect.height / 2 - (canvas.top + canvas.height * 0.45));
      };
      return cards.find((card) => card.hasAttribute("data-selected")) ?? cards.sort((a, b) => far(a) - far(b))[0];
    },
    sides: ["below", "above", "right", "left"],
    title: "Reasoning map",
    body: <p>Each card is a claim. A line joins it to the claim it supports.</p>,
    yours: "Click a claim. Drag to move, scroll to zoom.",
    show(target) {
      tap(target);
      if (target.dataset.claim && !target.hasAttribute("data-selected")) go(href({ view: "map", claim: target.dataset.claim }));
    },
  },
  {
    at: () => href({ view: "background" }),
    target: first(".bg__row"),
    sides: ["below", "right", "above"],
    title: "Background",
    body: <p>What the essays assume you already know, in short pieces.</p>,
    yours: "Click a line to open it.",
  },
  {
    at: () => href({ view: "timeline" }),
    target: first(".topbar__more"),
    sides: ["below"],
    title: "More",
    body: <p>Background, questions, the glossary and sources are under More.</p>,
    yours: (
      <>
        <Key>/</Key> searches. <Key>?</Key> starts this tour again.
      </>
    ),
  },
];

const EDGE = 12;
const GAP = 12;

export function Tour() {
  const route = useRoute();
  const latest = useRef(route);
  latest.current = route;
  const [n, setN] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  // The step whose subject has been found. Until the step in hand is that one, the ring is still on
  // the last subject and the card is out of sight.
  const [found, setFound] = useState(-1);
  // True for the moment the ring is travelling to a new subject. After it, the ring follows the
  // page as it scrolls without lagging behind.
  const [travel, setTravel] = useState(false);
  // False from the moment a step is left until its successor's card may show: the card fades out
  // where it is, and comes back beside the ring once the ring is well on its way.
  const [ready, setReady] = useState(false);
  const began = useRef(window.location.hash);
  const way = useRef<1 | -1>(1);
  const card = useRef<HTMLDivElement>(null);
  const step = STEPS[n];

  const end = () => {
    tour.end();
    go(began.current || href({ view: "read", edition: place.edition, pane: "notes" }));
  };
  const move = (by: 1 | -1) => {
    way.current = by;
    if (n + by < 0) return;
    if (n + by >= STEPS.length) return end();
    setN(n + by);
  };

  // Open the step's page, find what it describes and keep its box current while the page settles.
  // Once it is found, bring it into view if it is off screen and do the step's own action once.
  useEffect(() => {
    if (n === 0) picked = null;
    go(step.at(latest.current));
    setReady(false);
    let waited = 0;
    let found = false;
    let undo: (() => void) | void;
    let showing = 0;
    let landing = 0;
    let reveal = 0;
    const look = () => {
      const el = step.target();
      const rect = el?.getBoundingClientRect();
      if (el && rect && rect.width > 0 && rect.height > 0) {
        if (!found) {
          found = true;
          if (!onScreen(el) && rect.height < window.innerHeight * 0.6) el.scrollIntoView({ block: "center" });
          setFound(n);
          setTravel(true);
          landing = window.setTimeout(() => setTravel(false), 520);
          reveal = window.setTimeout(() => setReady(true), 240);
          showing = window.setTimeout(() => {
            const now = step.target();
            if (now && step.show) undo = step.show(now, latest.current);
          }, 780);
        }
        const now = el.getBoundingClientRect();
        return setBox((was) => (was && was.x === now.x && was.y === now.y && was.width === now.width && was.height === now.height ? was : now));
      }
      waited += 1;
      // It is on the page but not shown (a phone has no graph), or two seconds have gone without
      // it: this screen does not have it. Pass on in the direction of travel.
      if ((el && getComputedStyle(el).display === "none") || waited > 16) {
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
      window.clearTimeout(showing);
      window.clearTimeout(landing);
      window.clearTimeout(reveal);
      window.removeEventListener("resize", look);
      window.removeEventListener("scroll", look, true);
      if (undo) undo();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  // The card goes on the first of the step's sides that has room, and stays inside the window.
  useLayoutEffect(() => {
    const node = card.current;
    // The card keeps its place while it fades out, and is placed anew as it comes back.
    if (!node || !box || !ready) return;
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const top = (document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0) + EDGE;
    const within = (value: number, low: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));
    const x = within(box.left, EDGE, window.innerWidth - w - EDGE);
    const y = within(box.top, top, window.innerHeight - h - EDGE);
    const at: Record<Side, { left: number; top: number } | false> = {
      below: box.bottom + GAP + h <= window.innerHeight - EDGE && { left: x, top: box.bottom + GAP },
      above: box.top - GAP - h >= top && { left: x, top: box.top - GAP - h },
      left: box.left - GAP - w >= EDGE && { left: box.left - GAP - w, top: y },
      right: box.right + GAP + w <= window.innerWidth - EDGE && { left: box.right + GAP, top: y },
    };
    const side = step.sides.find((each) => at[each]);
    // No side has room: the card sits inside its subject, at the foot.
    const where = (side && at[side]) || { left: x, top: within(box.bottom - h - GAP, top, window.innerHeight - h - EDGE) };
    node.style.left = `${Math.round(where.left)}px`;
    node.style.top = `${Math.round(where.top)}px`;
    node.dataset.side = side ?? "over";
  }, [box, n, ready, step.sides]);

  const shown = box !== null && found === n && ready;
  useEffect(() => {
    if (shown) card.current?.querySelector<HTMLElement>(".tour__next")?.focus({ preventScroll: true });
  }, [n, shown]);

  // Escape leaves the tour. Every other key is the page's own, so that the arrows, the number keys
  // and the rest can be tried while the card is up. Enter on Next goes on.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.key !== "Escape") return;
      end();
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });

  if (!box) return null;
  return (
    <>
      <div className="tour-ring" aria-hidden="true" data-travel={travel ? "" : undefined} style={{ left: box.left - 5, top: box.top - 5, width: box.width + 10, height: box.height + 10 }}>
        {/* One pulse each time the ring lands on a new subject. */}
        <span key={found} className="tour-ring__pulse" />
      </div>
      {/* Not a dialog element: the page's keys stay live under it. */}
      <div ref={card} className="tour" role="dialog" aria-modal="false" aria-labelledby="tour-title" data-waiting={shown ? undefined : ""}>
        <p className="tour__dots" role="img" aria-label={`Step ${n + 1} of ${STEPS.length}`}>
          {STEPS.map((each, index) => (
            <span key={each.title} data-on={index === n ? "" : undefined} data-done={index < n ? "" : undefined} />
          ))}
        </p>
        <h2 id="tour-title" className="tour__title">
          {step.title}
        </h2>
        <div className="tour__body">{step.body}</div>
        <p className="tour__yours">
          <span className="tour__try">Try it</span> {step.yours}
        </p>
        <p className="tour__foot">
          <button type="button" className="tour__skip" onClick={end}>
            Skip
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
      </div>
    </>
  );
}
