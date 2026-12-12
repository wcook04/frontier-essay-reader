// The reasoning map: both essays' claims side by side on one canvas that takes the whole width,
// one quiet row above it (what a card and an arrow are, the four kinds of line, topics, where the
// essays meet, zoom), and a panel beside or below the diagram that opens only for a selected claim, a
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
  useEffect(() => {
    setHot(null);
    setHoverRow(null);
  }, [selected, pinned, pair]);

  const open = !!(selected || pinned || meet);

  const select = (id: string) => {
    setHoverRow(null);
    navigate({ view: "map", claim: id, panel });
  };
  const pin = (id: string) => {
    setHoverRow(null);
    navigate({ view: "map", row: id });
  };
  /** Close what the panel shows: a comparison or claim first; the list of meeting places last. */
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
      if (topicsOpen) return setTopicsOpen(false);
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

  // The topics popover closes on a click outside it.
  useEffect(() => {
    if (!topicsOpen) {
      setHoverTopic(null);
      return;
    }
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
      const cards = new Set([...model.claims.values()].filter((c) => c.comparisons.length > 0).map((c) => c.id));
      return { cards, edges: between(cards) };
    }
    return null;
  }, [model, hoverTopic, hoverRow, pinned, pair, link, selected, meet]);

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
          <label className="control map-head__btn map-jump">
            {MAP_COMPARE.claims}
            <select aria-label={MAP_COMPARE.jump} value={selected ?? ""} onChange={(event) => {
              setTopicsOpen(false);
              setMeet(false);
              select(event.target.value);
            }}>
              <option disabled value="">{MAP_COMPARE.jump}</option>
              {(["amodei", "openai"] as const).map((id) => (
                <optgroup key={id} label={corpus.short(id)}>
                  {model.byEdition[id].map((claim) => <option key={claim} value={claim}>{model.claims.get(claim)!.title}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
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
            <button type="button" className="control map-head__btn" onClick={() => camera.current?.fit()} title={focused ? MAP_COMPARE.fitPair : MAP_COMPARE.fit}>
              Fit
            </button>
          </span>
        </div>
      </div>
      <div className="map-body">
        <MapCanvas model={model} selected={selected} focus={focus} pinned={pinned} pair={pair} focused={focused && !hoverTopic} peers={meet && !pinned && !selected} camera={camera} hot={hot} onHot={setHot} onSelect={select} onBackground={clearSelection} />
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
