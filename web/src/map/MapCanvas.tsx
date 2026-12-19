// The canvas: both essays' claims as cards on one pan-and-zoom drawing. A card is the topic colour
// bar and the title, as in the small graph beside the essay (graph/LocalGraph.tsx). Cards are
// measured once in a hidden copy at each candidate width, each essay is drawn as a tree with its
// claims grouped under the claim they bear on (tree.ts), and the camera fits the whole drawing
// once on open and again only when asked. A selected claim's links are lit along the tree's lines
// or drawn as curves, with each link's words above the card at its far end (links.ts). The camera
// writes the world's transform directly, so panning and zooming re-render nothing, and an idle
// page changes nothing.
//
// Camera input (drag with a 5px click threshold, wheel and pinch about the pointer, double click,
// + − 0 and the arrow keys) is adapted from the Library reader's FocusGraph
// (quantum-proof-reader web/src/map/FocusGraph.tsx), written here without d3.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { ClaimEdge, EditionId } from "../api";
import { useCorpus } from "../corpus";
import { navigate, useRoute } from "../router";
import { MAP_COMPARE, RELATION } from "../words";
import { PeerGlyph } from "../read/glyphs";
import { reducedMotion } from "../theme";
import { boxInView, clampView, fitBounds, revealBox, zoomPath, travelMs, type Bounds, type View, type Viewport } from "./engine/camera";
import { graphWheel } from "./graphWheel";
import { drawCurves, drawLinks, type DrawnLink, type Link } from "./links";
import { EDITIONS, focusPair, edgeKey, underOf, claimsUnder, FIT_MAX, FOLD_MAX, PAIR_REM, type MapClaim, type MapModel, type Scene } from "./model";
import { chooseShape, drawScene, type Shape } from "./tree";

export interface CameraApi {
  zoomBy(factor: number): void;
  fit(): void;
}

export interface MapFocus {
  cards: ReadonlySet<string>;
  edges: ReadonlySet<string>;
  comparison?: string;
}

interface Props {
  model: MapModel;
  /** The same map with only the claims on show: what is laid out and drawn. */
  layout: MapModel;
  /** The cards whose claims underneath are on show. */
  open: ReadonlySet<string>;
  onFold(id: string): void;
  onFoldAll(edition: EditionId, open: boolean): void;
  selected: string | null;
  pinned: string | null;
  pair?: ClaimEdge;
  focused: boolean;
  focus: MapFocus | null;
  /** Show the facing-pages sign on claims with an editorial comparison. */
  peers: boolean;
  camera: RefObject<CameraApi | null>;
  /** The link under the pointer, by its key, here or in the panel's list; and the way to say which. */
  hot: string | null;
  onHot(key: string | null): void;
  onSelect(id: string): void;
  onBackground(): void;
}

/** Card widths tried, in rem: the layout keeps the one that shows the claims on show best. */
const WIDTHS_REM = [10, 11.5, PAIR_REM, 15, 17, 19.5];
/** Between two links' words over one card, and between the words and the card, in pixels. */
const WORD_GAP = 3;
const WORD_OFF = 3;
const NO_WORDS = new Map<string, { key: string; lines: string[]; w: number; h: number }[]>();
const K_MIN = 0.04;
/** The smallest a card's title may be on screen, in pixels, for the whole drawing to stay in view while a claim is open. */
const WHOLE_PX = 11.5;
const K_MAX = 2.5;
const INSET = 12;
/** Room kept under the drawing for the caption: two lines of small type. */
const CAPTION_REM = 2.9;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

interface CardProps {
  claim: MapClaim;
  peer: boolean;
  author?: string;
  comparison?: boolean;
  other: string;
  selected?: boolean;
  lit?: boolean;
  dimmed?: boolean;
  /** The claim at the other end of the link under the pointer: it is ringed, with its line and its words. */
  hot?: boolean;
  /** For a claim with claims under it: how many are not on show, and whether its own are. */
  fold?: { hidden: number; open: boolean };
  /** An essay's main claim. */
  main?: boolean;
  style?: React.CSSProperties;
  onClick?(): void;
  onFold?(): void;
  onHover?(on: boolean): void;
}

function Card({ claim, peer, author, comparison, other, selected, lit, dimmed, hot, fold, main, style, onClick, onFold, onHover }: CardProps) {
  return (
    <button
      type="button"
      className="claim map-card"
      data-claim={claim.id}
      data-compare={comparison ? "" : undefined}
      data-tone={claim.topic_ids[0]}
      data-selected={selected ? "" : undefined}
      data-lit={lit ? "" : undefined}
      data-dimmed={dimmed ? "" : undefined}
      data-hot={hot ? "" : undefined}
      data-fold={fold ? (fold.open ? "open" : "closed") : undefined}
      data-main={main ? "" : undefined}
      aria-expanded={fold ? fold.open : undefined}
      style={style}
      onClick={(e) => ((e.target as HTMLElement).closest(".map-card__fold") && onFold ? onFold() : onClick?.())}
      onPointerEnter={onHover && (() => onHover(true))}
      onPointerLeave={onHover && (() => onHover(false))}
    >
      {author && <span className="map-card__author" data-essay={claim.edition}>{author}</span>}
      <span className="claim__title">{claim.title}</span>
      {fold && (
        <span className="map-card__fold" title={fold.open ? MAP_COMPARE.foldTip : MAP_COMPARE.unfoldTip(fold.hidden)}>
          {fold.open ? "−" : `+${fold.hidden}`}
        </span>
      )}
      {peer && (
        <span className="map-card__peer" title={MAP_COMPARE.peer(other)}>
          <PeerGlyph size={11} />
          <span className="sr-only">{MAP_COMPARE.peer(other)}</span>
        </span>
      )}
    </button>
  );
}

export const rootSize = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

/** Every card at every candidate width, out of sight, to be measured once the fonts have arrived. */
export function Measurer({ model, widths, at }: { model: MapModel; widths: readonly number[]; at: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={at} className="map-measurer" aria-hidden="true">
      {widths.map((w) => (
        <div key={w} data-width={w}>
          {[...model.claims.values()].map((claim) => (
            <Card key={claim.id} claim={claim} peer={false} other="" style={{ width: w }} />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Each card's height at each width, read from a drawn Measurer. */
export function readHeights(el: HTMLElement): Map<number, Map<string, number>> {
  const out = new Map<number, Map<string, number>>();
  for (const group of el.querySelectorAll<HTMLElement>("[data-width]")) {
    const hs = new Map<string, number>();
    for (const card of group.querySelectorAll<HTMLElement>(".claim")) hs.set(card.dataset.claim!, Math.ceil(card.getBoundingClientRect().height));
    out.set(Number(group.dataset.width), hs);
  }
  return out;
}

export const cardWidths = (unit: number) => WIDTHS_REM.map((r) => Math.round(r * unit));

export function MapCanvas({ model, layout, open, onFold, onFoldAll, selected, focus, pinned, pair, focused, peers, camera, hot, onHot, onSelect, onBackground }: Props) {
  const corpus = useCorpus();
  const route = useRoute();
  const linksOpen = route.view === "map" && route.panel === "links";
  const canvas = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const measurer = useRef<HTMLDivElement>(null);
  const [heights, setHeights] = useState<Map<number, Map<string, number>> | null>(null);
  // The columns and card width chosen for the claims on show. The drawing in hand stays up until
  // the claims now on show have had theirs chosen.
  const [laidOut, setOverview] = useState<{ of: MapModel; shape: Shape; key: string } | null>(null);
  const shapes = useRef(new WeakMap<MapModel, Map<string, Shape>>());
  const [hover, setHover] = useState<string | null>(null);
  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const anim = useRef<number | null>(null);
  // The inspector can sit beside the canvas or below it. Measure the actual
  // space left by the layout, including changes to the toolbar and text size.
  const [size, setSize] = useState("");
  const [unit, setUnit] = useState(rootSize);
  useLayoutEffect(() => {
    const el = canvas.current!;
    const measure = () => {
      setSize(`${el.clientWidth}x${el.clientHeight}`);
      // The site's fluid type can change both line breaks and label widths.
      const next = rootSize();
      if (next !== unit) {
        setHeights(null);
        shapes.current = new WeakMap();
        setOverview(null);
        setUnit(next);
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [unit]);
  const otherName = (claim: MapClaim) => corpus.short(corpus.other(claim.edition));

  // 1. Measure every card at every candidate width, once the fonts have arrived.
  useLayoutEffect(() => {
    if (heights) return;
    let live = true;
    document.fonts.ready.then(() => {
      if (!live || !measurer.current) return;
      setHeights(readHeights(measurer.current));
    });
    return () => {
      live = false;
    };
  }, [heights]);

  const widths = useMemo(() => cardWidths(unit), [unit]);
  const bottom = focused ? 0 : Math.round(CAPTION_REM * unit);

  // ---- The links in hand ------------------------------------------------------------------
  // One claim's links, or the exact pairs of the highlighted comparison. Pointing at a claim
  // previews only its links to the other essay: every link of every claim at once would hide
  // the two arguments.
  const comparison = focus?.comparison;
  const preview = !selected && !comparison && (!focus || peers) ? hover : null;
  const subject = selected ?? preview;
  const drawnOf = laidOut?.of;
  const shown = useMemo(() => new Set(drawnOf ? EDITIONS.flatMap((edition) => drawnOf.byEdition[edition]) : []), [drawnOf]);
  const plan = useMemo(() => {
    if (!comparison && !subject) return [];
    const found = pair && (!pair.comparison_id || comparison === pinned) ? [pair]
      : comparison ? model.pairs.get(comparison) ?? []
      : model.edges.filter((edge) => (edge.from === subject || edge.to === subject) && (!preview || edge.comparison_id));
    // A link is drawn when both its claims are on show; a folded card's count says there are more.
    const touching = focused ? found : found.filter((edge) => shown.has(edge.from) && shown.has(edge.to));
    if (!touching.length) return [];
    const { by } = underOf(model);
    const shared = [touching[0].from, touching[0].to].find((id) => touching.every((edge) => edge.from === id || edge.to === id));
    const hub = comparison ? shared ?? touching[0].from : subject!;
    const reach = new Map<string, number>();
    for (const edge of touching) for (const id of [edge.from, edge.to]) reach.set(id, (reach.get(id) ?? 0) + 1);
    return touching.map((edge) => {
      const point = edge.comparison_id ? model.comparisons.find((row) => row.id === edge.comparison_id) : undefined;
      // The tree draws this link itself when the claim hangs by it: the group's heading names its kind.
      const tree = !focused && by.get(edge.from)?.edge === edge;
      const text = point ? MAP_COMPARE.lineWords(MAP_COMPARE.stance[point.stance], edge.label)
        : focused || tree ? edge.label || MAP_COMPARE.together
        : MAP_COMPARE.kindWords(RELATION[edge.relation].name, edge.label);
      // The words go over the card at the end away from the claim in hand; with no one claim in
      // hand, over the end that fewer of these links reach.
      const at = edge.from === hub ? edge.to : edge.to === hub ? edge.from : reach.get(edge.from)! < reach.get(edge.to)! ? edge.from : edge.to;
      return { key: edgeKey(edge), from: edge.from, to: edge.to, rel: edge.comparison_id ? "comparison" : edge.relation,
        text, reads: edge.reads_as ?? edge.why, arrow: edge.relation !== "complements", comparison: edge.comparison_id,
        hub, other: edge.from === hub ? edge.to : edge.from, at, tree,
        basis: edge.comparison_id ? undefined : MAP_COMPARE.basis[edge.basis](corpus.short(model.claims.get(edge.from)!.edition)) };
    });
  }, [subject, preview, comparison, pair, pinned, model, shown, focused, corpus]);

  const pen = useMemo(() => {
    const size = 0.8125 * unit;
    const ctx = document.createElement("canvas").getContext("2d");
    if (ctx) ctx.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
    return { size, wide: (text: string) => (ctx ? ctx.measureText(text).width : text.length * size * 0.55) };
  }, [unit]);

  // Each link's words, set in lines no wider than the card they stand over.
  const cardW = laidOut?.shape.cardW ?? 0;
  const words = useMemo(() => {
    // The same empty map each time there are no words to place, so pointing at a card redraws nothing.
    if (focused || preview || !cardW || !plan.length) return NO_WORDS;
    const out: typeof NO_WORDS = new Map();
    const pad = Math.round(0.45 * unit);
    for (const link of plan) {
      const lines: string[] = [];
      for (const word of link.text.split(" ")) {
        const last = lines[lines.length - 1];
        if (last !== undefined && pen.wide(`${last} ${word}`) <= cardW - 2 * pad - 2) lines[lines.length - 1] = `${last} ${word}`;
        else lines.push(word);
      }
      const w = Math.min(cardW, Math.ceil(Math.max(...lines.map(pen.wide))) + 2 * pad + 2);
      out.set(link.at, [...(out.get(link.at) ?? []), { key: link.key, lines, w, h: lines.length * Math.round(pen.size * 1.25) + Math.round(0.3 * unit) }]);
    }
    return out;
  }, [plan, focused, preview, cardW, unit, pen]);
  const room = useCallback((id: string) => {
    const row = words.get(id);
    return row ? Math.round(0.35 * unit) + row.reduce((sum, each) => sum + each.h + WORD_GAP, 0) - WORD_GAP + WORD_OFF : 0;
  }, [words, unit]);

  const overview = useMemo(
    () => (laidOut && drawnOf && heights?.has(laidOut.shape.cardW) ? drawScene(drawnOf, shown, laidOut.shape, heights, unit, room) : null),
    [laidOut, drawnOf, heights, shown, unit, room],
  );
  const scene = useMemo(() => {
    if (!focused || !pair || !heights || !size) return overview;
    const [width, height] = size.split("x").map(Number);
    return focusPair(model, pair, heights, { w: width - 2 * INSET, h: height - 2 * INSET }, unit);
  }, [overview, focused, pair, model, heights, size, unit]);

  const viewport = useCallback(
    (): Viewport => {
      const el = canvas.current!;
      return {
        width: el.clientWidth,
        height: el.clientHeight,
        insets: { top: INSET, right: INSET, bottom: INSET + bottom, left: INSET },
      };
    },
    [bottom],
  );

  const apply = useCallback((v: View) => {
    view.current = v;
    if (world.current) world.current.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`;
  }, []);

  const stop = () => {
    if (anim.current !== null) cancelAnimationFrame(anim.current);
    anim.current = null;
  };

  const moveTo = useCallback(
    (target: View, animate: boolean) => {
      stop();
      if (!animate || reducedMotion()) return apply(target);
      const path = zoomPath(view.current, target, viewport());
      const ms = Math.min(travelMs(path.length), 650);
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / ms);
        apply(path.at(ease(t)));
        anim.current = t < 1 ? requestAnimationFrame(step) : null;
      };
      anim.current = requestAnimationFrame(step);
    },
    [apply, viewport],
  );

  const sceneRef = useRef<Scene | null>(null);
  sceneRef.current = scene;
  const clamp = useCallback((v: View) => (sceneRef.current ? clampView(v, sceneRef.current.bounds, viewport()) : v), [viewport]);

  const fit = useCallback(
    (animate: boolean) => {
      const s = sceneRef.current;
      if (s) moveTo(fitBounds(s.bounds, viewport(), { min: K_MIN, max: (sceneRef.current ?? scene)?.cap ?? FIT_MAX }), animate);
    },
    [moveTo, viewport],
  );

  const zoomBy = useCallback(
    (factor: number, px?: number, py?: number) => {
      stop();
      const v = view.current;
      const vp = viewport();
      const x0 = px ?? vp.width / 2;
      const y0 = py ?? vp.height / 2;
      const k = Math.min(K_MAX, Math.max(K_MIN, v.k * factor));
      apply(clamp({ k, x: x0 - ((x0 - v.x) * k) / v.k, y: y0 - ((y0 - v.y) * k) / v.k }));
    },
    [apply, clamp, viewport],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      stop();
      const v = view.current;
      apply(clamp({ ...v, x: v.x + dx, y: v.y + dy }));
    },
    [apply, clamp],
  );

  /** Bring a card fully into the part of the canvas the panel leaves clear, moving as little as possible. */
  const reveal = useCallback(
    (id: string, animate: boolean) => {
      const box = sceneRef.current?.boxes.get(id);
      if (!box) return;
      const pad = 10;
      const b: Bounds = { x0: box.x - pad, y0: box.y - pad, x1: box.x + box.w + pad, y1: box.y + box.h + pad };
      const next = revealBox(b, viewport(), view.current, K_MIN);
      if (next) moveTo(next, animate);
    },
    [moveTo, viewport],
  );

  useEffect(() => {
    camera.current = { zoomBy: (f) => zoomBy(f), fit: () => fit(true) };
    return () => {
      camera.current = null;
    };
  }, [camera, zoomBy, fit]);

  // 2. Choose the columns once the cards are measured, and again when the claims on show or the
  // window change.
  useLayoutEffect(() => {
    if (!heights || focused || !canvas.current || !size) return;
    const vp = viewport();
    // For the canvas as it is, beside an open panel too: what a selected claim puts on show goes
    // again when it closes, so the drawing is made for the room it has now.
    const avail = { w: vp.width - vp.insets.left - vp.insets.right, h: vp.height - vp.insets.top - vp.insets.bottom };
    const key = `${avail.w}x${avail.h}@${unit}`;
    if (laidOut?.of === layout && laidOut.key === key) return;
    // A set of claims shown before, on a canvas this size, keeps the drawing it had.
    let kept = shapes.current.get(layout);
    if (!kept) shapes.current.set(layout, (kept = new Map()));
    let made = kept.get(key);
    if (!made) kept.set(key, (made = chooseShape(layout, new Set(EDITIONS.flatMap((edition) => layout.byEdition[edition])), heights, avail, unit, layout === model ? FIT_MAX : FOLD_MAX)));
    setOverview({ of: layout, shape: made, key });
  }, [heights, laidOut, focused, layout, model, unit, viewport, size]);

  // Keep both ends of a comparison in view. When a claim is selected, frame
  // all its neighbours together so the panel cannot cover the other essay.
  const fitted = useRef<unknown>(null);
  useLayoutEffect(() => {
    if (!scene) return;
    // The overview and the two-card layout have different coordinate systems. Room made over a
    // card for a link's words moves the cards under it down a little: the same drawing still.
    const drawing = focused ? scene : laidOut?.shape;
    const first = fitted.current !== drawing;
    fitted.current = drawing;
    if (focused) {
      moveTo(fitBounds(scene.bounds, viewport(), { min: K_MIN, max: (sceneRef.current ?? scene)?.cap ?? FIT_MAX }), false);
      return;
    }
    const whole = fitBounds(scene.bounds, viewport(), { min: K_MIN, max: (sceneRef.current ?? scene)?.cap ?? FIT_MAX });
    // A new drawing is fitted at once. A move still running was aimed at the drawing before it.
    if (first) {
      stop();
      apply(whole);
    }
    // With a claim or a comparison open, the whole drawing stays in view beside the panel for as
    // long as its titles are a size to read: no card is cut off and the reader keeps their place.
    if ((selected || pinned) && whole.k >= WHOLE_PX / (0.9375 * unit)) {
      if (first) return;
      const held = pair ? [pair] : pinned ? model.pairs.get(pinned) ?? [] : model.edges.filter((edge) => edge.from === selected || edge.to === selected);
      const cards = [selected, ...held.flatMap((edge) => [edge.from, edge.to])].map((id) => (id ? scene.boxes.get(id) : undefined)).filter((c): c is NonNullable<typeof c> => !!c);
      if (!cards.length) return;
      const bounds = {
        x0: Math.min(...cards.map((c) => c.x)), x1: Math.max(...cards.map((c) => c.x + c.w)),
        y0: Math.min(...cards.map((c) => c.y)), y1: Math.max(...cards.map((c) => c.y + c.h)),
      };
      if (!boxInView(bounds, viewport(), view.current)) moveTo(whole, true);
      return;
    }
    // On a drawing too large for that, a card chosen by an address or a click is brought up to
    // reading size: it and the cards it links to, nearest first, as many as fit whole at titles
    // of 14px or more. With the Links tab open the links are the subject, so the camera frames
    // every link of the card instead.
    if (selected && !pair && !pinned && !linksOpen) {
      const chosen = scene.boxes.get(selected);
      if (chosen) {
        const vp = viewport();
        const readable = 14 / (0.9375 * unit);
        const room = { w: vp.width - vp.insets.left - vp.insets.right, h: vp.height - vp.insets.top - vp.insets.bottom };
        const pad = 24;
        const around = (cards: { x: number; y: number; w: number; h: number }[]): Bounds => ({
          x0: Math.min(...cards.map((c) => c.x)) - pad, x1: Math.max(...cards.map((c) => c.x + c.w)) + pad,
          y0: Math.min(...cards.map((c) => c.y)) - pad, y1: Math.max(...cards.map((c) => c.y + c.h)) + pad,
        });
        const centre = (c: { x: number; y: number; w: number; h: number }) => [c.x + c.w / 2, c.y + c.h / 2];
        const [cx, cy] = centre(chosen);
        const linked = model.edges
          .filter((edge) => edge.from === selected || edge.to === selected)
          .map((edge) => scene.boxes.get(edge.from === selected ? edge.to : edge.from))
          .filter((c): c is NonNullable<typeof c> => !!c)
          .sort((a, b) => Math.hypot(centre(a)[0] - cx, centre(a)[1] - cy) - Math.hypot(centre(b)[0] - cx, centre(b)[1] - cy));
        let shown = [chosen];
        for (const card of linked) {
          const b = around([...shown, card]);
          if ((b.x1 - b.x0) * readable <= room.w && (b.y1 - b.y0) * readable <= room.h) shown = [...shown, card];
        }
        const bounds = around(shown);
        if (view.current.k >= readable - 0.001 && boxInView(bounds, vp, view.current)) return;
        moveTo(fitBounds(bounds, vp, { min: readable, max: Math.max(1, view.current.k) }), !first);
        return;
      }
    }
    const edges = pair ? [pair] : pinned ? model.pairs.get(pinned) ?? []
      : selected ? model.edges.filter((edge) => edge.from === selected || edge.to === selected) : [];
    if (!edges.length) {
      if (selected) reveal(selected, !first);
      else if (!first) fit(true);
      return;
    }
    const cards = edges.flatMap((e) => [scene.boxes.get(e.from), scene.boxes.get(e.to)]).filter((c): c is NonNullable<typeof c> => !!c);
    if (!cards.length) return;
    const bounds = {
      x0: Math.min(...cards.map((c) => c.x)) - 30, x1: Math.max(...cards.map((c) => c.x + c.w)) + 30,
      y0: Math.min(...cards.map((c) => c.y)) - 60, y1: Math.max(...cards.map((c) => c.y + c.h)) + 60,
    };
    const next = pinned || edges.some((e) => e.comparison_id)
      ? fitBounds(bounds, viewport(), { min: K_MIN, max: 1 })
      : revealBox(bounds, viewport(), view.current, K_MIN);
    if (next) moveTo(next, !first);
  }, [scene, laidOut, focused, pinned, pair, selected, model, size, viewport, moveTo, reveal, fit, apply, unit, linksOpen]);

  useEffect(() => stop, []);

  // ---- Pointer and keys -------------------------------------------------------------------
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; far: boolean } | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; k: number } | null>(null);
  const suppressClick = useRef(false);
  const pressing = useRef(false);
  const local = (e: { clientX: number; clientY: number }) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    pressing.current = true;
    if (e.pointerType === "touch") touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), k: view.current.k };
      drag.current = null;
      return;
    }
    if (e.button !== 0) return;
    stop();
    drag.current = { x: e.clientX, y: e.clientY, vx: view.current.x, vy: view.current.y, far: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      const mid = local({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 });
      zoomBy((pinch.current.k * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.dist / view.current.k, mid.x, mid.y);
      return;
    }
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.far && Math.hypot(dx, dy) < 5) return;
    if (!d.far) {
      d.far = true;
      canvas.current!.setPointerCapture(e.pointerId);
      canvas.current!.classList.add("is-panning");
    }
    apply(clamp({ ...view.current, x: d.vx + dx, y: d.vy + dy }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pressing.current = false;
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) pinch.current = null;
    const d = drag.current;
    drag.current = null;
    if (d?.far) {
      suppressClick.current = true;
      window.setTimeout(() => (suppressClick.current = false), 0);
      if (canvas.current!.hasPointerCapture(e.pointerId)) canvas.current!.releasePointerCapture(e.pointerId);
      canvas.current!.classList.remove("is-panning");
    }
  };
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const gesture = graphWheel(e, el);
      if ("zoom" in gesture) {
        const p = local(e);
        zoomBy(gesture.zoom, p.x, p.y);
      } else panBy(gesture.panX, 0);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomBy, panBy]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 160 : 60;
    const pans: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (pans[e.key]) panBy(...pans[e.key]);
    else if (e.key === "+" || e.key === "=") zoomBy(1.2);
    else if (e.key === "-" || e.key === "_" || e.key === "−") zoomBy(1 / 1.2);
    else if (e.key === "0") fit(true);
    else return;
    e.preventDefault();
  };
  // A transformed drawing cannot scroll a focused card into view: the camera brings it in.
  const onFocus = (e: React.FocusEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>(".claim")?.dataset.claim;
    if (id) setHover(id);
    // A link's words stand over a card: bringing that card in brings them in.
    const over = id ?? (e.target as HTMLElement).closest<HTMLElement>(".map-word")?.dataset.over;
    if (over && !pressing.current) reveal(over, true);
  };
  // The browser scrolls a clipped box to show a focused thing inside it. Only the camera moves this drawing.
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollLeft || el.scrollTop) el.scrollTo(0, 0);
  };
  const onBlur = (e: React.FocusEvent) => {
    if ((e.target as HTMLElement).closest(".claim")) setHover(null);
  };
  const onDoubleClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const p = local(e);
    zoomBy(1.6, p.x, p.y);
  };
  const onClickCapture = (e: React.MouseEvent) => {
    if (!suppressClick.current) return;
    e.stopPropagation();
    e.preventDefault();
  };
  const onClick = (e: React.MouseEvent) => {
    if (!(e.target as HTMLElement).closest("button")) onBackground();
  };

  // ---- Drawing ----------------------------------------------------------------------------
  const order = useMemo(() => {
    if (!scene) return [];
    // Two unequal cards are vertically centred. Keep the order of the link
    // even when the second card's top edge sits higher than the first.
    if (focused) return [...scene.boxes.keys()];
    // Tab order: each essay in turn, column by column, down each column.
    const ed = (id: string) => (model.claims.get(id)!.edition === "amodei" ? 0 : 1);
    const lane = (id: string) => scene.lanes.get(id)?.x0 ?? 0;
    const main = (id: string) => Number(model.roots[model.claims.get(id)!.edition] !== id);
    return [...scene.boxes.keys()].sort((a, b) => ed(a) - ed(b) || main(a) - main(b) || lane(a) - lane(b) || scene.boxes.get(a)!.y - scene.boxes.get(b)!.y);
  }, [scene, model, focused]);

  // Where each link in hand is drawn: lit along the tree's own line, or as a curve from card to
  // card. In the two-card view it is one curve with its words on it.
  type Shown = Link & { other: string; at: string; tree: boolean; d: string; head: string | null; label?: DrawnLink["label"] };
  const links = useMemo<Shown[]>(() => {
    if (!scene || !plan.length) return [];
    if (focused) {
      const wide = (text: string, arrow: boolean) => Math.ceil(pen.wide(text) + pen.size * (arrow ? 2.2 : 1.1));
      return drawLinks(plan[0].hub, plan, scene.boxes, wide, Math.round(2 * unit)).map((link) => ({ ...link, at: link.other, tree: false }));
    }
    const curves = drawCurves(plan[0].hub, plan.filter((link) => !link.tree), scene.boxes, scene.lanes, unit);
    const lines = new Map(scene.wires.map((wire) => [wire.key, wire.d]));
    return plan.flatMap((link) => {
      const d = link.tree ? lines.get(link.key) : curves.get(link.key)?.d;
      return d ? [{ ...link, d, head: link.tree ? null : curves.get(link.key)!.head }] : [];
    });
  }, [plan, scene, focused, unit, pen]);
  // The words of each link, stacked in the room kept over their card.
  const tabs = useMemo(() => {
    const out = new Map<string, { x: number; y: number; w: number; h: number; lines: string[] }>();
    if (!scene) return out;
    for (const [id, row] of words) {
      const keep = scene.rooms.get(id);
      if (!keep) continue;
      let y = keep.y + keep.h - WORD_OFF;
      for (const each of [...row].reverse()) {
        y -= each.h;
        out.set(each.key, { x: keep.x, y, w: each.w, h: each.h, lines: each.lines });
        y -= WORD_GAP;
      }
    }
    return out;
  }, [scene, words]);
  const direct = links.length > 0 && (!!preview || (!!focus && links.every((link) => focus.cards.has(link.from) && focus.cards.has(link.to))));
  // The link under the pointer: its words here, the card at its other end, or its row in the panel.
  const pointed = direct ? links.find((link) => link.key === hot) : undefined;
  const linkTo = (id: string) => (direct ? links.find((link) => link.other === id || (comparison && (link.from === id || link.to === id))) : undefined);

  let svg: ReactNode = null;
  if (scene && !focused) {
    const litEdge = (key: string) => !direct && !!focus?.edges.has(key);
    const [first, second] = scene.trees.map((tree) => tree.frame);
    const across = second.y - scene.headH - scene.treeGap / 2;
    const down = first.x + first.w + scene.treeGap / 2;
    svg = (
      <svg className="map-wires" width={scene.bounds.x1} height={scene.bounds.y1} viewBox={`0 0 ${scene.bounds.x1} ${scene.bounds.y1}`} aria-hidden="true">
        {scene.stacked
          ? <line className="map-divider" x1={0} x2={scene.bounds.x1} y1={across} y2={across} />
          : <line className="map-divider" x1={down} x2={down} y1={4} y2={scene.bounds.y1} />}
        {scene.lines.map((line) => (
          <path key={line.key} className="map-line" data-dimmed={focus ? "" : undefined} d={line.d} />
        ))}
        {scene.wires.filter((wire) => litEdge(wire.key)).map((wire) => (
          <path key={wire.key} className="wire" data-lit="" d={wire.d} />
        ))}
      </svg>
    );
  }

  // With a claim selected, the panel beside the map gives the pointed-at link, so it is not said twice here.
  const caption = pointed ? (selected ? null : pointed.reads) : hover ? model.claims.get(hover)?.text : null;

  return (
    <div
      ref={canvas}
      className="map-canvas"
      tabIndex={0}
      role="group"
      aria-label={focused ? (pair?.comparison_id ? MAP_COMPARE.canvasPair : MAP_COMPARE.canvasLink) : MAP_COMPARE.canvas}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      onScroll={onScroll}
      onDoubleClick={onDoubleClick}
      onClickCapture={onClickCapture}
      onClick={onClick}
    >
      {!heights && <Measurer model={model} widths={widths} at={measurer} />}
      {scene && (
        <div ref={world} className="map-world">
          {svg}
          {/* The links in hand are drawn under the cards: a curve on its way between two cards passes behind any card in between, and no title is struck through. */}
          {direct && (
            <svg className="map-links" width={scene.bounds.x1} height={scene.bounds.y1} viewBox={`0 0 ${scene.bounds.x1} ${scene.bounds.y1}`} aria-hidden="true">
              {links.map((link) => (
                <g key={link.key} data-hot={pointed?.key === link.key ? "" : undefined} data-quiet={pointed && pointed.key !== link.key ? "" : undefined}>
                  <path className="wire" data-rel={link.tree ? undefined : link.rel === "comparison" || link.rel === "complements" ? link.rel : undefined} data-lit="" d={link.d} />
                  {link.head && <path className="wire-head" data-lit="" d={link.head} />}
                </g>
              ))}
            </svg>
          )}
          {scene.trees.map((t) => (
            <h2 key={t.edition} className="map-tree-head" style={{ left: t.frame.x, top: t.frame.y - scene.headH, width: t.frame.w, height: scene.headH }}>
              {corpus.short(t.edition)}’s essay
              <span className="map-tree-head__count">{MAP_COMPARE.shown(t.count, model.byEdition[t.edition].length)}</span>
              {(() => {
                const all = t.count >= model.byEdition[t.edition].length;
                return (
                  <button type="button" className="map-tree-head__fold" onClick={() => onFoldAll(t.edition, !all)}>
                    {all ? MAP_COMPARE.foldAll : MAP_COMPARE.showAll}
                  </button>
                );
              })()}
            </h2>
          ))}
          {!focused && scene.labels.map((label) => (
            <span key={label.key} className="map-group" style={{ left: label.x, top: label.y, height: label.h }}><span>{RELATION[label.rel].below}</span></span>
          ))}
          {order.map((id) => {
            const claim = model.claims.get(id)!;
            const box = scene.boxes.get(id)!;
            const under = !focused && underOf(model).kids.has(id);
            // The claims folded away under this card: each claim under it that is not on show, with all under that one.
            const hidden = under ? (underOf(model).kids.get(id) ?? []).reduce((n, kid) => n + (scene.boxes.has(kid) ? 0 : 1 + claimsUnder(model, kid).size), 0) : 0;
            // Pointing at a card keeps it and the cards its blue lines reach; every other card greys out.
            const near = !!preview && direct;
            const on = near ? id === preview || !!linkTo(id) : !!focus?.cards.has(id);
            return (
              <Card
                key={id}
                claim={claim}
                author={focused ? corpus.short(claim.edition) : undefined}
                peer={peers && claim.comparisons.length > 0}
                other={otherName(claim)}
                selected={selected === id}
                lit={on && selected !== id}
                dimmed={(near || !!focus) && !on}
                comparison={!!linkTo(id)?.comparison || (direct && preview === id)}
                hot={pointed?.other === id || (!!comparison && (pointed?.from === id || pointed?.to === id))}
                fold={under && (hidden > 0 || open.has(id)) ? { hidden, open: open.has(id) } : undefined}
                main={!focused && model.roots[claim.edition] === id}
                style={{ left: box.x, top: box.y, width: box.w, height: box.h, ...(scene.stems.has(id) ? { "--stem": `${scene.stems.get(id)}px` } : null) } as React.CSSProperties}
                onClick={() => onSelect(id)}
                onFold={() => onFold(id)}
                onHover={(on) => {
                  setHover((h) => (on ? id : h === id ? null : h));
                  const link = linkTo(id);
                  if (link) onHot(on ? link.key : null);
                }}
              />
            );
          })}
          {direct &&
            links.map((link) => {
              const tab = tabs.get(link.key);
              const label = link.label;
              if (!tab && !label) return null;
              return (
              <button
                key={link.key}
                type="button"
                className="map-word"
                data-to={link.other}
                data-over={tab ? link.at : undefined}
                data-hot={pointed?.key === link.key ? "" : undefined}
                data-quiet={pointed && pointed.key !== link.key ? "" : undefined}
                data-plain={link.arrow ? undefined : ""}
                data-compare={link.comparison}
                data-preview={preview ? "" : undefined}
                tabIndex={preview ? -1 : undefined}
                aria-label={link.comparison ? link.text + ". " + model.comparisons.find((row) => row.id === link.comparison)?.title
                  : pair ? link.text + ". " + MAP_COMPARE.links : MAP_COMPARE.labelFor(link.text, model.claims.get(link.other)!.title)}
                style={tab ? { left: tab.x, top: tab.y, width: tab.w, height: tab.h }
                  : { left: label!.x - label!.w / 2, top: label!.y - label!.h / 2, width: label!.w, height: label!.h }}
                title={pair && !link.comparison ? MAP_COMPARE.links : link.reads}
                onClick={() => link.comparison ? navigate({
                  view: "compare", row: link.comparison, pair: link.key,
                  test: route.view === "map" && route.pair === link.key && route.test,
                }) : selected && navigate({ view: "map", panel: "links", claim: selected, link: pair ? undefined : link.other })}
                onFocus={() => onHot(link.key)}
                onBlur={() => onHot(null)}
                onPointerEnter={() => onHot(link.key)}
                onPointerLeave={() => onHot(null)}
              >
                {tab ? tab.lines.map((line, i) => <span key={i}>{i ? " " : ""}{line}</span>) : link.text}
                {label && link.arrow && (
                  <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" style={{ transform: `rotate(${Math.round(label.turn)}deg)` }}>
                    <path d="M1.5 6h8.2M6.6 2.6 10 6 6.6 9.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
              );
            })}
        </div>
      )}
      {!focused && <p className="map-caption" aria-live="polite" style={{ right: INSET }}>
        {caption}
        {pointed?.basis && !selected && <span className="map-caption__basis"> {pointed.basis}</span>}
      </p>}
    </div>
  );
}
