// The reasoning map: both essays' claims side by side on one canvas that takes the whole width,
// one quiet row above it (what to do, three switches for the links between the essays, every
// claim and the topic key, zoom), and a panel beside or below the diagram that opens only for a
// selected claim, a comparison, or the list of points the essays are compared on. The address holds
// the selected claim.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useCorpus, useGraph } from "../corpus";
import { navigate, type Route } from "../router";
import { MAP_COMPARE, READING } from "../words";
import { Panel, type PanelTab } from "./Inspector";
import { MapCanvas, type CameraApi, type MapFocus } from "./MapCanvas";
import { EDITIONS, allOpen, claimsUnder, edgeKey, foldModel, modelFor, shownFor, underOf } from "./model";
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
  const camera = useRef<CameraApi | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const claimParam = route.view === "map" ? route.claim : undefined;
  const selected = claimParam && model?.claims.has(claimParam) ? claimParam : null;
  const row = route.view === "map" && !selected ? route.row : undefined;
  const pinned = row && model?.members.has(row) ? row : null;
  const pairId = route.view === "map" ? route.pair : undefined;
  // Whichever card was selected first, keep the author's direction and reject
  // attempts to open a cross-essay comparison as an internal link.
  const neighbour = route.view === "map" && route.panel === "links" ? route.link : undefined;
  const link = selected && neighbour ? model?.edges.find((e) => !e.comparison_id && e.note_id &&
    ((e.from === selected && e.to === neighbour) || (e.to === selected && e.from === neighbour))) : undefined;
  const pair = pinned ? model?.pairs.get(pinned)?.find((e) => edgeKey(e) === pairId) : link;
  const context = route.view === "map" && !!route.context;
  const focused = !!pair && !context;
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
  const pointOnMap = (key: string | null) => {
    setHot(key);
    window.clearTimeout(aim.current);
    aim.current = window.setTimeout(() => setAimed(key), key ? 120 : 200);
  };
  useEffect(() => () => window.clearTimeout(aim.current), []);
  // Cards the reader folded while they were selected: selecting does not open them again until chosen anew.
  const shutRef = useRef(new Set<string>());
  useEffect(() => {
    window.clearTimeout(aim.current);
    setAimed(null);
    setHot(null);
    setHoverRow(null);
  }, [selected, pinned, pair]);

  const open = !!(selected || pinned || meet);
  // The line that says what Esc does shows until the reader has used the key twice.
  const [learnt, setLearnt] = useState(escapeLearnt);

  // ---- Folding: the map opens on each essay's main claim and the claims directly under it.
  // `unfolded` holds the cards the reader opened with a fold marker or a switch, and only those.
  // What a selected claim, an open comparison or the list of points puts on show lasts while it
  // is open: closing it leaves the map as the reader had it, so opening one claim after another
  // never piles up.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string> | null>(null);
  const opened = useMemo(() => {
    if (!model) return new Set<string>();
    const set = new Set<string>(unfolded ?? Object.values(model.roots));
    // A selected claim shows the claims under it, and the claims that hang beside it stay on show,
    // so the reader can step from one to the next without the group folding away between them.
    const { kids, above } = underOf(model);
    if (selected && kids.has(selected) && !shutRef.current.has(selected)) set.add(selected);
    const over = selected && above.get(selected);
    if (over) set.add(over);
    return set;
  }, [model, unfolded, selected]);
  const layout = useMemo(() => {
    if (!model) return null;
    // What the address names is always on show: a selected claim and every claim of an open comparison.
    const need = [selected, neighbour, ...(pinned ? [...(model.members.get(pinned) ?? []), ...(model.pairs.get(pinned) ?? []).flatMap((e) => [e.from, e.to])] : [])];
    // Every claim the selected one links to, in either essay, so each of its links has a line to follow.
    if (selected) for (const e of model.edges) if (e.from === selected || e.to === selected) need.push(e.from === selected ? e.to : e.from);
    return foldModel(model, shownFor(model, opened, need.filter((id): id is string => !!id && model.claims.has(id))));
  }, [model, opened, selected, neighbour, pinned]);
  /** The reader has opened cards beyond the view the map starts on. */
  const byHand = !!model && !!unfolded && [...unfolded].some((id) => !Object.values(model.roots).includes(id));
  const foldBack = () => {
    shutRef.current.clear();
    setMeet(false);
    setUnfolded(null);
    if (selected || pinned) navigate({ view: "map" });
  };
  const fold = (id: string) => {
    if (!model) return;
    const next = new Set(unfolded ?? Object.values(model.roots));
    if (opened.has(id)) {
      next.delete(id);
      shutRef.current.add(id);
      // Folding away a claim above the selected one lets the selection go.
      if (selected && claimsUnder(model, id).has(selected)) navigate({ view: "map" });
      if (pinned) navigate({ view: "map" });
    } else {
      next.add(id);
      shutRef.current.delete(id);
    }
    if (meet) setMeet(false);
    setUnfolded(next);
  };
  const everything = !!model && !!layout && layout === model;
  const pending = useRef<Set<string> | null>(null);
  const foldAll = (edition: EditionId, on: boolean, both = false) => {
    if (!model) return;
    const mine = (id: string) => model.claims.get(id)?.edition === edition;
    // The switch folds or opens both essays in one go: the second call builds on the first.
    const next = new Set([...(both && pending.current ? pending.current : unfolded ?? Object.values(model.roots))].filter((id) => !mine(id)));
    pending.current = both ? next : null;
    queueMicrotask(() => (pending.current = null));
    if (on) for (const id of allOpen(model)) mine(id) && next.add(id);
    else {
      next.add(model.roots[edition]);
      if ((selected && mine(selected) && selected !== model.roots[edition]) || pinned) navigate({ view: "map" });
    }
    shutRef.current.clear();
    if (meet) setMeet(false);
    setUnfolded(next);
  };

  const select = (id: string) => {
    setHoverRow(null);
    shutRef.current.delete(id);
    navigate({ view: "map", claim: id, panel });
  };
  const pin = (id: string) => {
    setHoverRow(null);
    navigate({ view: "map", row: id });
  };
  /** Close what is open, one thing at a time: a link, then the comparison or claim, then the list of points, then the cards the reader unfolded. True when there was something to close. */
  const close = (): boolean => {
    if (link && selected) {
      select(selected);
    } else if (pinned || selected) {
      navigate({ view: "map" });
    } else if (meet) {
      setMeet(false);
    } else if (byHand) {
      foldBack();
    } else return false;
    return true;
  };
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

  const focus = useMemo<MapFocus | null>(() => {
    if (!model) return null;
    const between = (cards: Set<string>) => new Set(model.drawn.filter((e) => cards.has(e.from) && cards.has(e.to)).map(edgeKey));
    if (hoverTopic) {
      const cards = new Set([...model.claims.values()].filter((c) => c.topic_ids.includes(hoverTopic)).map((c) => c.id));
      return { cards, edges: between(cards) };
    }
    if (link) return { cards: new Set([link.from, link.to]), edges: new Set([edgeKey(link)]) };
    // A claim folded away is lit as the card it is folded under: the list of points leaves the map as the reader has it.
    const shown = new Set(layout ? EDITIONS.flatMap((edition) => layout.byEdition[edition]) : []);
    const { above } = underOf(model);
    const onShow = (ids: Iterable<string>) => {
      const cards = new Set<string>();
      for (const id of ids) {
        let at: string | undefined = id;
        for (let guard = 0; at && !shown.has(at) && guard <= model.claims.size; guard++) at = above.get(at);
        if (at) cards.add(at);
      }
      return cards;
    };
    const comparison = hoverRow ?? pinned;
    if (comparison) {
      const pairs = pair && pinned === comparison ? [pair] : model.pairs.get(comparison);
      const cards = pairs ? new Set(pairs.flatMap((e) => [e.from, e.to])) : model.members.get(comparison) ?? new Set<string>();
      return { cards: comparison === pinned ? cards : onShow(cards), edges: new Set<string>(), comparison };
    }
    if (selected) {
      const cards = new Set([selected, ...model.claims.get(selected)!.alongside]);
      const edges = new Set<string>();
      for (const e of model.drawn)
        if (e.from === selected || e.to === selected) {
          cards.add(e.from);
          cards.add(e.to);
          edges.add(edgeKey(e));
        }
      return { cards, edges };
    }
    if (meet) {
      // Only the cards: lighting the arrows among them in amber would read as a selection.
      const cards = onShow([...model.claims.values()].filter((c) => c.comparisons.length > 0).map((c) => c.id));
      return { cards, edges: new Set<string>() };
    }
    return null;
  }, [model, layout, hoverTopic, hoverRow, pinned, pair, link, selected, meet]);

  if (!model || !layout) return <p className="app-state">Loading the map</p>;

  return (
    <div className="map" ref={page}>
      <div className="map-head">
        <p className="map-head__say">
          {!learnt && (open || byHand) ? (
            <span className="map-head__esc">
              {MAP_COMPARE.escLead} <kbd className="kbd">Esc</kbd> {MAP_COMPARE.escDoes(link ? "link" : selected ? "claim" : pinned ? "comparison" : meet ? "list" : "map")}
            </span>
          ) : MAP_COMPARE.guide}
        </p>
        {byHand && (
          <button type="button" className="control control--plain map-head__btn map-head__fold" onClick={foldBack} title={MAP_COMPARE.foldBackTip}>
            {MAP_COMPARE.foldBack}
          </button>
        )}
        <div className="map-head__tools">
          <Switch on={meet} tip={MAP_COMPARE.betweenTip} onChange={(on) => {
            setMeet(on);
            // Turning the links on shows their list; turning them off closes a point opened from it.
            if (on || pinned) clearSelection();
          }}>
            <span className="map-switch__line comparison-link"><span className="rel-line" data-rel="comparison" /></span>
            {MAP_COMPARE.between}
          </Switch>
          <Switch on={everything} tip={MAP_COMPARE.allTip} onChange={(on) => {
            for (const edition of ["amodei", "openai"] as EditionId[]) foldAll(edition, on, true);
          }}>{MAP_COMPARE.allClaims}</Switch>
          <Switch on={topicsOpen} tip={MAP_COMPARE.topicsTip} onChange={setTopicsOpen}>{READING.topics}</Switch>
          <span className="map-head__zoom">
            <button type="button" className="control control--plain map-head__btn map-head__btn--icon" onClick={() => camera.current?.zoomBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out">
              −
            </button>
            <button type="button" className="control control--plain map-head__btn map-head__btn--icon" onClick={() => camera.current?.zoomBy(1.25)} aria-label="Zoom in" title="Zoom in">
              +
            </button>
            <button type="button" className="control control--plain map-head__btn" onClick={() => camera.current?.fit()} title={focused ? MAP_COMPARE.fitPair : MAP_COMPARE.fit}>
              Fit
            </button>
          </span>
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
        <MapCanvas model={model} layout={layout} open={opened} onFold={fold} onFoldAll={foldAll} selected={selected} focus={focus} pinned={pinned} pair={pair} focused={focused && !hoverTopic} peers={meet && !pinned && !selected} camera={camera} hot={hot} onHot={pointOnMap} onSelect={select} onBackground={clearSelection} />
        {open && (
          <Panel
            key={pair ? edgeKey(pair) : pinned ?? selected ?? "meet"}
            model={model}
            selected={selected}
            comparison={pinned}
            link={link}
            pairId={pair && edgeKey(pair)}
            context={context}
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
