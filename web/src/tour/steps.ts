// Every step of the guided tour, in order. A step finds what it describes through its `target`
// selectors, tried in order. Its words are in words.ts (TOUR), a title and a caption of a few words:
// what a control does is shown on the page by the step's `demo`, never described at length.

import { href, type PaneView, type Route } from "../router";
import { place } from "../read/place";
import { TOUR } from "../words";

export type Side = "below" | "above" | "left" | "right";

/**
 * One act in a step's demo, and how long the result is held before the next (milliseconds, default
 * 1000). The drawn pointer presses a control, or only rests on a thing where resting is what shows
 * something (a link on the map); it stays there until the next act or the end of the step.
 */
export interface Act {
  press?: string[];
  point?: string[];
  /** A pause before the act, for a step that opens on something to look at first. */
  wait?: number;
  hold?: number;
}

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** The address the step is shown at, given the address in hand. */
  at(route: Route): string;
  /** The step needs that address as written (a claim selected on the map, or none), not only its page. */
  exact?: boolean;
  /** The step shows what resting a pointer on a thing does: passed over where there is no pointer to rest. */
  hover?: boolean;
  /** Selectors tried in order; the first match on screen wins, else the first match. */
  target: string[];
  /** The step's thing can change while the step shows (a demo selects another): keep to the newest. */
  follow?: boolean;
  /** Where the card goes, in order of preference: the first side with room. None: inside its thing, at the foot. */
  sides: Side[];
  /** The step's thing moves about while the step shows: the card keeps its first place while nothing lit comes under it. */
  steady?: boolean;
  /** What a card inside the step's thing must not cover (a map's cards): it takes the corner clear of them. */
  clearOf?: string[];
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

/** The essay being read with one of the pane's tabs open (Context unless named), at the sentence in hand when there is one. */
const reading = (route: Route, pane: PaneView = "notes"): string =>
  route.view === "read" ? href({ view: "read", edition: route.edition, sentence: route.sentence, pane }) : href({ view: "read", edition: place.edition, pane });

const SENTENCE = [".essay .s[data-pin]", ".essay .s[data-follow]", ".essay .s[data-s]"];

// The map's three steps use one claim of Amodei's: it has a link inside its own essay and two to
// OpenAI's. Each selector is followed by one that fits any claim, should the map's claims change.
const CLAIM = '.map-card[data-claim="risk-shapeable"]';
const onClaim = () => href({ view: "map", claim: "risk-shapeable" });
/** The claim that unfolds under it when it is selected. */
const UNDER = '.map-card[data-claim="defensive-work"]';
const PANEL = [".map-panel--claim"];
/** What is drawn on the map: a card over the lit map sits clear of all of it. */
const ON_MAP = [".map-world .map-card", ".map-world .map-word", ".map-world .map-group", ".map-world .map-tree-head"];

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
    id: "notes",
    ...TOUR.notes,
    at: reading,
    target: [".pane"],
    sides: ["left", "above", "below"],
    also: [SENTENCE.slice(0, 2)],
    link: true,
    demo: [
      { press: ['.pane .tabs__tab[data-tab="sources"][aria-selected="false"]'], hold: 2000 },
      { press: ['.pane .tabs__tab[data-tab="notes"][aria-selected="false"]'], hold: 500 },
    ],
  },
  {
    id: "graph",
    ...TOUR.graph,
    at: (route) => reading(route, "graph"),
    target: [".pane .dock"],
    sides: ["left", "above"],
    also: [[".essay .s[data-claim]", ".essay .s[data-claim-point]", ".essay .s[data-pin]"]],
    link: true,
    demo: [
      { press: [".dock .lg__group .claim:not([data-compare]):not([data-here])", ".dock .lg__group .claim:not([data-compare])"], hold: 2300 },
    ],
  },
  {
    id: "mode",
    ...TOUR.mode,
    at: reading,
    target: [".mode-switch"],
    sides: ["left", "below", "above"],
    also: [[".pane__body"], SENTENCE.slice(0, 2)],
    demo: [{ press: ['.mode-switch__side[aria-pressed="false"]:not([disabled])'], hold: 1200 }],
    times: 2,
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
    // Opens on the whole map, both essays lit, then closes in on the claim the pointer selects.
    id: "map",
    ...TOUR.map,
    at: () => href({ view: "map" }),
    exact: true,
    target: [".map-card[data-selected]", ".map-canvas"],
    follow: true,
    sides: ["below", "above", "right", "left"],
    steady: true,
    clearOf: ON_MAP,
    also: [PANEL, [UNDER]],
    link: true,
    linkWords: TOUR.map.line,
    demo: [{ press: [CLAIM + ":not([data-selected])", ".map-card:not([data-selected])"], wait: 800, hold: 1800 }],
  },
  {
    id: "link",
    ...TOUR.link,
    at: onClaim,
    exact: true,
    hover: true,
    target: [".map-word[data-hot]", '.map-word[data-to="race-to-top"]', ".map-word"],
    follow: true,
    sides: ["above", "below", "left", "right"],
    steady: true,
    // The claim at the far end is lit before the pointer arrives, so the card never stands on it.
    also: [PANEL, [".map-card[data-hot]", '.map-card[data-claim="race-to-top"]'], [".map-card[data-selected]"]],
    link: true,
    linkWords: TOUR.link.line,
    demo: [
      { point: ['.map-word[data-to="race-to-top"]', ".map-word:not([data-compare])"], hold: 1700 },
      { point: ['.map-word[data-to="oa-monitoring-trend"]', ".map-word[data-compare]"], hold: 1900 },
    ],
  },
  {
    // The whole map again, lit: Close is pressed and the claims the selection brought out fold away.
    id: "fold",
    ...TOUR.fold,
    at: onClaim,
    exact: true,
    target: [".map-canvas"],
    sides: [],
    steady: true,
    clearOf: ON_MAP,
    also: [[".map-panel--claim .map-panel__close"]],
    demo: [{ press: [".map-panel--claim .map-panel__close"], wait: 500, hold: 1900 }],
  },
  {
    id: "more",
    ...TOUR.more,
    at: reading,
    target: ['.topbar-menu [href*="background"]', ".topbar__more"],
    follow: true,
    sides: ["left", "below"],
    also: [[".topbar-menu"]],
    demo: [{ press: ['.topbar__more[aria-expanded="false"]'], hold: 1800 }],
    leave: ['.topbar__more[aria-expanded="true"]'],
  },
];
