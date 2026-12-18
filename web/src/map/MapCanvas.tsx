// The canvas: both essays' claims as cards on one pan-and-zoom drawing with one SVG layer of
// arrows. A card is the topic colour bar and the title, as in the small graph beside the essay
// (graph/LocalGraph.tsx). Cards are measured once in a hidden copy at each candidate width, the
// two trees are laid out by the Library's engine (model.ts, engine/), and the camera fits the whole
// drawing once on open and again only when asked. The camera writes the world's transform
// directly, so panning and zooming re-render nothing, and an idle page changes nothing.
//
// Camera input (drag with a 5px click threshold, wheel and pinch about the pointer, double click,
// + − 0 and the arrow keys) is adapted from the Library reader's FocusGraph
// (quantum-proof-reader web/src/map/FocusGraph.tsx), written here without d3.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { ClaimEdge, EditionId } from "../api";
import { useCorpus } from "../corpus";
import { navigate, useRoute } from "../router";
import { MAP_COMPARE } from "../words";
import { PeerGlyph } from "../read/glyphs";
import { reducedMotion } from "../theme";
import { boxInView, clampView, fitBounds, revealBox, zoomPath, travelMs, type Bounds, type View, type Viewport } from "./engine/camera";
import { graphWheel } from "./graphWheel";
import { drawLinks, type Link } from "./links";
import { chooseScene, focusPair, edgeKey, underOf, claimsUnder, FIT_MAX, FOLD_MAX, type MapClaim, type MapModel, type Scene } from "./model";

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

/** Card widths tried, in rem: the layout keeps the one that lets the whole map fit largest. */
const WIDTHS_REM = [7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12, 13];
const K_MIN = 0.04;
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
  style?: React.CSSProperties;
  onClick?(): void;
  onFold?(): void;
  onHover?(on: boolean): void;
}

function Card({ claim, peer, author, comparison, other, selected, lit, dimmed, hot, fold, style, onClick, onFold, onHover }: CardProps) {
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
  const [laidOut, setOverview] = useState<{ of: MapModel; scene: Scene } | null>(null);
  // The drawing in hand stays up until the claims now on show have been laid out.
  const overview = laidOut?.scene ?? null;
  const scenes = useRef(new WeakMap<MapModel, Map<string, Scene>>());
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
        scenes.current = new WeakMap();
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

  // 2. Lay out once the cards are measured, for the canvas as it is now (the panel closed).
  useLayoutEffect(() => {
    if (!heights || laidOut?.of === layout || focused || !canvas.current) return;
    const vp = viewport();
    const avail = { w: vp.width - vp.insets.left - vp.insets.right, h: vp.height - vp.insets.top - vp.insets.bottom };
    // A set of claims shown before, on a canvas this size, keeps the drawing it had.
    let kept = scenes.current.get(layout);
    if (!kept) scenes.current.set(layout, (kept = new Map()));
    const key = `${avail.w}x${avail.h}@${unit}`;
    let made = kept.get(key);
    // Titles are 0.9375rem; 12.5px on screen is the smallest a title may be.
    if (!made) kept.set(key, (made = chooseScene(layout, heights, avail, unit, 12.5 / (0.9375 * unit), layout === model ? FIT_MAX : FOLD_MAX)));
    setOverview({ of: layout, scene: made });
  }, [heights, laidOut, focused, layout, unit, viewport]);

  // Keep both ends of a comparison in view. When a claim is selected, frame
  // all its neighbours together so the panel cannot cover the other essay.
  const fitted = useRef<Scene | null>(null);
  useLayoutEffect(() => {
    if (!scene) return;
    // The overview and the two-card layout have different coordinate systems.
    const first = fitted.current !== scene;
    fitted.current = scene;
    if (focused) {
      moveTo(fitBounds(scene.bounds, viewport(), { min: K_MIN, max: (sceneRef.current ?? scene)?.cap ?? FIT_MAX }), false);
      return;
    }
    if (first) apply(fitBounds(scene.bounds, viewport(), { min: K_MIN, max: (sceneRef.current ?? scene)?.cap ?? FIT_MAX }));
    // A card chosen by an address or a click is brought up to reading size: it and the cards it
    // links to, nearest first, as many as fit whole at titles of 14px or more. With the Links tab
    // open the links are the subject, so the camera frames every link of the card instead, as before.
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
  }, [scene, focused, pinned, pair, selected, model, size, viewport, moveTo, reveal, fit, apply, unit, linksOpen]);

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
    if (id && !pressing.current) reveal(id, true);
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
    // Tab order: each essay in turn, row by row, left to right.
    const ed = (id: string) => (model.claims.get(id)!.edition === "amodei" ? 0 : 1);
    return [...scene.boxes.keys()].sort((a, b) => ed(a) - ed(b) || scene.boxes.get(a)!.y - scene.boxes.get(b)!.y || scene.boxes.get(a)!.x - scene.boxes.get(b)!.x);
  }, [scene, model, focused]);

  // Show one claim’s neighbourhood or the exact pairs for the highlighted comparison.
  const comparison = focus?.comparison;
  // Preview only the hovered claim's cross-essay lines on the overview. Drawing
  // all of them at once would hide the two arguments beneath crossing lines.
  const preview = !selected && !comparison && (!focus || peers) ? hover : null;
  const subject = selected ?? preview;
  const links = useMemo(() => {
    if (!scene || (!comparison && !subject)) return [];
    const found = pair && (!pair.comparison_id || comparison === pinned) ? [pair]
      : comparison ? model.pairs.get(comparison) ?? []
      : model.edges.filter((edge) => (edge.from === subject || edge.to === subject) && (!preview || edge.comparison_id));
    // A link is drawn when both its claims are on show; a folded card's count says there are more.
    const touching = found.filter((edge) => scene.boxes.has(edge.from) && scene.boxes.has(edge.to));
    if (!touching.length) return [];
    const list: Link[] = touching.map((edge) => {
      const arrow = edge.relation !== "complements";
      const point = edge.comparison_id ? model.comparisons.find((row) => row.id === edge.comparison_id) : undefined;
      const text = point ? MAP_COMPARE.lineWords(MAP_COMPARE.stance[point.stance], edge.label) : edge.label || MAP_COMPARE.together;
      return { key: edgeKey(edge), from: edge.from, to: edge.to, rel: edge.comparison_id ? "comparison" : edge.relation,
        text, reads: edge.reads_as ?? edge.why, arrow, comparison: edge.comparison_id,
        basis: edge.comparison_id ? undefined : MAP_COMPARE.basis[edge.basis](corpus.short(model.claims.get(edge.from)!.edition)) };
    });
    const size = 0.8125 * unit;
    const pen = document.createElement("canvas").getContext("2d");
    if (pen) pen.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
    const wide = (text: string, arrow: boolean) => Math.ceil((pen ? pen.measureText(text).width : text.length * size * 0.55) + size * (arrow ? 2.2 : 1.1));
    const shared = [list[0].from, list[0].to].find((id) => list.every((link) => link.from === id || link.to === id));
    return drawLinks(comparison ? shared ?? list[0].from : subject!, list, scene.boxes, wide, Math.round(focused ? 2 * unit : size * 1.5));
  }, [subject, preview, comparison, pair, pinned, scene, model, unit, focused, corpus]);
  const direct = links.length > 0 && (!!preview || (!!focus && links.every((link) => focus.cards.has(link.from) && focus.cards.has(link.to))));
  // The link under the pointer: its words here, the card at its other end, or its row in the panel.
  const pointed = direct ? links.find((link) => link.key === hot) : undefined;
  const linkTo = (id: string) => (direct ? links.find((link) => link.other === id || (comparison && (link.from === id || link.to === id))) : undefined);

  let svg: ReactNode = null;
  if (scene && !focused) {
    const litEdge = (key: string) => !direct && !!focus?.edges.has(key);
    const wires = [...scene.wires].sort((a, b) => Number(litEdge(a.key)) - Number(litEdge(b.key)));
    const divider = scene.trees[0].frame.x + scene.trees[0].frame.w + scene.treeGap / 2;
    svg = (
      <svg className="map-wires" width={scene.bounds.x1} height={scene.bounds.y1} viewBox={`0 0 ${scene.bounds.x1} ${scene.bounds.y1}`} aria-hidden="true">
        <line className="map-divider" x1={divider} x2={divider} y1={4} y2={scene.bounds.y1} />
        {wires.map((w) => (
          <path key={w.key} className="wire" data-rel={w.rel} data-lit={litEdge(w.key) ? "" : undefined} data-dimmed={focus && !litEdge(w.key) ? "" : undefined} d={w.d} />
        ))}
        {scene.heads.map((h) => {
          const lit = h.edges.some(litEdge);
          return <path key={h.key} className="wire-head" data-lit={lit ? "" : undefined} data-dimmed={focus && !lit ? "" : undefined} d={h.d} />;
        })}
      </svg>
    );
  }

  const caption = pointed ? pointed.reads : hover ? model.claims.get(hover)?.text : null;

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
      onDoubleClick={onDoubleClick}
      onClickCapture={onClickCapture}
      onClick={onClick}
    >
      {!heights && <Measurer model={model} widths={widths} at={measurer} />}
      {scene && (
        <div ref={world} className="map-world">
          {svg}
          {scene.trees.map((t) => (
            <h2 key={t.edition} className="map-tree-head" style={{ left: t.frame.x, width: t.frame.w, height: scene.headH }}>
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
          {order.map((id) => {
            const claim = model.claims.get(id)!;
            const box = scene.boxes.get(id)!;
            const under = !focused && underOf(model).kids.has(id);
            const hidden = under ? [...claimsUnder(model, id)].filter((c) => !scene.boxes.has(c)).length : 0;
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
                style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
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
          {direct && (
            <svg className="map-links" width={scene.bounds.x1} height={scene.bounds.y1} viewBox={`0 0 ${scene.bounds.x1} ${scene.bounds.y1}`} aria-hidden="true">
              {links.map((link) => (
                <g key={link.key} data-hot={pointed?.key === link.key ? "" : undefined} data-quiet={pointed && pointed.key !== link.key ? "" : undefined}>
                  <path className="wire" data-rel={link.rel} data-lit="" d={link.d} />
                  {link.head && <path className="wire-head" data-lit="" d={link.head} />}
                </g>
              ))}
            </svg>
          )}
          {direct &&
            links.map((link) => (
              <button
                key={link.key}
                type="button"
                className="map-word"
                data-hot={pointed?.key === link.key ? "" : undefined}
                data-quiet={pointed && pointed.key !== link.key ? "" : undefined}
                data-plain={link.arrow ? undefined : ""}
                data-compare={link.comparison}
                data-preview={preview ? "" : undefined}
                tabIndex={preview ? -1 : undefined}
                aria-label={link.comparison ? link.text + ". " + model.comparisons.find((row) => row.id === link.comparison)?.title
                  : pair ? link.text + ". " + MAP_COMPARE.links : MAP_COMPARE.labelFor(link.text, model.claims.get(link.other)!.title)}
                style={{ left: link.label.x - link.label.w / 2, top: link.label.y - link.label.h / 2, width: link.label.w, height: link.label.h }}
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
                {link.text}
                {link.arrow && (
                  <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" style={{ transform: `rotate(${Math.round(link.label.turn)}deg)` }}>
                    <path d="M1.5 6h8.2M6.6 2.6 10 6 6.6 9.4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
            ))}
        </div>
      )}
      {!focused && <p className="map-caption" aria-live="polite" style={{ right: INSET }}>
        {caption}
        {pointed?.basis && <span className="map-caption__basis"> {pointed.basis}</span>}
      </p>}
    </div>
  );
}
