// The claims around one claim. In a wide pane it reads left to right: what bears on the claim, the
// claim, what it bears on. In a narrow one (a laptop's pane, a phone) the same three stand one under
// the other, so a title keeps a readable size instead of a third of a narrow column. Claims of the
// other essay, and claims that go with this one, hang under it.
//
// A heading over the claims says how they are linked ("Supported by", "Limited by"), so a card holds a
// title and nothing else. One line joins each card to the claim in the middle. As on the map, its end
// at the card is dashed where the link is this site's reading and whole where the author states it.
// Why two claims are linked is said under the drawing while the pointer or the keyboard is on a card.
//
// The browser lays out the cards and the lines are measured from them afterwards. Type keeps one size:
// a drawing taller than its frame scrolls.

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import type { ClaimNode } from "../api";
import { MAP_COMPARE, RELATION } from "../words";
import type { Group, Link } from "./neighbours";
import "./local-graph.css";

interface Props {
  /** The claim in the middle. */
  center: ClaimNode;
  groups: readonly Group[];
  otherEssay: string;
  /** The claims of the sentence in hand, while another claim is in the middle: their cards are the way back. */
  home?: readonly string[];
  /** Where a claim of the other essay opens beside this one. */
  compareHref(link: Link): string;
  onOpen(claim: string): void;
  /** The claim under the pointer or the keyboard, for the line under the drawing and the marks in the essay. */
  onPoint?(claim: string | null): void;
}

interface Wire {
  id: string;
  d: string;
  kind: "compare" | "beside" | "link";
  /** The end at the card, drawn apart, for a link the author does not state. */
  ours?: string;
}

type Point = [number, number];

/** A line of straight runs with its corners rounded. */
export function rounded(points: readonly Point[], radius = 8): string {
  const kept = points.filter((p, i) => i === 0 || Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 0.5);
  let d = `M${kept[0][0].toFixed(1)} ${kept[0][1].toFixed(1)}`;
  for (let i = 1; i < kept.length; i++) {
    const [x, y] = kept[i];
    const next = kept[i + 1];
    if (!next) {
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
      break;
    }
    const [px, py] = kept[i - 1];
    const back = Math.hypot(x - px, y - py);
    const on = Math.hypot(next[0] - x, next[1] - y);
    const r = Math.min(radius, back / 2, on / 2);
    d += ` L${(x - ((x - px) / back) * r).toFixed(1)} ${(y - ((y - py) / back) * r).toFixed(1)}`;
    d += ` Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + ((next[0] - x) / on) * r).toFixed(1)} ${(y + ((next[1] - y) / on) * r).toFixed(1)}`;
  }
  return d;
}

export function LocalGraph({ center, groups, otherEssay, home = [], compareHref, onOpen, onPoint }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [wires, setWires] = useState<Wire[]>([]);
  const [hot, setHot] = useState<string | null>(null);

  const measure = useCallback(() => {
    const w = world.current;
    const middle = w?.querySelector<HTMLElement>(".lg__subject");
    if (!w || !middle) return;
    const origin = w.getBoundingClientRect();
    const box = (el: HTMLElement) => {
      const rect = el.getBoundingClientRect();
      return { left: rect.left - origin.left, right: rect.right - origin.left, top: rect.top - origin.top, bottom: rect.bottom - origin.top, y: (rect.top + rect.bottom) / 2 - origin.top };
    };
    const c = box(middle);
    const column = (side: string) => w.querySelector<HTMLElement>(`.lg__col--${side}`);
    const before = column("before");
    const after = column("after");
    const above = before && box(before).bottom <= c.top;
    const below = after && box(after).top >= c.bottom;
    const list: Wire[] = [];
    for (const card of w.querySelectorAll<HTMLElement>(".lg__card[data-side]")) {
      const at = box(card);
      const side = card.dataset.side!;
      const id = card.dataset.claim!;
      /** From the card along its own row to the shared way, and on to the claim in the middle. */
      const wire = (kind: Wire["kind"], x: number, turn: number, rest: Point[]) => {
        if (card.dataset.basis === "stated") return void list.push({ id, kind, d: rounded([[x, at.y], [turn, at.y], ...rest]) });
        const stop = turn + Math.sign(x - turn) * Math.min(8, Math.abs(x - turn));
        list.push({ id, kind, d: rounded([[stop, at.y], [turn, at.y], ...rest]), ours: rounded([[x, at.y], [stop, at.y]]) });
      };
      if (side === "before") {
        // From the card's outer edge down its own gutter where the claim is under it; straight across otherwise.
        const x = above ? at.left : at.right;
        const gutter = above ? c.left - 18 : (box(before!).right + c.left) / 2;
        wire("link", x, gutter, [[gutter, c.y], [c.left, c.y]]);
      } else if (side === "after") {
        const x = below ? at.right : at.left;
        const gutter = below ? c.right + 18 : (c.right + box(after!).left) / 2;
        wire("link", x, gutter, [[gutter, c.y], [c.right, c.y]]);
      } else {
        const across = card.dataset.compare !== undefined;
        const rail = c.left + (across ? 19 : 9);
        wire(across ? "compare" : "beside", at.left, rail, [[rail, c.bottom]]);
      }
    }
    setWires((was) => (JSON.stringify(was) === JSON.stringify(list) ? was : list));
  }, []);

  useLayoutEffect(() => {
    measure();
    const w = world.current;
    if (!w) return;
    const observer = new ResizeObserver(measure);
    observer.observe(w);
    for (const card of w.querySelectorAll(".lg__card")) observer.observe(card);
    return () => observer.disconnect();
  }, [measure, center, groups]);

  // A drawing taller than its frame opens on the claim in the middle. The card that was chosen is now
  // that claim: the keyboard stays on it.
  const refocus = useRef(false);
  useLayoutEffect(() => {
    const s = stage.current;
    const middle = world.current?.querySelector<HTMLElement>(".lg__subject");
    if (!s || !middle) return;
    if (s.scrollHeight > s.clientHeight + 1) {
      const at = middle.getBoundingClientRect().top - s.getBoundingClientRect().top + s.scrollTop;
      s.scrollTop = at - (s.clientHeight - middle.offsetHeight) / 2;
    }
    if (refocus.current) middle.focus({ preventScroll: true });
    refocus.current = false;
  }, [center, groups]);

  const point = (id: string | null) => {
    setHot(id);
    onPoint?.(id);
  };
  // A card that leaves the drawing under the pointer sends no leave event.
  useLayoutEffect(() => {
    setHot(null);
    onPoint?.(null);
  }, [center, groups, onPoint]);

  const card = (group: Group, link: Link) => {
    const { node, edge } = link;
    const back = home.includes(node.id);
    const shared = {
      className: "claim lg__card",
      "data-claim": node.id,
      "data-side": group.side,
      "data-tone": node.topic_ids[0],
      "data-lit": hot === node.id ? "" : undefined,
      onPointerEnter: () => point(node.id),
      onPointerLeave: () => point(null),
      onFocus: () => point(node.id),
      onBlur: () => point(null),
      children: <span className="claim__title">{whole(node.title)}</span>,
    };
    if (group.kind === "compare")
      return <a key={node.id} {...shared} data-compare={edge.comparison_id} href={compareHref(link)} aria-label={`${MAP_COMPARE.label}: ${node.title}`} />;
    return (
      <button key={node.id} type="button" {...shared} data-basis={edge.basis} data-home={back ? "" : undefined} title={back ? MAP_COMPARE.homeTip : undefined}
        onClick={() => {
          refocus.current = true;
          onOpen(node.id);
        }} />
    );
  };
  const column = (side: Group["side"]) =>
    groups.filter((group) => group.side === side).map((group) => (
      <div key={group.key} className="lg__group" data-group={group.kind}>
        <p className="lg__label">
          {group.kind === "compare" ? MAP_COMPARE.with(otherEssay) : side === "after" ? RELATION[group.kind].above : RELATION[group.kind].below}
        </p>
        {group.links.map((link) => card(group, link))}
      </div>
    ));
  const before = column("before");
  const after = column("after");
  const beside = column("beside");

  return (
    <div className="lg" ref={stage}>
      <div className="lg__world" ref={world} data-shape={before.length && after.length ? "full" : before.length ? "before" : after.length ? "after" : "lone"}>
        {before.length > 0 && <div className="lg__col lg__col--before">{before}</div>}
        <div className="lg__col lg__col--mid">
          <div tabIndex={-1} className="claim lg__card lg__subject" data-claim={center.id} data-tone={center.topic_ids[0]} data-selected="" aria-current="true">
            <span className="claim__title">{whole(center.title)}</span>
          </div>
          {beside}
        </div>
        {after.length > 0 && <div className="lg__col lg__col--after">{after}</div>}
        <svg className="lg__wires" aria-hidden="true">
          {[...wires].sort((a, b) => Number(a.id === hot) - Number(b.id === hot)).map((wire) => (
            <g key={wire.id} data-lit={wire.id === hot ? "" : undefined}>
              <path className="wire" data-rel={wire.kind === "compare" ? "comparison" : undefined} data-lit={wire.id === hot && wire.kind !== "compare" ? "" : undefined} d={wire.d} />
              {wire.ours && <path className="wire" data-ours="" data-rel={wire.kind === "compare" ? "comparison" : undefined} data-lit={wire.id === hot && wire.kind !== "compare" ? "" : undefined} d={wire.ours} />}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

/** A hyphenated word ("14-day") stays on one line, so a title never breaks after its hyphen. */
function whole(title: string) {
  const parts = title.split(/(\S+-\S+)/);
  return parts.length === 1 ? title : parts.map((part, i) => i % 2 ? <span key={i} className="lg__word">{part}</span> : part);
}
