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
import { useCorpus } from "../corpus";
import { PeerGlyph } from "../read/glyphs";
import { reducedMotion } from "../theme";
import { clampView, fitBounds, revealBox, zoomPath, travelMs, type Bounds, type View, type Viewport } from "./engine/camera";
import { graphWheel } from "./graphWheel";
import { chooseScene, edgeKey, FIT_MAX, type MapClaim, type MapModel, type Scene } from "./model";

export interface CameraApi {
  zoomBy(factor: number): void;
  fit(): void;
}

export interface MapFocus {
  cards: ReadonlySet<string>;
  edges: ReadonlySet<string>;
}

interface Props {
  model: MapModel;
  selected: string | null;
  focus: MapFocus | null;
  /** Show the facing-pages sign on claims the other essay also addresses. */
  peers: boolean;
  /** The width the panel covers at the canvas's right edge, 0 when it is closed. */
  cover: number;
  /** Changes when the map should be framed again for the space the panel leaves. */
  fitKey: number;
  camera: RefObject<CameraApi | null>;
  onSelect(id: string): void;
  onBackground(): void;
}

/** Card widths tried, in rem: the layout keeps the one that lets the whole map fit largest. */
const WIDTHS_REM = [7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12, 13];
const K_MIN = 0.12;
const K_MAX = 2.5;
const INSET = 12;
/** Room kept under the drawing for the caption: two lines of small type. */
const CAPTION_REM = 2.9;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

interface CardProps {
  claim: MapClaim;
  peer: boolean;
  other: string;
  selected?: boolean;
  lit?: boolean;
  dimmed?: boolean;
  style?: React.CSSProperties;
  onClick?(): void;
  onHover?(on: boolean): void;
}

function Card({ claim, peer, other, selected, lit, dimmed, style, onClick, onHover }: CardProps) {
  return (
    <button
      type="button"
      className="claim map-card"
      data-claim={claim.id}
      data-tone={claim.topic_ids[0]}
      data-selected={selected ? "" : undefined}
      data-lit={lit ? "" : undefined}
      data-dimmed={dimmed ? "" : undefined}
      style={style}
      onClick={onClick}
      onPointerEnter={onHover && (() => onHover(true))}
      onPointerLeave={onHover && (() => onHover(false))}
    >
      <span className="claim__title">{claim.title}</span>
      {peer && (
        <span className="map-card__peer" title={`${other}’s essay also takes this up`}>
          <PeerGlyph size={11} />
          <span className="sr-only">{`${other}’s essay also takes this up.`}</span>
        </span>
      )}
    </button>
  );
}

export function MapCanvas({ model, selected, focus, peers, cover, fitKey, camera, onSelect, onBackground }: Props) {
  const corpus = useCorpus();
  const canvas = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const measurer = useRef<HTMLDivElement>(null);
  const [heights, setHeights] = useState<Map<number, Map<string, number>> | null>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const view = useRef<View>({ x: 0, y: 0, k: 1 });
  const anim = useRef<number | null>(null);
  const coverRef = useRef(cover);
  coverRef.current = cover;
  const otherName = (claim: MapClaim) => corpus.short(corpus.other(claim.edition));

  // 1. Measure every card at every candidate width, once the fonts have arrived.
  useLayoutEffect(() => {
    if (heights) return;
    let live = true;
    document.fonts.ready.then(() => {
      if (!live || !measurer.current) return;
      const out = new Map<number, Map<string, number>>();
      for (const group of measurer.current.querySelectorAll<HTMLElement>("[data-width]")) {
        const hs = new Map<string, number>();
        for (const card of group.querySelectorAll<HTMLElement>(".claim")) hs.set(card.dataset.claim!, Math.ceil(card.getBoundingClientRect().height));
        out.set(Number(group.dataset.width), hs);
      }
      setHeights(out);
    });
    return () => {
      live = false;
    };
  }, [heights]);

  const unit = useMemo(() => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16, []);
  const widths = useMemo(() => WIDTHS_REM.map((r) => Math.round(r * unit)), [unit]);
  const bottom = Math.round(CAPTION_REM * unit);

  const viewport = useCallback(
    (withCover = true): Viewport => {
      const el = canvas.current!;
      return {
        width: el.clientWidth,
        height: el.clientHeight,
        insets: { top: INSET, right: INSET + (withCover ? coverRef.current : 0), bottom: INSET + bottom, left: INSET },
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
  const clamp = useCallback((v: View) => (sceneRef.current ? clampView(v, sceneRef.current.bounds, viewport(false)) : v), [viewport]);

  const fit = useCallback(
    (animate: boolean) => {
      const s = sceneRef.current;
      if (s) moveTo(fitBounds(s.bounds, viewport(), { min: K_MIN, max: FIT_MAX }), animate);
    },
    [moveTo, viewport],
  );

  const zoomBy = useCallback(
    (factor: number, px?: number, py?: number) => {
      stop();
      const v = view.current;
      const vp = viewport(false);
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
    if (!heights || scene || !canvas.current) return;
    const vp = viewport(false);
    const avail = { w: vp.width - vp.insets.left - vp.insets.right, h: vp.height - vp.insets.top - vp.insets.bottom };
    // Titles are 0.9375rem; 12.5px on screen is the smallest a title may be.
    setScene(chooseScene(model, heights, avail, unit, 12.5 / (0.9375 * unit)));
  }, [heights, scene, model, unit, viewport]);

  // 3. Fit once with the whole width, then bring a claim named in the address clear of the panel.
  const fitted = useRef(false);
  useLayoutEffect(() => {
    if (!scene || fitted.current) return;
    fitted.current = true;
    const s = sceneRef.current!;
    apply(fitBounds(s.bounds, viewport(false), { min: K_MIN, max: FIT_MAX }));
    if (selected) reveal(selected, false);
  }, [scene, apply, viewport, reveal, selected]);

  // A new selection, or the panel opening over it, pans only as far as needed to keep it clear.
  const last = useRef({ selected, cover });
  useEffect(() => {
    if (!scene) return;
    const before = last.current;
    last.current = { selected, cover };
    if (!selected || (selected === before.selected && cover <= before.cover)) return;
    reveal(selected, true);
  }, [selected, cover, scene, reveal]);

  const lastFit = useRef(fitKey);
  useEffect(() => {
    if (!scene || fitKey === lastFit.current) return;
    lastFit.current = fitKey;
    fit(true);
  }, [fitKey, scene, fit]);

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
    // Tab order: each essay in turn, row by row, left to right.
    const ed = (id: string) => (model.claims.get(id)!.edition === "amodei" ? 0 : 1);
    return [...scene.boxes.keys()].sort((a, b) => ed(a) - ed(b) || scene.boxes.get(a)!.y - scene.boxes.get(b)!.y || scene.boxes.get(a)!.x - scene.boxes.get(b)!.x);
  }, [scene, model]);

  let svg: ReactNode = null;
  if (scene) {
    const litEdge = (key: string) => !!focus?.edges.has(key);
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

  const caption = hover ? model.claims.get(hover) : null;
  // The words of each link that touches the claim in hand. They are set on the link's own line and
  // read one way, the way the line runs: the claim below, the words, the claim above. So that two
  // links never share a place, a link into the claim in hand has its words where its line leaves
  // the claim below, and a link out of it has them where its line arrives under the claim above.
  // Two claims that go with each other have no line: the other one is tagged "goes with".
  const hub = hover ?? selected;
  const words: { key: string; text: string; x: number; y: number; side: "leaves" | "arrives" | "beside" }[] = [];
  if (hub && scene) {
    const said = new Map(model.edges.map((edge) => [edgeKey(edge), edge.label]));
    for (const wire of scene.wires) {
      const text = said.get(wire.key);
      if (!text || (wire.from !== hub && wire.to !== hub)) continue;
      const side = wire.to === hub ? "leaves" : "arrives";
      words.push({ key: wire.key, text: `${text} ↑`, x: wire[side].x, y: wire[side].y, side });
    }
    for (const edge of model.edges) {
      if (edge.relation !== "complements" || (edge.from !== hub && edge.to !== hub)) continue;
      const box = scene.boxes.get(edge.from === hub ? edge.to : edge.from);
      if (box) words.push({ key: edgeKey(edge), text: "goes with", x: box.x + box.w / 2, y: box.y, side: "beside" });
    }
    // Words on one level that would run into each other are moved apart along it.
    const wide = (word: (typeof words)[number]) => word.text.length * unit * 0.41 + unit;
    const level = [...words].sort((a, b) => a.y - b.y || a.x - b.x);
    for (let i = 1; i < level.length; i++) {
      const [left, right] = [level[i - 1], level[i]];
      if (Math.abs(left.y - right.y) > unit * 1.4 || left.side === "arrives" !== (right.side === "arrives")) continue;
      const over = left.x + wide(left) / 2 + 4 - (right.x - wide(right) / 2);
      if (over > 0) {
        left.x -= over / 2;
        right.x += over / 2;
      }
    }
  }

  return (
    <div
      ref={canvas}
      className="map-canvas"
      tabIndex={0}
      role="group"
      aria-label="Map of both essays’ claims. Drag to move, scroll or pinch to zoom, arrow keys move, plus and minus zoom, 0 fits the whole map."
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
      {!heights && (
        <div ref={measurer} className="map-measurer" aria-hidden="true">
          {widths.map((w) => (
            <div key={w} data-width={w}>
              {[...model.claims.values()].map((claim) => (
                <Card key={claim.id} claim={claim} peer={false} other="" style={{ width: w }} />
              ))}
            </div>
          ))}
        </div>
      )}
      {scene && (
        <div ref={world} className="map-world">
          {svg}
          {scene.trees.map((t) => (
            <h2 key={t.edition} className="map-tree-head" style={{ left: t.frame.x, width: t.frame.w, height: scene.headH }}>
              {corpus.short(t.edition)}’s essay
              <span className="map-tree-head__count">{t.count} claims</span>
            </h2>
          ))}
          {order.map((id) => {
            const claim = model.claims.get(id)!;
            const box = scene.boxes.get(id)!;
            const on = !!focus?.cards.has(id);
            return (
              <Card
                key={id}
                claim={claim}
                peer={peers && claim.comparisons.length > 0}
                other={otherName(claim)}
                selected={selected === id}
                lit={on && selected !== id}
                dimmed={!!focus && !on}
                style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
                onClick={() => onSelect(id)}
                onHover={(on) => setHover((h) => (on ? id : h === id ? null : h))}
              />
            );
          })}
          {words.map((word) => (
            <span key={word.key} className="map-words" data-side={word.side} style={{ left: word.x, top: word.y }}>
              <span>{word.text}</span>
            </span>
          ))}
        </div>
      )}
      <p className="map-caption" aria-live="polite" style={{ right: INSET + cover }}>
        {caption?.text}
      </p>
    </div>
  );
}
