// The reasoning map: the two essays' arguments facing each other over the whole width, one quiet row
// above them (what to do, and two switches), and a panel beside or below the drawing that opens only
// for a selected claim, a comparison, or the list of points the essays are compared on. The address
// holds the selected claim.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useCorpus, useGraph } from "../corpus";
import { navigate, type Route } from "../router";
import { ASK, MAP_COMPARE, PAGE_NAME, READING } from "../words";
import { AskCard, type AskAt, type AskItem } from "../ask/AskCard";
import { Panel, type PanelTab } from "./Inspector";
import { FacingMap, type Away, type Glow } from "./FacingMap";
import type { Hand } from "./facing";
import { ArgdownLinks } from "../argdown/Links";
import { EDITIONS, edgeKey, modelFor, underOf } from "./model";
import { useLayer } from "../way/layers";
import { escapeLearnt, noteEscape } from "./escape";
import type { EditionId } from "../api";
import "./map.css";

/** A two-state switch drawn in the site's style: a small track and knob, then its words. */
function Switch({ on, tip, onChange, children }: { on: boolean; tip: string; onChange(on: boolean): void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="map-switch" title={tip} onClick={() => onChange(!on)}>
      <span className="map-switch__track" aria-hidden="true"><span className="map-switch__knob" /></span>
      {children}
    </button>
  );
}

export function MapPage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const graph = useGraph();
  const model = useMemo(() => (graph ? modelFor(graph, corpus) : null), [graph, corpus]);
  const page = useRef<HTMLDivElement>(null);
  const claimParam = route.view === "map" ? route.claim : undefined;
  const selected = claimParam && model?.claims.has(claimParam) ? claimParam : null;
  const row = route.view === "map" && !selected ? route.row : undefined;
  const pinned = row && model?.members.has(row) ? row : null;
  const pairId = route.view === "map" ? route.pair : undefined;
  // Whichever card was selected first, keep the author's direction and reject
  // attempts to open a cross-essay comparison as an internal link.
  const neighbour = route.view === "map" && route.panel === "links" ? route.link : undefined;
  const link = selected && neighbour ? model?.edges.find((e) => !e.comparison_id &&
    ((e.from === selected && e.to === neighbour) || (e.to === selected && e.from === neighbour))) : undefined;
  const pair = pinned ? model?.pairs.get(pinned)?.find((e) => edgeKey(e) === pairId) : undefined;
  /** The one link the address opens: its two claims and the line between them are lit on the whole map. */
  const one = pair ?? link;
  const [meet, setMeet] = useState(false);
  const [hoverRow, setHoverRow] = useState<string | null>(null);
  const [hoverTopic, setHoverTopic] = useState<string | null>(null);
  const [topicsOpen, setTopicsOpen] = useState(false);
  useEffect(() => {
    if (!topicsOpen) setHoverTopic(null);
  }, [topicsOpen]);
  // The panel's tab is kept from claim to claim: selecting another claim changes the claim, not the tab.
  const panel = route.view === "map" ? route.panel : undefined;
  const tab: PanelTab = panel === "evidence" ? "others" : panel ?? "essay";
  const note = route.view === "map" ? route.note : undefined;
  const setTab = (next: PanelTab, note?: string) => {
    if (selected) navigate({ view: "map", claim: selected, link: link && neighbour,
      panel: next === "others" ? "evidence" : next === "links" ? "links" : undefined, note }, { replace: true });
  };
  // The link under the pointer, on the map or in the panel's list: each shows it in the other.
  const [hot, setHot] = useState<string | null>(null);
  // The link the panel shows in place of the selected claim: the one pointed at on the map. The
  // drawing answers the pointer at once. The panel follows when the pointer has rested on the
  // link and lets go a moment after it leaves, so crossing the map on the way elsewhere does
  // not flip the panel, and going from one link to the next does not flash the claim between.
  const [aimed, setAimed] = useState<string | null>(null);
  const aim = useRef<number | undefined>(undefined);
  // Selecting a claim lays the map out again, which can put a link's words under a pointer that has
  // not moved. A link counts as pointed at only once the pointer has moved since the selection.
  const still = useRef<{ at: { x: number; y: number }; under: string | null } | null>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const pointOnMap = (key: string | null) => {
    if (still.current) {
      still.current.under = key;
      return;
    }
    setHot(key);
    window.clearTimeout(aim.current);
    aim.current = window.setTimeout(() => setAimed(key), key ? 120 : 200);
  };
  useEffect(() => () => window.clearTimeout(aim.current), []);
  const pointAgain = useRef(pointOnMap);
  pointAgain.current = pointOnMap;
  useEffect(() => {
    const moved = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
      const held = still.current;
      if (!held || Math.hypot(event.clientX - held.at.x, event.clientY - held.at.y) < 4) return;
      still.current = null;
      if (held.under) pointAgain.current(held.under);
    };
    window.addEventListener("pointermove", moved, true);
    return () => window.removeEventListener("pointermove", moved, true);
  }, []);
  useEffect(() => {
    window.clearTimeout(aim.current);
    still.current = { at: pointer.current, under: null };
    setAimed(null);
    setHot(null);
    setHoverRow(null);
  }, [selected, pinned, one]);

  const open = !!(selected || pinned || meet);
  // The line that says what Esc does shows until the reader has used the key twice.
  const [learnt, setLearnt] = useState(escapeLearnt);

  // Every claim of both essays on show, or each essay's conclusion with the reasons directly under it.
  // What a selected claim or an open comparison puts on show lasts while it is open.
  const [all, setAll] = useState(false);
  // On a phone the essays take turns; a selected claim shows its own.
  const [side, setSide] = useState<EditionId>("amodei");
  const mine = selected && model?.claims.get(selected)?.edition;
  useEffect(() => {
    if (mine) setSide(mine);
  }, [mine]);
  const hand = useMemo<Hand>(() => ({ selected, link: link && edgeKey(link), pairs: pinned ? (pair ? [pair] : model?.pairs.get(pinned) ?? []) : [], all }), [selected, link, pinned, pair, model, all]);

  const select = (id: string) => {
    setHoverRow(null);
    navigate({ view: "map", claim: id, panel });
  };
  const pin = (id: string) => {
    setHoverRow(null);
    navigate({ view: "map", row: id });
  };
  /** Close what is open, one thing at a time: a link, then the comparison or claim, then the list of points, then every claim. True when there was something to close. */
  const close = (): boolean => {
    if (link && selected) {
      select(selected);
    } else if (pinned || selected) {
      // Closed from inside the panel, the focus goes to the claim's card rather than being lost with the panel.
      const card = selected && document.activeElement?.closest(".map-panel") ? document.querySelector<HTMLElement>(`.map-card[data-claim="${CSS.escape(selected)}"]`) : null;
      navigate({ view: "map" });
      card?.focus({ preventScroll: true });
    } else if (meet) {
      setMeet(false);
    } else if (all) {
      setAll(false);
    } else return false;
    return true;
  };
  // On a phone Back closes the same things, all but the choice to show every claim.
  useLayer((selected || pinned ? 1 : 0) + (link && selected ? 1 : 0) + (meet ? 1 : 0), () => void close());
  // A Control-click on a claim: a few questions about it, each answered in the panel.
  const [asked, setAsked] = useState<{ claim: string; at: AskAt } | null>(null);
  const questions = useMemo<AskItem[]>(() => {
    const claim = asked && model?.claims.get(asked.claim);
    if (!claim || !model) return [];
    const show = (panel?: "links" | "evidence") => () => {
      navigate({ view: "map", claim: claim.id, panel });
    };
    const rows: AskItem[] = [{ id: "essay", label: ASK.wording(corpus.short(claim.edition)), run: show() }];
    if (model.edges.some((e) => !e.comparison_id && (e.from === claim.id || e.to === claim.id))) rows.push({ id: "links", label: ASK.links, run: show("links") });
    if ((claim.evidence?.length ?? 0) + (claim.case_for?.length ?? 0) + (claim.case_against?.length ?? 0) > 0) rows.push({ id: "evidence", label: ASK.published, run: show("evidence") });
    if (claim.comparisons.length) rows.push({ id: "compare", label: ASK.other(corpus.short(corpus.other(claim.edition))), run: () => navigate({ view: "map", row: claim.comparisons[0] }) });
    return rows;
  }, [asked, model, corpus]);
  const clearSelection = () => {
    setHoverRow(null);
    if (selected || pinned) navigate({ view: "map" });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      if (close()) setLearnt(noteEscape());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Restore the row that opened the link, including when using browser Back.
  const previousLink = useRef<string | undefined>(undefined);
  useEffect(() => {
    const last = previousLink.current;
    previousLink.current = link && edgeKey(link);
    if (!last || link || panel !== "links") return;
    const row = Array.from(page.current?.querySelectorAll<HTMLAnchorElement>(".map-conn__read") ?? [])
      .find((el) => el.dataset.link === last);
    row?.focus({ preventScroll: true });
    row?.closest(".map-conn")?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [link, panel, selected]);

  // Claims lit by a topic pointed at in the key, or by a point pointed at in the list.
  const glow = useMemo<Glow | null>(() => {
    if (!model) return null;
    if (hoverTopic) return { ids: new Set([...model.claims.values()].filter((c) => c.topic_ids.includes(hoverTopic)).map((c) => c.id)), compared: false };
    if (hoverRow && hoverRow !== pinned) return { ids: new Set(model.pairs.get(hoverRow)?.flatMap((e) => [e.from, e.to]) ?? model.members.get(hoverRow)), compared: true };
    return null;
  }, [model, hoverTopic, hoverRow, pinned]);
  // The sentence of the claim under the pointer, in the row above the map.
  const [over, setOver] = useState<string | null>(null);
  useEffect(() => setOver(null), [selected, pinned, one]);
  const said = over && over !== selected ? model?.claims.get(over)?.text : null;

  // The branch at the top of the page in each essay, once its main claim has scrolled out of sight.
  const [away, setAway] = useState<readonly Away[]>([]);
  const links = useMemo(() => {
    if (!model) return { drawn: 0, of: 0 };
    return { drawn: [...underOf(model).by.values()].filter((each) => each.edge).length, of: model.edges.filter((e) => !e.comparison_id).length };
  }, [model]);

  if (!model) return <p className="app-state">Loading the map</p>;

  return (
    <div className="map" ref={page}>
      <h1 className="visually-hidden">{PAGE_NAME.map}</h1>
      <div className="map-head">
        <p className="map-head__say">
          {said ? <span className="map-head__said">{said}</span> : away.length > 0 ? away.map((each) => (
            <span key={each.edition} className="map-head__at"><b>{corpus.short(each.edition)}</b> {each.title}</span>
          )) : <>
            {all && !open ? <span className="map-head__all">{MAP_COMPARE.allSays(links.drawn, links.of)}</span> : !learnt && open ? (
              <span className="map-head__esc">
                {MAP_COMPARE.escLead} <kbd className="kbd">Esc</kbd> {MAP_COMPARE.escDoes(link ? "link" : selected ? "claim" : pinned ? "comparison" : "list")}
              </span>
            ) : !open && <span className="map-head__guide">{MAP_COMPARE.guide}</span>}
            <span className="map-key" title={MAP_COMPARE.oursTip}>{MAP_COMPARE.ours}</span>
          </>}
        </p>
        <div className="map-head__tools">
          <span className="map-sides" role="group" aria-label={MAP_COMPARE.sides}>
            {EDITIONS.map((each) => (
              <button key={each} type="button" aria-pressed={side === each} onClick={() => {
                if (mine && mine !== each) clearSelection();
                setSide(each);
              }}>{corpus.short(each)}</button>
            ))}
          </span>
          <Switch on={all} tip={MAP_COMPARE.allTip} onChange={setAll}>{MAP_COMPARE.allClaims}</Switch>
          <Switch on={topicsOpen} tip={MAP_COMPARE.topicsTip} onChange={setTopicsOpen}>{READING.topics}</Switch>
        </div>
        {topicsOpen && (
          <div className="map-topics" role="group" aria-label="Topic colours">
            {corpus.topicGroups.map((family) => (
              <div key={family.id} className="map-topics__family">
                <span className="map-topics__name">{family.name}</span>
                {family.topics.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="topic map-topics__topic"
                    data-tone={id}
                    data-on={hoverTopic === id ? "" : undefined}
                    onPointerEnter={() => setHoverTopic(id)}
                    onPointerLeave={() => setHoverTopic(null)}
                    onFocus={() => setHoverTopic(id)}
                    onBlur={() => setHoverTopic(null)}
                  >
                    <span className="topic__dot" />
                    {corpus.topic(id).label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="map-body">
        <FacingMap model={model} hand={hand} panel={open} side={side} glow={glow} topics={topicsOpen} hot={hot} onHot={pointOnMap} onPoint={setOver} onSelect={select} onAway={setAway}
          onAsk={(claim, at) => setAsked({ claim, at })} onBackground={clearSelection}
          onLink={(edge, other) => edge.comparison_id ? navigate(selected || pinned
            ? { view: "compare", row: edge.comparison_id, pair: edgeKey(edge), test: route.view === "map" && route.pair === edgeKey(edge) && route.test }
            : { view: "map", row: edge.comparison_id, pair: edgeKey(edge) })
            : selected && navigate({ view: "map", panel: "links", claim: selected, link: other })}
          middle={<button type="button" title={MAP_COMPARE.pointsTip} onClick={() => setMeet(true)}>{MAP_COMPARE.points(model.comparisons.length)}</button>}
          foot={<ArgdownLinks />} />
        {asked && questions.length > 0 && (
          <AskCard at={asked.at} title={ASK.claim} items={questions} onClose={() => setAsked(null)} />
        )}
        {open && (
          <Panel
            key={one ? edgeKey(one) : pinned ?? selected ?? "meet"}
            model={model}
            selected={selected}
            comparison={pinned}
            link={link}
            pairId={pair && edgeKey(pair)}
            meet={meet}
            tab={tab}
            noteOpen={note}
            onTab={setTab}
            hot={hot}
            onHot={setHot}
            pointed={selected && !link ? aimed : null}
            onSelect={select}
            onPin={pin}
            onHoverRow={setHoverRow}
            onClose={() => void close()}
          />
        )}
      </div>
    </div>
  );
}
