// The claims around one claim, read left to right like a sentence: what backs the claim on the
// left, the claim in the middle, what it leads to on the right. Neighbours sit in small groups,
// and a group's heading says the relation in two or three plain words ("Supported by",
// "Examples", "Answers"), so a card holds a title and nothing else. One arrow per group points
// right, toward the claim that the group bears on. Claims that go with the middle one sit under it.
// A group shows five claims at most; a link under them opens the whole map for the rest. How a
// neighbour is linked to the middle claim is said in a sentence under the drawing while the
// pointer is on its card (onNote).
//
// After the Library reader's focus graph (lean-exposition site/src/map/FocusGraph.tsx, Apache-2.0):
// the browser lays out the cards, the lines are measured from them afterwards, and the camera
// (drag to pan, wheel and pinch to zoom, fit on a new subject) is that file's, reduced to what a
// small graph needs.
//
// The fit chooses a width for the drawing as well as a scale. Laid out wider, the titles wrap onto
// fewer lines (a card may be as wide as its title) and the drawing is shorter, so a frame that is
// wide for its height shows the whole drawing a little smaller where the same drawing at the
// frame's own width would be cut off.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { edgeKey, type ClaimEdge, type ClaimNode, type Relation } from "../api";
import { navigate } from "../router";
import { MAP_COMPARE, RELATION } from "../words";
import "./local-graph.css";

interface Props {
  nodes: readonly ClaimNode[];
  edges: readonly ClaimEdge[];
  /** The claim in the middle. */
  subject: string;
  otherEssay: string;
  /** The claims of the sentence in hand, while another claim is in the middle: their cards are marked as the way back. */
  home?: readonly string[];
  /** Where the claims a group has no room for can be seen: the whole map, on this claim. */
  moreHref: string;
  onOpen(claim: string): void;
  /** What to say under the drawing: the claim under the pointer and why it is linked, or nothing. */
  onNote?(note: { id: string; title: string; text: string } | null): void;
  /** The drawing's height at reading size and the frame's own width: the least height its frame is given. */
  onHeight?(height: number): void;
}

interface Group {
  key: string;
  label: string;
  side: "before" | "after" | "beside";
  rows: { node: ClaimNode; why: string; comparison?: ClaimEdge }[];
}

interface Wire {
  key: string;
  d: string;
  head: string | null;
  plain: boolean;
}

const K_MIN = 0.4;
const K_MAX = 2;
/** A title is never fitted smaller than this on screen, in px: the fit stops there and the rest is a drag away. */
const SMALLEST_TITLE = 10;
/** A title this size on screen is still easy to read: the frame need be no taller than the drawing at that size. */
const EASY_TITLE = 13;
/**
 * The scales the fit tries, largest first. A card's title is 0.875rem, so the first keeps it within
 * about 1.2 times the notes above it (1rem) and below the essay's own type: a large frame gets a
 * large drawing, never a loud one.
 */
const FITS = [1.4, 1.34, 1.28, 1.22, 1.16, 1.1, 1.04, 0.98, 0.92, 0.86, 0.8, 0.75, 0.7, 0.66, 0.62, 0.6];
/** A group with more claims than this may lay them in two columns when the drawing is too tall for its frame. */
const PAIRED = 2;
const MARGIN = 6;
/** A title broken into more lines than this is a column of single words: the fit lays the drawing out wider instead. */
const MOST_LINES = 4;
/** The world's side padding in local-graph.css. */
const PAD = 14;
/** The most claims one group shows. No sentence's own graph has a larger group; a claim opened from the graph can. */
const MOST = 5;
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

export function LocalGraph({ nodes, edges, subject, otherEssay, home, moreHref, onOpen, onNote, onHeight }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const cam = useRef({ x: 0, y: 0, k: 1 });
  const auto = useRef(true);
  const [wires, setWires] = useState<Wire[]>([]);
  const [hot, setHot] = useState<string | null>(null);

  const model = useMemo(() => {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const groups = new Map<string, Group>();
    const seen = new Set<string>();
    const add = (key: string, label: string, side: Group["side"], node: ClaimNode, edge: ClaimEdge) => {
      if (seen.has(node.id)) return;
      seen.add(node.id);
      if (!groups.has(key)) groups.set(key, { key, label, side, rows: [] });
      groups.get(key)!.rows.push({ node, why: edge.reads_as ?? edge.why, comparison: edge.comparison_id ? edge : undefined });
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
      if (!other || !byId.has(other)) continue;
      if (edge.comparison_id) add("compare", MAP_COMPARE.with(otherEssay), "beside", byId.get(other)!, edge);
      else add("beside", RELATION.complements.below, "beside", byId.get(other)!, edge);
    }
    // A cross-essay link belongs next to the subject, even when several
    // same-essay claims share the column and extend below the visible frame.
    const list = [...groups.values()].sort((a, b) => Number(b.key === "compare") - Number(a.key === "compare"));
    return { center: byId.get(subject), before: list.filter((g) => g.side === "before"), after: list.filter((g) => g.side === "after"), beside: list.filter((g) => g.side === "beside") };
  }, [nodes, edges, subject, otherEssay]);

  const apply = useCallback(() => {
    const { x, y, k } = cam.current;
    if (world.current) world.current.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${k.toFixed(4)})`;
  }, []);

  const fit = useCallback(() => {
    const s = stage.current;
    const w = world.current;
    if (!s || !w || !s.clientHeight || !s.clientWidth) return;
    const wide = s.clientWidth;
    const room = s.clientHeight - 2 * MARGIN;
    // The drawing is the columns; the world around them is as wide as it is laid out.
    const span = () => {
      const cols = [...w.querySelectorAll<HTMLElement>(".lg__col")];
      return { left: Math.min(...cols.map((col) => col.offsetLeft)), right: Math.max(...cols.map((col) => col.offsetLeft + col.offsetWidth)) };
    };
    // The largest scale at which the whole drawing is inside the frame. At scale k it is laid out
    // wide / k across, so that scaled it spans the frame. The same pass finds the least height the
    // frame needs: the drawing's height at the smallest scale that keeps a title easy to read.
    // That height depends on the frame's width alone, so the frame and the fit cannot chase each other.
    // The most lines any title is broken into at the width being tried.
    const narrowest = () => {
      let most = 0;
      for (const each of w.querySelectorAll<HTMLElement>(".claim__title")) {
        const line = parseFloat(getComputedStyle(each).lineHeight) || 18;
        most = Math.max(most, Math.round(each.offsetHeight / line));
      }
      return most;
    };
    const title = w.querySelector<HTMLElement>(".lg__group .claim__title") ?? w.querySelector<HTMLElement>(".claim__title");
    const size = title ? parseFloat(getComputedStyle(title).fontSize) : 14;
    // The steps end at the scale that puts a title at exactly the smallest size, so a tight frame
    // gets every pixel the floor allows.
    const floor = SMALLEST_TITLE / size;
    const steps = [...FITS.filter((each) => each === FITS[0] || each > floor), floor];
    const search = (paired: boolean) => {
      w.toggleAttribute("data-paired", paired);
      let k = 0;
      let over = 0;
      let last = 1;
      let need = 0;
      for (const each of steps) {
        const easy = each <= 1 && each * size >= EASY_TITLE;
        if (k && !easy && each < 1) break;
        if (each !== steps[0] && each * size < SMALLEST_TITLE - 0.01 && !easy) break;
        w.style.width = `${Math.round(wide / each)}px`;
        const { left, right } = span();
        // The columns are inside the world's own side padding unless their least widths overflow it,
        // and no title is squeezed into a column of single words.
        const across = right - left <= w.clientWidth - 2 * PAD + 1 && narrowest() <= MOST_LINES;
        const tall = Math.ceil(w.offsetHeight * each);
        last = each;
        if (across && (easy || each === 1)) need = need ? Math.min(need, tall) : tall;
        if (!k && across && tall <= room) k = each;
        else if (!k) over = each;
      }
      if (!k) {
        k = last;
        over = 0;
      }
      // The scales tried are steps. Between the last that did not fit and the first that did, four
      // halvings find the largest that fits, so the drawing uses the frame it has.
      for (let step = 0; over && step < 4; step++) {
        const mid = (k + over) / 2;
        w.style.width = `${Math.round(wide / mid)}px`;
        const { left, right } = span();
        if (right - left <= w.clientWidth - 2 * PAD + 1 && narrowest() <= MOST_LINES && Math.ceil(w.offsetHeight * mid) <= room) k = mid;
        else over = mid;
      }
      return { k, need };
    };
    // A claim with many neighbours is a tall drawing in a wide frame: laid out in one column a group
    // is fitted down to small titles with empty space either side. Its claims may then stand in two
    // columns, which is chosen when it gives clearly larger titles. Both layouts are measured for the
    // least height, so that height still depends on the frame's width alone.
    const one = search(false);
    let { k } = one;
    let need = one.need;
    if (w.querySelector(".lg__cards[data-many]")) {
      const two = search(true);
      need = Math.min(need || Infinity, two.need || Infinity);
      if (need === Infinity) need = 0;
      if (two.k > one.k * 1.08) k = two.k;
      else w.toggleAttribute("data-paired", false);
    }
    w.style.width = `${Math.round(wide / k)}px`;
    onHeight?.(need || Math.ceil(w.offsetHeight * k));
    const { left, right } = span();
    const center = w.querySelector<HTMLElement>(".lg__subject");
    const tall = w.offsetHeight * k > room;
    // A graph too tall to fit at reading size opens on its subject, moved no further than leaves
    // the frame full: no empty band above the drawing while its foot is cut off. The rest is a drag away.
    const onSubject = center ? s.clientHeight / 2 - (center.offsetTop + center.offsetHeight / 2 + (center.offsetParent as HTMLElement).offsetTop) * k : 0;
    const y = tall ? Math.min(MARGIN, Math.max(s.clientHeight - MARGIN - w.offsetHeight * k, onSubject)) : (s.clientHeight - w.offsetHeight * k) / 2;
    cam.current = { k, x: wide / 2 - ((left + right) / 2) * k, y };
    apply();
  }, [apply, onHeight]);

  // Measure the boxes and draw one line per group.
  const measure = useCallback(() => {
    const w = world.current;
    if (!w) return;
    const origin = w.getBoundingClientRect();
    const scale = new DOMMatrixReadOnly(getComputedStyle(w).transform).a;
    const box = (el: HTMLElement | null) => {
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      return { x: (rect.left - origin.left) / scale, y: (rect.top - origin.top) / scale, w: rect.width / scale, h: rect.height / scale };
    };
    const c = box(w.querySelector<HTMLElement>(".lg__subject"));
    if (!c) return;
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
    // The two undirected groups are independent links to the subject. Use
    // the side gutter for the second line so it never runs through a card.
    const below = w.querySelectorAll<HTMLElement>('.lg__group[data-side="beside"]');
    below.forEach((el, index) => {
      const g = box(el)!;
      const start = c.x + c.w / 2;
      const end = g.x + g.w / 2;
      const bottom = c.y + c.h;
      const path = index === 0
        ? `M${start} ${bottom} V${g.y}`
        : `M${start + 12} ${bottom} v7 H${Math.max(c.x + c.w, g.x + g.w) + 8} V${g.y - 7} H${end} V${g.y}`;
      list.push({ key: el.dataset.group!, d: path, head: null, plain: true });
    });
    setWires((prior) => prior.length === list.length && prior.every((wire, i) => wire.key === list[i].key && wire.d === list[i].d && wire.head === list[i].head) ? prior : list);
  }, []);

  // Fit first, since the fit sets the width the cards are laid out in, then draw the lines.
  const frame = useCallback(() => {
    if (auto.current) fit();
    measure();
  }, [fit, measure]);

  useLayoutEffect(() => {
    frame();
    const w = world.current;
    const s = stage.current;
    if (!w || !s) return;
    // The frame changes height whenever the notes above it do: the drawing is fitted again each time.
    const observer = new ResizeObserver(frame);
    observer.observe(w);
    observer.observe(s);
    const fonts = document.fonts;
    fonts?.addEventListener("loadingdone", frame);
    return () => {
      observer.disconnect();
      fonts?.removeEventListener("loadingdone", frame);
    };
  }, [frame, model]);

  // A new subject is framed afresh; a reader's own pan or zoom is kept until then.
  const refocus = useRef(false);
  useLayoutEffect(() => {
    auto.current = true;
    stage.current?.removeAttribute("data-moved");
    frame();
    // The card that was selected is now the one in the middle: the keyboard stays on it.
    if (refocus.current) world.current?.querySelector<HTMLElement>(".lg__subject")?.focus({ preventScroll: true });
    refocus.current = false;
  }, [subject, frame]);

  const zoomBy = (factor: number, cx?: number, cy?: number) => {
    const s = stage.current!;
    const { x, y, k } = cam.current;
    const next = Math.min(K_MAX, Math.max(K_MIN, k * factor));
    const px = cx ?? s.clientWidth / 2;
    const py = cy ?? s.clientHeight / 2;
    auto.current = false;
    stage.current?.setAttribute("data-moved", "");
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
        stage.current?.setAttribute("data-moved", "");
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
    stage.current?.setAttribute("data-moved", "");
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
      stage.current?.removeAttribute("data-moved");
      frame();
    } else return;
    event.preventDefault();
  };

  const point = (node: ClaimNode | null, why?: string) => {
    setHot(node?.id ?? null);
    onNote?.(node ? { id: node.id, title: node.title, text: why ?? node.text } : null);
  };
  const card = (node: ClaimNode, why?: string, center = false, comparison?: ClaimEdge) => (
    <button
      key={node.id}
      type="button"
      className={`claim lg__card${center ? " lg__subject" : ""}`}
      data-claim={node.id}
      data-compare={comparison?.comparison_id}
      aria-label={comparison ? MAP_COMPARE.label + ": " + node.title : undefined}
      data-tone={node.topic_ids[0]}
      data-selected={center ? "" : undefined}
      data-home={!center && home?.includes(node.id) ? "" : undefined}
      title={!center && home?.includes(node.id) ? "The claim of the sentence you were reading. Select it to go back." : undefined}
      data-lit={hot === node.id ? "" : undefined}
      onClick={() => {
        if (suppress.current) return;
        if (comparison) return navigate({ view: "compare", row: comparison.comparison_id, pair: edgeKey(comparison) });
        refocus.current = !center;
        onOpen(node.id);
      }}
      onPointerEnter={() => point(node, why)}
      onPointerLeave={() => point(null)}
      onFocus={() => point(node, why)}
      onBlur={() => point(null)}
    >
      <span className="claim__title">{whole(node.title)}</span>
    </button>
  );
  const group = (g: Group) => (
    <div key={g.key} className="lg__group" data-group={g.key} data-side={g.side}>
      <p className="lg__label">{g.label}</p>
      <div className="lg__cards" data-many={g.side !== "beside" && g.rows.length > PAIRED ? "" : undefined}>{g.rows.slice(0, MOST).map((row) => card(row.node, row.why, false, row.comparison))}</div>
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
          {model.beside.map(group)}
        </div>
        {model.after.length > 0 && <div className="lg__col lg__col--after">{model.after.map(group)}</div>}
        {wires.length > 0 && (
          <svg className="lg__wires" aria-hidden="true">
            {wires.map((wire) => (
              <g key={wire.key}>
                <path className="wire" data-rel={wire.key === "compare" ? "comparison" : wire.plain ? "complements" : undefined} d={wire.d} />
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
            stage.current?.removeAttribute("data-moved");
            frame();
          }}
        >
          Fit
        </button>
      </div>
    </div>
  );
}

/** A hyphenated word ("14-day") stays on one line, so a title never breaks after its hyphen. */
function whole(title: string) {
  const parts = title.split(/(\S+-\S+)/);
  return parts.length === 1 ? title : parts.map((part, i) => i % 2 ? <span key={i} className="lg__word">{part}</span> : part);
}
