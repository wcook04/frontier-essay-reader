// The reasoning map: both essays' claims side by side on one canvas that takes the whole width,
// one quiet row above it (what to do, the four kinds of line, two switches for the links between the
// essays and for the topic key, zoom), and a panel beside or below the diagram that opens only for a
// selected claim, a comparison, or the list of points the essays are compared on. The address holds
// the selected claim.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useCorpus, useGraph } from "../corpus";
import { navigate, type Route } from "../router";
import { MAP_COMPARE, READING, RELATION } from "../words";
import { Panel, type PanelTab } from "./Inspector";
import { MapCanvas, type CameraApi, type MapFocus } from "./MapCanvas";
import { allOpen, chainTo, claimsUnder, edgeKey, foldModel, modelFor, shownFor, underOf } from "./model";
import type { EditionId } from "../api";
import "./map.css";

/** The line key: Supports and Motivates share the solid line; the panel names which. */
const KEY: { rel: "supports" | "qualifies" | "illustrates" | "addresses"; words: string }[] = [
  { rel: "supports", words: `${RELATION.supports.name} or ${RELATION.motivates.name.toLowerCase()}` },
  { rel: "qualifies", words: RELATION.qualifies.name },
  { rel: "illustrates", words: RELATION.illustrates.name },
  { rel: "addresses", words: RELATION.addresses.name },
];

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
  // Cards the reader folded while they were selected: selecting does not open them again until chosen anew.
  const shutRef = useRef(new Set<string>());
  useEffect(() => {
    setHot(null);
    setHoverRow(null);
  }, [selected, pinned, pair]);

  const open = !!(selected || pinned || meet);

  // ---- Folding: the map opens on each essay's main claim and the claims directly under it.
  const [unfolded, setUnfolded] = useState<ReadonlySet<string> | null>(null);
  const opened = useMemo(() => {
    if (!model) return new Set<string>();
    const set = new Set<string>(unfolded ?? Object.values(model.roots));
    // What the address names is always on show: a selected claim with the claims under it and
    // every claim of an open comparison.
    const need = [selected, neighbour, ...(pinned ? [...(model.members.get(pinned) ?? []), ...(model.pairs.get(pinned) ?? []).flatMap((e) => [e.from, e.to])] : [])];
    // Every claim the selected one links to, in either essay, so each of its links has a line to follow.
    if (selected) for (const e of model.edges) if (e.from === selected || e.to === selected) need.push(e.from === selected ? e.to : e.from);
    for (const id of need) if (id && model.claims.has(id)) for (const up of chainTo(model, id)) set.add(up);
    if (selected && underOf(model).kids.has(selected) && !shutRef.current.has(selected)) set.add(selected);
    // The links between the essays run across both whole arguments.
    if (meet && !pinned && !selected) for (const id of allOpen(model)) set.add(id);
    return set;
  }, [model, unfolded, selected, neighbour, pinned, meet]);
  // A card opened by selecting it stays open when the selection moves on.
  useEffect(() => {
    if (!model || meet) return;
    setUnfolded((was) => {
      const base = was ?? new Set(Object.values(model.roots));
      return [...opened].every((id) => base.has(id)) ? was : new Set([...base, ...opened]);
    });
  }, [model, opened, meet]);
  const layout = useMemo(() => (model ? foldModel(model, shownFor(model, opened)) : null), [model, opened]);
  const fold = (id: string) => {
    if (!model) return;
    const next = new Set(opened);
    if (next.has(id)) {
      next.delete(id);
      shutRef.current.add(id);
      // Folding away the selected claim, or a claim above it, lets the selection go.
      if (selected && (selected === id || claimsUnder(model, id).has(selected)) && !Object.values(model.roots).includes(selected)) {
        if (selected !== id) navigate({ view: "map" });
      }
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
    const next = new Set([...(both && pending.current ? pending.current : opened)].filter((id) => !mine(id)));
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
  /** Close what the panel shows: a comparison or claim first; the list of points last. */
  const close = () => {
    if (link && selected) {
      select(selected);
    } else if (pinned || selected) {
      navigate({ view: "map" });
    } else if (meet) {
      setMeet(false);
    }
  };
  const clearSelection = () => {
    setHoverRow(null);
    if (selected || pinned) navigate({ view: "map" });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      close();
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
    const comparison = hoverRow ?? pinned;
    if (comparison) {
      const pairs = pair && pinned === comparison ? [pair] : model.pairs.get(comparison);
      const cards = pairs ? new Set(pairs.flatMap((e) => [e.from, e.to])) : model.members.get(comparison) ?? new Set<string>();
      return { cards, edges: new Set<string>(), comparison };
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
      const cards = new Set([...model.claims.values()].filter((c) => c.comparisons.length > 0).map((c) => c.id));
      return { cards, edges: new Set<string>() };
    }
    return null;
  }, [model, hoverTopic, hoverRow, pinned, pair, link, selected, meet]);

  if (!model || !layout) return <p className="app-state">Loading the map</p>;

  return (
    <div className="map" ref={page}>
      <div className="map-head">
        <p className="map-head__say">{MAP_COMPARE.guide}</p>
        <ul className="map-key" aria-label="Lines">
          {KEY.map(({ rel, words }) => (
            <li key={rel} className="map-key__item">
              <span className="rel-line" data-rel={rel} />
              {words}
            </li>
          ))}
        </ul>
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
        <MapCanvas model={model} layout={layout} open={opened} onFold={fold} onFoldAll={foldAll} selected={selected} focus={focus} pinned={pinned} pair={pair} focused={focused && !hoverTopic} peers={meet && !pinned && !selected} camera={camera} hot={hot} onHot={setHot} onSelect={select} onBackground={clearSelection} />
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
            onSelect={select}
            onPin={pin}
            onHoverRow={setHoverRow}
            onClose={close}
          />
        )}
      </div>
    </div>
  );
}
