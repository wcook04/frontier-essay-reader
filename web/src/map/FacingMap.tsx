// The reasoning map as a page: the layout of facing.ts drawn at its own size, with no zoom. What does
// not fit the height scrolls. At rest every claim is one thing on the page, either its title or its
// short line, so opening a claim can move each thing from where it stood to where it goes: titles travel,
// and each short line of the opened claim runs out to the length of a title and opens into it.
// One clock drives the whole change, so the lines of the outline stay joined to the titles.

import { sideways } from "../phone";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ClaimEdge, EditionId } from "../api";
import { askAt, asks, type AskAt } from "../ask/AskCard";
import { useCorpus } from "../corpus";
import { reducedMotion } from "../theme";
import { MAP_COMPARE } from "../words";
import { TERMS, arrow, branchPath, layFacing, linksOf, rulePath, type Facing, type Hand, type Room, type Terms, type Wide } from "./facing";
import { treesOf, underOf, type MapModel } from "./model";
import "./facing.css";

/** Claims lit from outside the drawing: a topic pointed at, or a point in the list. */
export interface Glow {
  ids: ReadonlySet<string>;
  compared: boolean;
}

/** An essay whose main claim has scrolled out of sight, and the branch of it at the top of the page. */
export interface Away { edition: EditionId; title: string }

interface Props {
  model: MapModel;
  hand: Hand;
  /** A panel is open beside the drawing, or under it on a narrow window. */
  panel: boolean;
  /** Which essay a narrow window shows. */
  side: EditionId;
  glow: Glow | null;
  topics: boolean;
  /** The link pointed at, by its key, here or in the panel. */
  hot: string | null;
  onHot(key: string | null): void;
  /** The page has scrolled past an essay's main claim, or into another branch. */
  onAway?(list: readonly Away[]): void;
  /** The claim pointed at. */
  onPoint?(id: string | null): void;
  onSelect(id: string): void;
  onAsk(id: string, at: AskAt): void;
  onBackground(): void;
  /** A link's words pressed. */
  onLink(edge: ClaimEdge, other: string): void;
  /** The essays' names over their trees. A map opened from a file has its title above the drawing. */
  named?: boolean;
  /** Said once, when the room is known: whether every claim of the map fits the page. */
  onFits?(whole: boolean): void;
  label?: string;
  terms?: Terms;
  /** What stands under the last meeting of the essays, and at the foot of the page, while nothing is open. */
  middle?: ReactNode;
  foot?: ReactNode;
}

/** The width of the panel beside the drawing, as map.css sets it. */
const panelWidth = (rem: number) => Math.min(26 * rem, Math.max(24 * rem, window.innerWidth * 0.25));
const NARROW = 900;
/** The height of the row at the foot of the map. */
const FOOT = 40;

let measured: Promise<Wide> | null = null;
/** Text widths, once the page's own faces have arrived. A width grows with the size, so each text is measured once. */
function measurer(): Promise<Wide> {
  measured ??= (async () => {
    const css = getComputedStyle(document.documentElement);
    const sans = css.getPropertyValue("--font-sans"), serif = css.getPropertyValue("--font-serif");
    await Promise.all([`400 16px ${sans}`, `500 16px ${sans}`, `600 16px ${sans}`, `500 32px ${serif}`].map((font) => document.fonts.load(font).catch(() => [])));
    await document.fonts.ready;
    const pen = document.createElement("canvas").getContext("2d")!;
    const kept = new Map<string, number>();
    return (text, px, weight, isSerif) => {
      const key = `${isSerif ? "s" : ""}${weight}${text}`;
      let w = kept.get(key);
      if (w === undefined) {
        pen.font = `${weight} 100px ${isSerif ? serif : sans}`;
        kept.set(key, (w = pen.measureText(text).width / 100));
      }
      return w * px;
    };
  })();
  return measured;
}

export function FacingMap({ model, hand, panel, side, glow, topics, hot, onHot, onPoint, onAway, onSelect, onAsk, onBackground, onLink, named = true, onFits, label, terms = TERMS, middle, foot }: Props) {
  const corpus = useCorpus();
  const frame = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState<{ of: Wide } | null>(null);
  const [full, setFull] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    let live = true;
    void measurer().then((of) => live && setWide({ of }));
    return () => void (live = false);
  }, []);
  // The room is taken from the whole row, so the drawing knows its width beside the panel in the
  // same step as the panel opens, and moves once.
  useLayoutEffect(() => {
    const body = frame.current!.parentElement!;
    const read = () => setFull((was) => (was?.w === body.clientWidth && was.h === body.clientHeight ? was : { w: body.clientWidth, h: body.clientHeight }));
    read();
    const watch = new ResizeObserver(read);
    watch.observe(body);
    return () => watch.disconnect();
  }, []);

  const two = treesOf(model).length > 1;
  const essay = (edition: EditionId) => MAP_COMPARE.essayOf(corpus.short(edition));
  const room = useMemo<Room | null>(() => {
    if (!full || !full.w) return null;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const beside = window.innerWidth > 56 * 16 || sideways();
    const narrow = beside ? full.w - (sideways() ? full.w / 2 : panelWidth(rem)) : full.w;
    return { full, narrow, foot: foot ? FOOT : 0, floor: window.innerWidth >= 1440 ? 16 : 14, solo: two && full.w < NARROW ? side : null, names: named ? { amodei: essay("amodei"), openai: essay("openai") } : undefined,
      w: panel ? narrow : full.w, h: panel && !beside ? Math.round(full.h * 0.48) : full.h };
  }, [full, panel, side, two, named, !!foot]);
  const scene = useMemo(() => (wide && room ? layFacing(model, wide.of, hand, room, terms) : null), [wide, room, model, hand, terms]);
  const asked = useRef(false);
  useLayoutEffect(() => {
    if (!wide || !room || !onFits || asked.current) return;
    asked.current = true;
    onFits(layFacing(model, wide.of, { selected: null, pairs: [], all: true }, room, terms).h <= room.h + 1);
  }, [wide, room, onFits, model, terms]);
  const links = useMemo(() => linksOf(model, hand, terms), [model, hand, terms]);

  // ---- What is lit
  const inHand = !!hand.selected || hand.pairs.length > 0;
  const lit = useMemo(() => {
    const out = new Map<string, "own" | "across">();
    if (glow) for (const id of glow.ids) out.set(id, glow.compared ? "across" : "own");
    else for (const link of links) {
      if (!out.has(link.other) || link.kind !== "across") out.set(link.other, link.kind === "across" ? "across" : "own");
      if (!hand.selected) out.set(link.hub, "across");
    }
    return out;
  }, [glow, links, hand]);
  /** For a claim with no title on show: its short line, or that of the claim it is folded under. */
  const litMarks = useMemo(() => {
    const out = new Map<string, "own" | "across">();
    if (!scene) return out;
    const { above } = underOf(model);
    const marks = new Set(scene.marks.map((m) => m.id));
    const titles = new Set(scene.titles.map((t) => t.id));
    for (const [id, how] of lit) {
      let at: string | undefined = id;
      while (at && !marks.has(at) && !titles.has(at)) at = above.get(at);
      if (at && marks.has(at)) out.set(at, how);
    }
    return out;
  }, [scene, lit, model]);
  const pointed = links.find((link) => link.key === hot);

  // ---- The page's scroll: a claim opened from the map as it rests goes back to the same place.
  const scrolled = useRef(0);
  const resting = useRef(0);
  const was = useRef<{ scene: Facing; hand: Hand } | null>(null);
  const shown = useRef(new Map<string, Record<string, number>>());
  const clock = useRef(0);

  useLayoutEffect(() => {
    const el = frame.current, w = world.current;
    if (!scene || !el || !w || !room) return;
    const last = was.current;
    was.current = { scene, hand };
    const from = scrolled.current;
    const wasOpen = !!last && (!!last.hand.selected || last.hand.pairs.length > 0);
    if (last && !wasOpen) resting.current = from;
    let to = from;
    if (!inHand) to = wasOpen ? resting.current : from;
    else if (!last || last.hand !== hand) {
      // The claim in hand with everything it opened, or as much of it as fits from its top.
      const ids = new Set([...links.flatMap((link) => (link.kind === "own" && !hand.link ? [] : [link.hub, link.other])), ...(hand.selected ? [hand.selected] : [])]);
      const mine = scene.titles.filter((t) => t.id === hand.selected);
      const all = [...scene.titles.filter((t) => ids.has(t.id)).map((t) => t.row), ...scene.words];
      const hubTop = Math.min(...(mine.length ? mine : all).map((b) => b.y)) - 40;
      const bottom = Math.max(...all.map((b) => b.y + b.h)) + 16;
      const top = Math.min(...all.map((b) => b.y)) - 40;
      if (scene.h <= room.h) to = 0;
      else if (bottom - top <= room.h) to = Math.min(Math.max(from, bottom - room.h), top);
      else to = Math.max(Math.min(hubTop, Math.max(from, bottom - room.h)), 0);
    }
    el.scrollTop = Math.max(0, to);
    scrolled.current = el.scrollTop;
    tell(scene);
    move(w, scene, last?.scene === scene ? null : last && last.hand !== hand ? scrolled.current - from : null, shown.current, clock);
  }, [scene, hand, inHand, links, room]);
  useEffect(() => () => cancelAnimationFrame(clock.current), []);

  // Which branch the top of the page is in, for each essay whose main claim is out of sight.
  const told = useRef("");
  const tell = (scene: Facing) => {
    if (!onAway) return;
    const y = scrolled.current;
    const list = treesOf(model).flatMap((edition): Away[] => {
      const mine = scene.titles.filter((t) => t.edition === edition);
      const main = mine.find((t) => t.main);
      if (!main || main.y + main.h / 2 >= y) return [];
      const branch = mine.filter((t) => t.depth === 1 && t.row.y < y + 60).pop() ?? main;
      return [{ edition, title: model.claims.get(branch.id)!.title }];
    });
    const key = list.map((each) => each.title).join("\n");
    if (key !== told.current) onAway(list);
    told.current = key;
  };

  // ---- Pointer and keys
  const point = useCallback((id: string | null) => onPoint?.(id), [onPoint]);
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !scene) return;
    const id = (event.target as HTMLElement).closest<HTMLElement>(".map-card")?.dataset.claim;
    const here = scene.titles.find((t) => t.id === id);
    if (!here) return;
    const mine = scene.titles.filter((t) => t.edition === here.edition).sort((a, b) => a.y - b.y);
    const at = mine.indexOf(here);
    const next = event.key === "ArrowDown" ? mine[at + 1] : event.key === "ArrowUp" ? mine[at - 1]
      : event.key === "ArrowLeft" || event.key === "ArrowRight"
        ? scene.titles.filter((t) => t.edition !== here.edition).sort((a, b) => Math.abs(a.y + a.h / 2 - here.y - here.h / 2) - Math.abs(b.y + b.h / 2 - here.y - here.h / 2))[0]
        : undefined;
    if (!next) return;
    event.preventDefault();
    world.current?.querySelector<HTMLElement>(`.map-card[data-claim="${CSS.escape(next.id)}"]`)?.focus();
  };
  const ask = (event: React.MouseEvent) => {
    const claim = (event.target as HTMLElement).closest<HTMLElement>(".map-card");
    if (!claim || !asks(event)) return false;
    event.preventDefault();
    event.stopPropagation();
    onAsk(claim.dataset.claim!, askAt(event, claim.querySelector(".map-card__t") ?? claim));
    return true;
  };

  const u = scene?.u ?? 1;
  const { total } = underOf(model);
  const order = scene ? [...scene.titles].sort((a, b) => Number(a.edition !== "amodei") - Number(b.edition !== "amodei") || a.y - b.y) : [];
  // The entries at the foot have a row of their own under both outlines.
  const rest = !inHand && !panel;
  const height = scene && room ? Math.max(room.h, scene.h + (rest && foot ? FOOT + (room.solo ? 150 : 0) : 0)) : 0;

  return (
    <div ref={frame} className="map-canvas" role="group" aria-label={label ?? MAP_COMPARE.canvas} data-hand={inHand || glow ? "" : undefined} data-topics={topics ? "" : undefined} data-solo={room?.solo ? "" : undefined}
      tabIndex={-1}
      onScroll={(event) => {
        scrolled.current = event.currentTarget.scrollTop;
        if (scene) tell(scene);
      }}
      onKeyDown={onKeyDown}
      onClickCapture={ask}
      onContextMenu={ask}
      onClick={(event) => !(event.target as HTMLElement).closest("button, a") && onBackground()}>
      {scene && room && (
        <div ref={world} className="map-world" style={{ width: room.w, height, fontSize: 16 * u }}>
          <svg className="map-lines" width={room.w} height={height} aria-hidden="true">
            {scene.rules.map((r) => <path key={r.root} data-k={`r:${r.root}`} data-lit={isLitRule(r.root) ? "" : undefined} className="map-line map-line--rule" d={rulePath(r)} />)}
            {/* The lines of the claim in hand last, over the others that share their way down. */}
            {scene.branches.map((b) => ({ b, link: glow ? undefined : links.find((each) => each.kind === "tree" && each.low === b.id) })).sort((p, q) => Number(!!p.link) - Number(!!q.link)).map(({ b, link }) => (
              <path key={b.id} data-k={`b:${b.id}`} data-lit={link ? "" : undefined} data-hot={link && link.key === hot ? "" : undefined} className="map-line" d={branchPath(b, u)} />
            ))}
            {!glow && scene.across.map((a) => <path key={a.key} data-k={`f:${a.key}`} className="map-line map-line--across" data-hot={pointed && a.keys.includes(pointed.key) ? "" : undefined} data-rest={inHand ? undefined : ""} d={a.d} />)}
            {!glow && scene.ends.map((e) => <path key={e.key} data-k={`f:end:${e.key}`} className="map-line map-line--stub" data-hot={e.key === hot ? "" : undefined} data-ours={ours(e.key)} d={e.line} />)}
            {!glow && scene.ends.map((e) => e.head && <path key={`${e.key}>`} data-k={`f:end>:${e.key}`} className="map-line map-line--stub" data-hot={e.key === hot ? "" : undefined} d={e.head} />)}
            {!glow && scene.bridge && <path data-k={`f:bridge:${scene.bridge.key}`} className="map-line map-line--stub map-line--bridge" data-ours={ours(scene.bridge.key)} d={scene.bridge.line} />}
            {!glow && scene.bridge?.head && <path data-k={`f:bridge>:${scene.bridge.key}`} className="map-line map-line--stub map-line--bridge" d={scene.bridge.head} />}
            {scene.words.map((w) => {
              if (!w.stub) return null;
              const { line, head } = arrow(w.stub.x0, w.stub.x1, w.stub.y, w.link.way === "out" ? "end" : w.link.way === "in" ? "start" : null, u);
              const lit = w.link.key === hot ? "" : undefined;
              return (
                <Fragment key={w.link.key}>
                  <path data-k={`f:${w.link.key}`} className="map-line map-line--stub" data-compare={w.link.kind === "across" ? "" : undefined} data-hot={lit} data-ours={ours(w.link.key)} d={line} />
                  {head && <path data-k={`f:>${w.link.key}`} className="map-line map-line--stub" data-hot={lit} d={head} />}
                </Fragment>
              );
            })}
          </svg>
          {/* On a phone the bar has no room for the key, so it stands at the end of the essay's name. */}
          {named && room?.solo && scene.heads[0] && <span className="map-key map-key--solo" style={{ top: scene.heads[0].y }}>{MAP_COMPARE.ours}</span>}
          {named && scene.heads.map((h) => (
            <h2 key={h.edition} data-k={`h:${h.edition}`} className="map-essay" style={{ left: h.right ? h.x - h.w : h.x, top: h.y, width: h.w, textAlign: h.right ? "right" : undefined }}>
              {essay(h.edition)}
            </h2>
          ))}
          {scene.groups.map((g) => (
            <span key={g.key} data-k={`g:${g.key}`} className="map-group" data-right={g.right ? "" : undefined} style={{ left: g.x, top: g.y, height: g.h }}>{g.text}</span>
          ))}
          {scene.marks.map((m) => (
            <i key={m.id} data-k={`m:${m.id}`} className="map-mark" data-tone={model.claims.get(m.id)!.topic_ids[0]} data-lit={litMarks.get(m.id)} data-hot={pointed?.other === m.id ? "" : undefined}
              style={{ left: m.x, top: m.y, width: m.w, height: m.h }} />
          ))}
          {scene.runs.map((run) => (
            <button key={run.ids[0]} type="button" className="map-run" aria-label={MAP_COMPARE.closedUp(run.ids.length)} title={`${run.ids.map((id) => model.claims.get(id)!.title).join("\n")}`}
              style={{ left: run.x - 4 * u, top: run.y - 3 * u, width: run.w + 8 * u, height: run.h + 6 * u }} onClick={onBackground} />
          ))}
          {order.map((t) => {
            const claim = model.claims.get(t.id)!;
            const link = links.find((each) => each.other === t.id || (!hand.selected && each.hub === t.id));
            const selected = hand.selected === t.id;
            const how = selected ? undefined : lit.get(t.id);
            const under = total.get(t.id) ?? 0;
            return (
              <button key={t.id} type="button" className="map-card" data-claim={t.id} data-tone={claim.topic_ids[0]} data-main={t.main ? "" : undefined} data-mode={t.mode}
                data-selected={selected ? "" : undefined} data-lit={how} data-dimmed={(inHand || glow) && !how && !selected ? "" : undefined} data-hot={pointed && (pointed.other === t.id || (!hand.selected && pointed.hub === t.id)) ? "" : undefined}
                data-right={!room.solo && t.edition === "openai" ? "" : undefined} data-folded={t.folded || undefined}
                aria-expanded={under > 0 ? t.folded === 0 : undefined} aria-current={selected ? "true" : undefined}
                style={{ left: t.row.x, top: t.row.y, width: t.row.w, height: t.row.h }}
                onClick={() => onSelect(t.id)}
                onPointerEnter={() => {
                  point(t.id);
                  if (link) onHot(link.key);
                }}
                onPointerLeave={() => {
                  point(null);
                  if (link) onHot(null);
                }}
                onFocus={() => point(t.id)} onBlur={() => point(null)}>
                <span data-k={`t:${t.id}`} className="map-card__t" style={{ left: t.x - t.row.x, top: t.y - t.row.y, width: t.w, height: t.h, fontSize: t.px, fontWeight: t.weight }}>
                  {t.lines.map((line, i) => <span key={i}>{line}{i < t.lines.length - 1 ? " " : ""}</span>)}
                </span>
                {t.folded > 0 && <span className="sr-only">. {MAP_COMPARE.unfoldTip(t.folded)}</span>}
              </button>
            );
          })}
          {scene.gloss && order.map((t, i) => {
            // As many lines as the rows leave room for.
            const px = Math.max(16, 12.8 * u), line = 1.25 * px;
            const above = i ? t.y + t.h / 2 - order[i - 1].y - order[i - 1].h / 2 : Infinity;
            const below = i < order.length - 1 ? order[i + 1].y + order[i + 1].h / 2 - t.y - t.h / 2 : Infinity;
            const lines = Math.max(1, Math.min(3, Math.floor((Math.min(above, below) - 1) / line)));
            const text = model.claims.get(t.id)!.text;
            return text && text !== t.lines.join(" ") && (
              <p key={t.id} data-k={`f:g:${t.id}`} className="map-gloss" aria-hidden="true" style={{ left: scene.gloss!.x, top: t.y + t.h / 2, width: scene.gloss!.w, fontSize: px }}><span style={{ WebkitLineClamp: lines }}>{text}</span></p>
            );
          })}
          {!glow && scene.words.map((w) => (
            <button key={w.link.key} type="button" data-k={`f:w:${w.link.key}`} className="map-word" data-to={w.link.other} data-compare={w.link.edge.comparison_id || undefined} data-basis={w.link.basis} data-hot={w.link.key === hot ? "" : undefined} data-right={w.right ? "" : undefined}
              style={{ left: w.x, top: w.y, width: w.w, height: w.h, lineHeight: `${w.line}px` }} title={w.link.edge.reads_as || undefined}
              aria-label={MAP_COMPARE.labelFor(w.link.text, model.claims.get(w.link.other)!.title)}
              onClick={() => onLink(w.link.edge, w.link.other)}
              onFocus={() => onHot(w.link.key)} onBlur={() => onHot(null)} onPointerEnter={() => onHot(w.link.key)} onPointerLeave={() => onHot(null)}>
              {w.lines.map((line, i) => <span key={i} className="map-word__says">{i ? " " : ""}{line}</span>)}
              {w.stub?.name.map((line, i) => <span key={`n${i}`} className="map-word__name">{line}</span>)}
            </button>
          ))}
          {!glow && scene.meets.map((m) => (
            <button key={m.edge.from + m.edge.to} type="button" data-k={`f:meet:${m.edge.from}`} className="map-meet" data-level={m.level} style={{ left: m.x, top: m.y, width: m.w + 2 }} title={m.edge.reads_as || m.edge.why} onClick={() => onLink(m.edge, m.edge.to)}>
              <b>{m.stance}</b><span>{m.label}</span>
            </button>
          ))}
          {rest && middle && (scene.foot ? <div className="map-middle" style={{ left: scene.foot.x, top: scene.foot.y }}>{middle}</div> : room.solo && <div className="map-middle" style={{ left: 14, top: scene.h, transform: "none" }}>{middle}</div>)}
          {rest && foot && <div className="map-foot">{foot}</div>}
        </div>
      )}
    </div>
  );

  /** The links that are this site's reading are dashed. */
  function ours(key: string) {
    return links.find((link) => link.key === key)?.basis === "reconstructed" ? "" : undefined;
  }
  function isLitRule(root: string) {
    return !glow && links.some((link) => link.kind === "tree" && (link.hub === root || link.other === root));
  }
}

// ---- The change from one state to the next --------------------------------------------------------

type Geo = Record<string, number>;
const MOVE = 260, STEP_MS = 13, LATE = 130;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const part = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

function geometry(scene: Facing): Map<string, Geo> {
  const out = new Map<string, Geo>();
  for (const t of scene.titles) out.set(`t:${t.id}`, { x: t.x, y: t.y, w: t.w, h: t.h, px: t.px });
  for (const m of scene.marks) out.set(`m:${m.id}`, { x: m.x, y: m.y, w: m.w, h: m.h });
  for (const b of scene.branches) out.set(`b:${b.id}`, { x: b.x, y0: b.y0, y1: b.y1, to: b.to, against: Number(b.against), ours: Number(b.ours) });
  for (const r of scene.rules) out.set(`r:${r.root}`, { x: r.x, x1: r.x1, y: r.y, r: r.r, down: Number(r.down) });
  for (const g of scene.groups) out.set(`g:${g.key}`, { x: g.x, y: g.y });
  for (const h of scene.heads) out.set(`h:${h.edition}`, { x: h.x, y: h.y });
  return out;
}

/**
 * Take the drawing from what is on the screen to what React has just set. `slid` is how far the page
 * scrolled in the same step, or null to change at once. `shown` holds what is on the screen now, also
 * halfway through a change, so a second press takes over from there.
 */
function move(world: HTMLElement, scene: Facing, slid: number | null, shown: Map<string, Geo>, clock: { current: number }) {
  cancelAnimationFrame(clock.current);
  world.querySelectorAll(".map-ghost").forEach((el) => el.remove());
  const target = geometry(scene);
  const nodes = new Map([...world.querySelectorAll<HTMLElement>("[data-k]")].map((el) => [el.dataset.k!, el]));
  const settle = () => {
    for (const [key, el] of nodes) {
      el.style.removeProperty("transform");
      el.style.removeProperty("opacity");
      el.style.removeProperty("clip-path");
      const g = target.get(key);
      if (g && key.startsWith("b:")) el.setAttribute("d", branchPath({ x: g.x, y0: g.y0, y1: g.y1, to: g.to, against: !!g.against, ours: !!g.ours }, scene.u));
      if (g && key.startsWith("r:")) el.setAttribute("d", rulePath({ root: "", x: g.x, x1: g.x1, y: g.y, r: g.r, down: !!g.down }));
    }
    shown.clear();
    for (const [key, g] of target) shown.set(key, g);
  };
  if (slid === null || !shown.size || reducedMotion() || document.hidden) return settle();

  const before = new Map([...shown].map(([key, g]) => {
    const at = { ...g };
    for (const k of ["y", "y0", "y1"]) if (at[k] !== undefined) at[k] += slid;
    return [key, at];
  }));
  const steps: ((ms: number) => void)[] = [];
  const mix = (a: Geo, b: Geo, t: number): Geo => Object.fromEntries(Object.keys(b).map((k) => [k, (a[k] ?? b[k]) + (b[k] - (a[k] ?? b[k])) * t]));
  let late = 0;
  // From the top of the page down, so the lines of the opened claim open in the order they are read.
  const keys = [...nodes.keys()].sort((a, b) => (target.get(a)?.y ?? 0) - (target.get(b)?.y ?? 0));
  for (const key of keys) {
    const el = nodes.get(key)!;
    const g = target.get(key);
    const kind = key[0], id = key.slice(2);
    const old = before.get(key);
    if (!g) {
      steps.push((ms) => (el.style.opacity = String(part(ms, 150, 290))));
      continue;
    }
    if (old) {
      if (kind === "b" || kind === "r") steps.push((ms) => {
        const at = mix(old, g, ease(part(ms, 0, MOVE)));
        shown.set(key, at);
        el.setAttribute("d", kind === "b" ? branchPath({ x: at.x, y0: at.y0, y1: at.y1, to: at.to, against: !!g.against, ours: !!g.ours }, scene.u) : rulePath({ root: "", x: at.x, x1: at.x1, y: at.y, r: at.r, down: !!g.down }));
      });
      else steps.push((ms) => {
        const at = mix(old, g, ease(part(ms, 0, MOVE)));
        shown.set(key, at);
        el.style.transform = kind === "m" ? `translate(${at.x - g.x}px, ${at.y - g.y}px) scale(${at.w / g.w}, ${at.h / g.h})`
          : `translate(${at.x - g.x}px, ${at.y - g.y}px)${kind === "t" ? ` scale(${at.px / g.px})` : ""}`;
      });
      continue;
    }
    const line = kind === "t" ? before.get(`m:${id}`) : undefined;
    const title = kind === "m" ? before.get(`t:${id}`) : undefined;
    if (line) {
      // The short line that stood for this claim runs to the middle of its title, at the title's
      // length, and the title opens out of it.
      const wait = Math.min(late++ * STEP_MS, LATE);
      const ghost = document.createElement("i");
      ghost.className = "map-mark map-ghost";
      Object.assign(ghost.style, { left: "0", top: "0", width: "1px", height: "1px" });
      world.append(ghost);
      const thick = 2.25 * scene.u;
      const full = { x: g.x, y: g.y + g.h / 2 - thick / 2, w: g.w, h: thick };
      steps.push((ms) => {
        const at = mix(line, full, ease(part(ms, wait, wait + 180)));
        const open = part(ms, wait + 140, wait + 250);
        ghost.style.transform = `translate(${at.x}px, ${at.y}px) scale(${at.w}, ${at.h})`;
        ghost.style.opacity = String(1 - open);
        el.style.clipPath = `inset(${50 * (1 - open)}% -20px)`;
        el.style.opacity = open > 0 ? "1" : "0";
        shown.set(key, open > 0.5 ? g : { ...g, ...at, px: g.px });
      });
    } else if (title) {
      // And back: the title draws in to a line, which goes to its place beside the claim above it.
      const from = { x: title.x, y: title.y + title.h / 2 - g.h / 2, w: title.w, h: g.h };
      steps.push((ms) => {
        const at = mix(from, g, ease(part(ms, 0, MOVE)));
        shown.set(key, at);
        el.style.transform = `translate(${at.x - g.x}px, ${at.y - g.y}px) scale(${at.w / g.w}, 1)`;
      });
    } else steps.push((ms) => {
      el.style.opacity = String(part(ms, 150, 290));
      shown.set(key, g);
    });
  }
  const ends = MOVE + LATE + 20;
  const begun = performance.now();
  const tick = (now: number) => {
    const ms = Math.max(0, now - begun);
    if (ms >= ends) {
      world.querySelectorAll(".map-ghost").forEach((el) => el.remove());
      return settle();
    }
    for (const step of steps) step(ms);
    clock.current = requestAnimationFrame(tick);
  };
  for (const key of [...shown.keys()]) if (!target.has(key)) shown.delete(key);
  tick(begun);
}
