// Every step of the guided tour, in order. A step finds what it describes through its `target`
// selectors, tried in order. Its words are in words.ts (TOUR), a title and a caption of a few words:
// what a control does is shown on the page by the step's `demo`, never described at length.

import { href, type Route } from "../router";
import { place } from "../read/place";
import { TOUR } from "../words";

export type Side = "below" | "above" | "left" | "right";

/** One press in a step's demo, and how long the result is held before the next (milliseconds, default 1000). */
export interface Act {
  press: string[];
  hold?: number;
}

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** The address the step is shown at, given the address in hand. */
  at(route: Route): string;
  /** Show the graph of claims for this step even where the reader has turned it off. */
  graph?: boolean;
  /** Selectors tried in order; the first match on screen wins, else the first match. */
  target: string[];
  /** The step's thing can change while the step shows (a demo selects another): keep to the newest. */
  follow?: boolean;
  /** Where the card goes, in order of preference: the first side with room. None: inside its thing, at the foot. */
  sides: Side[];
  /** Further things lit with the step's own, each found like `target`: what the step's thing changes. */
  also?: string[][];
  /** Draw a line from the first `also` thing to the step's thing, to show that one opens in the other. */
  link?: boolean;
  /** Words printed in a bordered label on that line, where the line is long enough to hold them. */
  linkWords?: string;
  /** What the tour does on the page while the step shows: each act presses the first thing its selectors find. */
  demo?: Act[];
  /** The demo runs this many times (default once). An even number of presses of a switch ends where it began. */
  times?: number;
  /** Pressed when the step is left, to put back what its demo opened (a menu). */
  leave?: string[];
}

/** The essay being read with its notes open, at the sentence in hand when there is one. */
const reading = (route: Route): string =>
  route.view === "read" ? href({ view: "read", edition: route.edition, sentence: route.sentence, pane: "notes" }) : href({ view: "read", edition: place.edition, pane: "notes" });

const SENTENCE = [".essay .s[data-pin]", ".essay .s[data-follow]", ".essay .s[data-s]"];

export const STEPS: TourStep[] = [
  {
    id: "sentence",
    ...TOUR.sentence,
    at: reading,
    target: SENTENCE,
    follow: true,
    sides: ["below", "above", "left"],
    also: [[".pane"]],
    link: true,
    linkWords: TOUR.sentence.line,
    demo: [{ press: [".essay .s[data-s]:not([data-pin]):not([data-follow])"], hold: 1500 }],
  },
  {
    id: "mode",
    ...TOUR.mode,
    at: reading,
    target: [".mode-switch"],
    sides: ["left", "below", "above"],
    demo: [{ press: ['.mode-switch__side[aria-pressed="false"]:not([disabled])'], hold: 1200 }],
    times: 2,
  },
  {
    id: "notes",
    ...TOUR.notes,
    at: reading,
    target: [".pane__body"],
    sides: ["left", "above", "below"],
    also: [SENTENCE.slice(0, 2)],
    link: true,
    demo: [
      { press: ['.asks .ask:not([data-quiet]) .ask__q[aria-expanded="false"]'], hold: 1500 },
      { press: ['.pane .tabs__tab:nth-child(3)[aria-selected="false"]'], hold: 1200 },
      { press: ['.pane .tabs__tab:nth-child(1)[aria-selected="false"]'], hold: 500 },
    ],
  },
  {
    id: "graph",
    ...TOUR.graph,
    at: reading,
    graph: true,
    target: [".dock"],
    sides: ["left", "above"],
    also: [[".essay .s[data-claim]", ".essay .s[data-claim-point]", ".essay .s[data-pin]"]],
    link: true,
    demo: [
      { press: [".dock .lg__group .claim:not([data-compare]):not([data-here])", ".dock .lg__group .claim:not([data-compare])"], hold: 1700 },
      { press: [".pane__back"], hold: 500 },
    ],
  },
  {
    id: "compare",
    ...TOUR.compare,
    at: () => href({ view: "compare" }),
    target: [".pt .pt__row"],
    sides: ["above", "below"],
    also: [[".pt[data-open] .pt__more"]],
    demo: [{ press: ['.pt .pt__row[aria-expanded="false"]'], hold: 1700 }],
  },
  {
    id: "map",
    ...TOUR.map,
    at: () => href({ view: "map" }),
    target: [".map-card[data-selected]", ".map-canvas"],
    follow: true,
    sides: ["below", "above", "right", "left"],
    also: [[".map-panel--claim"]],
    link: true,
    linkWords: TOUR.map.line,
    demo: [{ press: [".map-card:not([data-selected])"], hold: 1800 }],
  },
  {
    id: "background",
    ...TOUR.background,
    at: () => href({ view: "background" }),
    target: [".bg__row"],
    sides: ["below", "above"],
    demo: [{ press: ['.bg__row .bg__head[aria-expanded="false"]'], hold: 1500 }],
  },
  {
    id: "more",
    ...TOUR.more,
    at: () => href({ view: "background" }),
    target: [".topbar__more"],
    sides: ["left", "below"],
    also: [[".topbar-menu"]],
    demo: [{ press: ['.topbar__more[aria-expanded="false"]'], hold: 1800 }],
    leave: ['.topbar__more[aria-expanded="true"]'],
  },
];
