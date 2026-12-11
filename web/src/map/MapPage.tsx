// The reasoning map: both essays' claims side by side on one canvas that takes the whole width,
// one quiet row above it (what a card and an arrow are, the four kinds of line, topics, where the
// essays meet, zoom), and a panel over the right edge that opens only for a selected claim, a
// comparison, or the list of places where the essays meet. The address holds the selected claim.

import { useEffect, useMemo, useRef, useState } from "react";
import { useCorpus, useGraph } from "../corpus";
import { navigate, type Route } from "../router";
import { MAP_COMPARE, RELATION } from "../words";
import { Panel, type PanelTab } from "./Inspector";
import { MapCanvas, type CameraApi, type MapFocus } from "./MapCanvas";
import { buildModel, edgeKey } from "./model";
import "./map.css";

/** The line key: Supports and Motivates share the solid line; the panel names which. */
const KEY: { rel: "supports" | "qualifies" | "illustrates" | "addresses"; words: string }[] = [
  { rel: "supports", words: `${RELATION.supports.name} or ${RELATION.motivates.name.toLowerCase()}` },
  { rel: "qualifies", words: RELATION.qualifies.name },
  { rel: "illustrates", words: RELATION.illustrates.name },
  { rel: "addresses", words: RELATION.addresses.name },
];

export function MapPage({ route }: { route: Route }) {
  const corpus = useCorpus();
  const graph = useGraph();
  const model = useMemo(() => (graph ? buildModel(graph, corpus) : null), [graph, corpus]);
  const camera = useRef<CameraApi | null>(null);
  const page = useRef<HTMLDivElement>(null);
  const claimParam = route.view === "map" ? route.claim : undefined;
  const selected = claimParam && model?.claims.has(claimParam) ? claimParam : null;
  const row = route.view === "map" && !selected ? route.row : undefined;
  const pinned = row && model?.members.has(row) ? row : null;
  const [meet, setMeet] = useState(false);
  const [hoverRow, setHoverRow] = useState<string | null>(null);
  const [hoverTopic, setHoverTopic] = useState<string | null>(null);
  const [topicsOpen, setTopicsOpen] = useState(false);
  // The panel's tab is kept from claim to claim: selecting another claim changes the claim, not the tab.
  const [tab, setTab] = useState<PanelTab>("essay");
  // The link under the pointer, on the map or in the panel's list: each shows it in the other.
  const [hot, setHot] = useState<string | null>(null);
  useEffect(() => {
    setHot(null);
    setHoverRow(null);
  }, [selected, pinned]);

  const open = !!(selected || pinned || meet);

  const select = (id: string) => {
    setHoverRow(null);
    navigate({ view: "map", claim: id });
  };
  const pin = (id: string) => {
    setHoverRow(null);
    navigate({ view: "map", row: id });
  };
  /** Close what the panel shows: a comparison or claim first; the list of meeting places last. */
  const close = () => {
    if (pinned || selected) {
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
      if (topicsOpen) return setTopicsOpen(false);
      close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // The width the panel covers (map.css: clamp(24rem, 25vw, 26rem)), so the camera keeps cards clear of it.
  const unit = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  // The list of places where the essays meet lies along the bottom and covers no card's width, so
  // only a selected claim or comparison, whose panel is on the right, moves the camera.
  const cover = selected || pinned ? Math.round(Math.min(26 * unit, Math.max(24 * unit, window.innerWidth * 0.25))) : 0;
  const [fitKey] = useState(0);

  // The topics popover closes on a click outside it.
  useEffect(() => {
    if (!topicsOpen) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest(".map-topics")) setTopicsOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [topicsOpen]);

  const focus = useMemo<MapFocus | null>(() => {
    if (!model) return null;
    const between = (cards: Set<string>) => new Set(model.drawn.filter((e) => cards.has(e.from) && cards.has(e.to)).map(edgeKey));
    if (hoverTopic) {
      const cards = new Set([...model.claims.values()].filter((c) => c.topic_ids[0] === hoverTopic).map((c) => c.id));
      return { cards, edges: between(cards) };
    }
    const comparison = hoverRow ?? pinned;
    if (comparison) {
      const pairs = model.pairs.get(comparison);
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
      const cards = new Set([...model.claims.values()].filter((c) => c.comparisons.length > 0).map((c) => c.id));
      return { cards, edges: between(cards) };
    }
    return null;
  }, [model, hoverTopic, hoverRow, pinned, selected, meet]);

  if (!model) return <p className="app-state">Loading the map</p>;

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
          <li className="map-key__item comparison-link">
            <span className="rel-line" data-rel="comparison" />{MAP_COMPARE.key}
          </li>
        </ul>
        <div className="map-head__tools">
          <div className="map-topics">
            <button type="button" className="control map-head__btn" aria-expanded={topicsOpen} onClick={() => setTopicsOpen((o) => !o)}>
              Topics
            </button>
            {topicsOpen && (
              <div className="map-topics__pop" role="group" aria-label="Topic colours">
                {corpus.topicGroups.map((family) => (
                  <div key={family.id} className="map-topics__family">
                    <p className="map-topics__name">{family.name}</p>
                    {family.topics.map((id) => (
                      <button
                        key={id}
                        type="button"
                        className="topic map-topics__topic"
                        data-tone={id}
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
          <button
            type="button"
            className="control map-head__btn"
            aria-pressed={meet}
            onClick={() => {
              setMeet(!meet || !!selected || !!pinned);
              clearSelection();
            }}
          >
            Where the essays meet
          </button>
          <span className="map-head__zoom">
            <button type="button" className="control control--plain map-head__btn map-head__btn--icon" onClick={() => camera.current?.zoomBy(1 / 1.25)} aria-label="Zoom out" title="Zoom out">
              −
            </button>
            <button type="button" className="control control--plain map-head__btn map-head__btn--icon" onClick={() => camera.current?.zoomBy(1.25)} aria-label="Zoom in" title="Zoom in">
              +
            </button>
            <button type="button" className="control map-head__btn" onClick={() => camera.current?.fit()} title="Show the whole map">
              Fit
            </button>
          </span>
        </div>
      </div>
      <div className="map-body">
        <MapCanvas model={model} selected={selected} focus={focus} pinned={pinned} peers={meet && !pinned && !selected} cover={cover} fitKey={fitKey} camera={camera} hot={hot} onHot={setHot} onSelect={select} onBackground={clearSelection} />
        {open && (
          <Panel
            key={pinned ?? selected ?? "meet"}
            model={model}
            selected={selected}
            comparison={pinned}
            meet={meet}
            tab={tab}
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
