// The claims around one claim, read left to right like a sentence: what backs the claim on the
// left, the claim in the middle, what it leads to on the right. Neighbours sit in small groups,
// and a group's heading says the relation in two or three plain words ("Supported by",
// "Examples", "Answers"), so a card holds a title and nothing else. One arrow per group points
// right, toward the claim that the group bears on. Claims that go with the middle one sit under it.
// A group shows three claims at most; a link under them opens the whole map for the rest. How a
// neighbour is linked to the middle claim is said in a sentence under the drawing while the
// pointer is on its card (onNote).
//
// After the Library reader's focus graph (lean-exposition site/src/map/FocusGraph.tsx, Apache-2.0):
// the browser lays out the cards, the lines are measured from them afterwards, and the camera
// (drag to pan, wheel and pinch to zoom, fit on a new subject) is that file's, reduced to what a
// small graph needs.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ClaimEdge, ClaimNode, Relation } from "../api";
import { RELATION } from "../words";
import "./local-graph.css";

interface Props {
  nodes: readonly ClaimNode[];
  edges: readonly ClaimEdge[];
  /** The claim in the middle. */
  subject: string;
  /** Where the claims a group has no room for can be seen: the whole map, on this claim. */
  moreHref: string;
  onOpen(claim: string): void;
  /** What to say under the drawing: the claim under the pointer and why it is linked, or nothing. */
  onNote?(note: { title: string; text: string } | null): void;
  /** The drawing's height at reading size, so its frame need be no taller. */
  onHeight?(height: number): void;
}

interface Group {
  key: string;
  label: string;
  side: "before" | "after" | "beside";
  rows: { node: ClaimNode; why: string }[];
}

interface Wire {
  key: string;
  d: string;
  head: string | null;
  plain: boolean;
}

const K_MIN = 0.4;
const K_MAX = 2;
/** Below this scale a title falls under 10px on screen: the fit stops here and the rest is a drag away. */
const MIN_READ = 0.72;
/** A small drawing grows to use its frame, up to this scale. */
const FIT_MAX = 1.6;
const MARGIN = 12;
/** The most claims one group shows. */
const MOST = 3;
const ORDER: Relation[] = ["supports", "motivates", "addresses", "qualifies", "illustrates"];

/** Both graph canvases share these wheel gestures (Library map/graphWheel.ts). */
function wheelGesture(event: WheelEvent, canvas: HTMLElement): { zoom: number } | { panX: number } {
  const mode = event.deltaMode;
  const { deltaX, deltaY, shiftKey, ctrlKey, metaKey } = event;
  const pinch = ctrlKey || metaKey;
  if (deltaY && (pinch || (!shiftKey && Math.abs(deltaY) >= Math.abs(deltaX)))) {
    const gain = mode === 1 ? 0.05 : mode === 2 ? 1 : 0.0022;
    return { zoom: 2 ** (-deltaY * gain * (pinch ? 3.2 : 1)) };
  }
  const unit = mode === 1 ? 16 : mode === 2 ? canvas.clientWidth : 1;
  return { panX: -(deltaX || (shiftKey ? deltaY : 0)) * unit };
}

export function LocalGraph({ nodes, edges, subject, moreHref, onOpen, onNote, onHeight }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const cam = useRef({ x: 0, y: 0, k: 1 });
  const auto = useRef(true);
  const [wires, setWires] = useState<{ w: number; h: number; list: Wire[] } | null>(null);
  const [hot, setHot] = useState<string | null>(null);

  const model = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const groups = new Map<string, Group>();
    const seen = new Set<string>();
    const add = (key: string, label: string, side: Group["side"], node: ClaimNode, edge: ClaimEdge) => {
      if (seen.has(node.id)) return;
      seen.add(node.id);
      if (!groups.has(key)) groups.set(key, { key, label, side, rows: [] });
      groups.get(key)!.rows.push({ node, why: edge.reads_as ?? edge.why });
    };
    for (const relation of ORDER)
      for (const edge of edges) {
        if (edge.relation !== relation) continue;
        if (edge.from === subject && byId.has(edge.to)) add(`after:${relation}`, RELATION[relation].above, "after", byId.get(edge.to)!, edge);
        else if (edge.to === subject && byId.has(edge.from)) add(`before:${relation}`, RELATION[relation].below, "before", byId.get(edge.from)!, edge);
      }
    for (const edge of edges) {
      if (edge.relation !== "complements") continue;
      const other = edge.from === subject ? edge.to : edge.to === subject ? edge.from : null;
      if (other && byId.has(other)) add("beside", RELATION.complements.below, "beside", byId.get(other)!, edge);
    }
    const list = [...groups.values()];
    return { center: byId.get(subject), before: list.filter((g) => g.side === "before"), after: list.filter((g) => g.side === "after"), beside: list.find((g) => g.side === "beside") };
  }, [nodes, edges, subject]);

  const apply = useCallback(() => {
    const { x, y, k } = cam.current;
    if (world.current) world.current.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${k.toFixed(4)})`;
  }, []);

  const fit = useCallback(() => {
    const s = stage.current;
    const w = world.current;
    if (!s || !w || !w.offsetHeight) return;
    // The drawing is the columns; the world around them is as wide as the stage.
    const cols = [...w.querySelectorAll<HTMLElement>(".lg__col")];
    const left = Math.min(...cols.map((col) => col.offsetLeft));
    const right = Math.max(...cols.map((col) => col.offsetLeft + col.offsetWidth));
    const room = Math.min((s.clientHeight - 2 * MARGIN) / w.offsetHeight, (s.clientWidth - 2 * MARGIN) / (right - left));
    const k = Math.min(FIT_MAX, Math.max(MIN_READ, room));
    const center = w.querySelector<HTMLElement>(".lg__subject");
    const tall = w.offsetHeight * k > s.clientHeight - 2 * MARGIN;
    // A graph too tall to fit at reading size opens on its subject; the rest is a drag away.
    const y = tall && center ? s.clientHeight / 2 - (center.offsetTop + center.offsetHeight / 2 + (center.offsetParent as HTMLElement).offsetTop) * k : (s.clientHeight - w.offsetHeight * k) / 2;
    cam.current = { k, x: s.clientWidth / 2 - ((left + right) / 2) * k, y };
    apply();
  }, [apply]);

  // Measure the boxes and draw one line per group.
  const measure = useCallback(() => {
    const w = world.current;
    if (!w) return;
    const box = (el: HTMLElement | null) => {
      if (!el) return null;
      let x = 0;
      let y = 0;
      for (let node: HTMLElement | null = el; node && node !== w; node = node.offsetParent as HTMLElement | null) {
        x += node.offsetLeft;
        y += node.offsetTop;
      }
      return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    };
    const c = box(w.querySelector<HTMLElement>(".lg__subject"));
    if (!c) return setWires(null);
    const head = 7;
    const arrow = (x: number, y: number) => `M${x.toFixed(1)} ${y.toFixed(1)} l${-head} ${(-head * 0.6).toFixed(1)} v${(head * 1.2).toFixed(1)} z`;
    // From (x1, y1) rightward to (x2, y2): leaves and arrives level, with the arrowhead on a straight run.
    const run = (x1: number, y1: number, x2: number, y2: number) => {
      const end = x2 - head;
      const mx = (x1 + end) / 2;
      return `M${x1.toFixed(1)} ${y1.toFixed(1)} C${mx.toFixed(1)} ${y1.toFixed(1)}, ${mx.toFixed(1)} ${y2.toFixed(1)}, ${(end - 4).toFixed(1)} ${y2.toFixed(1)} H${end.toFixed(1)}`;
    };
    const list: Wire[] = [];
    const spread = (count: number, i: number) => (count > 1 ? (i / (count - 1) - 0.5) * Math.min(c.h - 14, (count - 1) * 12) : 0);
    const before = [...w.querySelectorAll<HTMLElement>('.lg__group[data-side="before"]')];
    before.forEach((el, i) => {
      const g = box(el)!;
      const cy = c.y + c.h / 2 + spread(before.length, i);
      list.push({ key: el.dataset.group!, d: run(g.x + g.w, g.y + g.h / 2, c.x, cy), head: arrow(c.x, cy), plain: false });
    });
    const after = [...w.querySelectorAll<HTMLElement>('.lg__group[data-side="after"]')];
    after.forEach((el, i) => {
      const g = box(el)!;
      const gy = g.y + g.h / 2;
      list.push({ key: el.dataset.group!, d: run(c.x + c.w, c.y + c.h / 2 + spread(after.length, i), g.x, gy), head: arrow(g.x, gy), plain: false });
    });
    const beside = box(w.querySelector<HTMLElement>('.lg__group[data-side="beside"]'));
    if (beside) {
      const x = c.x + c.w / 2;
      list.push({ key: "beside", d: `M${x} ${c.y + c.h} V${beside.y}`, head: null, plain: true });
    }
    setWires({ w: w.offsetWidth, h: w.offsetHeight, list });
    onHeight?.(w.offsetHeight);
  }, [onHeight]);

  useLayoutEffect(() => {
    measure();
    const w = world.current;
    const s = stage.current;
    if (!w || !s) return;
    const observer = new ResizeObserver(() => {
      measure();
      if (auto.current) fit();
    });
    observer.observe(w);
    observer.observe(s);
    const fonts = document.fonts;
    fonts?.addEventListener("loadingdone", measure);
    return () => {
      observer.disconnect();
      fonts?.removeEventListener("loadingdone", measure);
    };
  }, [measure, fit, model]);

  // A new subject is framed afresh; a reader's own pan or zoom is kept until then.
  useLayoutEffect(() => {
    auto.current = true;
    fit();
  }, [subject, fit]);

  const zoomBy = (factor: number, cx?: number, cy?: number) => {
    const s = stage.current!;
    const { x, y, k } = cam.current;
    const next = Math.min(K_MAX, Math.max(K_MIN, k * factor));
    const px = cx ?? s.clientWidth / 2;
    const py = cy ?? s.clientHeight / 2;
    auto.current = false;
    cam.current = { k: next, x: px - ((px - x) * next) / k, y: py - ((py - y) * next) / k };
    apply();
  };

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const gesture = wheelGesture(event, el);
      const rect = el.getBoundingClientRect();
      if ("zoom" in gesture) zoomBy(gesture.zoom, event.clientX - rect.left, event.clientY - rect.top);
      else {
        auto.current = false;
        cam.current = { ...cam.current, x: cam.current.x + gesture.panX };
        apply();
      }
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Drag to pan. A press that moves less than 5px is a click on the card under it.
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; far: boolean } | null>(null);
  const suppress = useRef(false);
  const down = (event: React.PointerEvent) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest(".lg__tools")) return;
    drag.current = { x: event.clientX, y: event.clientY, cx: cam.current.x, cy: cam.current.y, far: false };
  };
  const move = (event: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = event.clientX - d.x;
    const dy = event.clientY - d.y;
    if (!d.far && Math.hypot(dx, dy) < 5) return;
    if (!d.far) {
      d.far = true;
      stage.current!.setPointerCapture(event.pointerId);
      stage.current!.classList.add("is-panning");
    }
    auto.current = false;
    cam.current = { ...cam.current, x: d.cx + dx, y: d.cy + dy };
    apply();
  };
  const up = (event: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.far) return;
    suppress.current = true;
    window.setTimeout(() => (suppress.current = false), 0);
    if (stage.current!.hasPointerCapture(event.pointerId)) stage.current!.releasePointerCapture(event.pointerId);
    stage.current!.classList.remove("is-panning");
  };
  const keys = (event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "+" || event.key === "=") zoomBy(1.2);
    else if (event.key === "-" || event.key === "_") zoomBy(1 / 1.2);
    else if (event.key === "0") {
      auto.current = true;
      fit();
    } else return;
    event.preventDefault();
  };

  const point = (node: ClaimNode | null, why?: string) => {
    setHot(node?.id ?? null);
    onNote?.(node ? { title: node.title, text: why ?? node.text } : null);
  };
  const card = (node: ClaimNode, why?: string, center = false) => (
    <button
      key={node.id}
      type="button"
      className={`claim lg__card${center ? " lg__subject" : ""}`}
      data-claim={node.id}
      data-tone={node.topic_ids[0]}
      data-selected={center ? "" : undefined}
      data-lit={hot === node.id ? "" : undefined}
      onClick={() => !suppress.current && onOpen(node.id)}
      onPointerEnter={() => point(node, why)}
      onPointerLeave={() => point(null)}
      onFocus={() => point(node, why)}
      onBlur={() => point(null)}
    >
      <span className="claim__title">{node.title}</span>
    </button>
  );
  const group = (g: Group) => (
    <div key={g.key} className="lg__group" data-group={g.key} data-side={g.side}>
      <p className="lg__label">{g.label}</p>
      <div className="lg__cards">{g.rows.slice(0, MOST).map((row) => card(row.node, row.why))}</div>
      {g.rows.length > MOST && (
        <a className="lg__more" href={moreHref} title="See all of them on the whole map">
          and {g.rows.length - MOST} more
        </a>
      )}
    </div>
  );
  if (!model.center) return null;
  const shape = model.before.length && model.after.length ? "full" : model.before.length ? "before" : model.after.length ? "after" : "lone";

  return (
    <div className="lg" ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys}>
      <div className="lg__world" ref={world} data-shape={shape}>
        {model.before.length > 0 && <div className="lg__col lg__col--before">{model.before.map(group)}</div>}
        <div className="lg__col lg__col--mid">
          {card(model.center, undefined, true)}
          {model.beside && group(model.beside)}
        </div>
        {model.after.length > 0 && <div className="lg__col lg__col--after">{model.after.map(group)}</div>}
        {wires && (
          <svg className="lg__wires" width={wires.w} height={wires.h} viewBox={`0 0 ${wires.w} ${wires.h}`} aria-hidden="true">
            {wires.list.map((wire) => (
              <g key={wire.key}>
                <path className="wire" data-rel={wire.plain ? "complements" : undefined} d={wire.d} />
                {wire.head && <path className="wire-head" d={wire.head} />}
              </g>
            ))}
          </svg>
        )}
      </div>
      <div className="lg__tools">
        <button type="button" className="lg__tool" onClick={() => zoomBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out">
          −
        </button>
        <button type="button" className="lg__tool" onClick={() => zoomBy(1.25)} aria-label="Zoom in" title="Zoom in">
          +
        </button>
        <button
          type="button"
          className="lg__tool lg__tool--word"
          onClick={() => {
            auto.current = true;
            fit();
          }}
        >
          Fit
        </button>
      </div>
    </div>
  );
}
