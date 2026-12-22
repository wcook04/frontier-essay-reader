// The line at the top of a page whose address names something that is not there (lost.ts). The
// essays say it above their title (read/ReadPage.tsx) and Questions above its own list.

import { useCited, useComparisons, useCorpus, useGraph, usePrimer, useSources, useTimeline } from "./corpus";
import { useGlossary } from "./glossary/gloss";
import { lostIn, named, type Has, type Kind } from "./lost";
import type { Route } from "./router";
import { LOST } from "./words";

export function LostLine({ kind }: { kind: Kind | null }) {
  return kind && <p className="lost" role="status">{LOST[kind]}</p>;
}

type Of<V extends Route["view"]> = { route: Extract<Route, { view: V }> };
const among = (list: readonly { id: string }[]) => (id: string) => list.some((each) => each.id === id);

function OnMap({ route }: Of<"map">) {
  const graph = useGraph();
  return <LostLine kind={graph ? lostIn(route, { claim: (id) => id in graph.nodes, comparison: among(graph.comparisons) }) : null} />;
}
function OnCompare({ route }: Of<"compare">) {
  const rows = useComparisons();
  return <LostLine kind={lostIn(route, rows ? { comparison: among(rows) } : {})} />;
}
function OnTimeline({ route }: Of<"timeline">) {
  const corpus = useCorpus();
  const doc = useTimeline();
  const rows = useComparisons(!!route.row);
  const has: Has = { sentence: (id) => !!corpus.editionOf(id) };
  if (doc) has.event = among(doc.events);
  if (rows) has.comparison = among(rows);
  return <LostLine kind={doc ? lostIn(route, has) : null} />;
}
function OnSources({ route }: Of<"sources">) {
  const sources = useSources();
  const cited = useCited();
  return <LostLine kind={lostIn(route, sources && cited ? { source: (id) => among(sources)(id) || among(cited)(id) || sources.some((row) => row.reference_id === id) } : {})} />;
}
function OnGlossary({ route }: Of<"glossary">) {
  const doc = useGlossary();
  return <LostLine kind={lostIn(route, doc ? { term: (id) => Object.hasOwn(doc, id) } : {})} />;
}
function OnBackground({ route }: Of<"background">) {
  const doc = usePrimer();
  return <LostLine kind={lostIn(route, doc ? { piece: (id) => !!doc.pieces[Number(id)] } : {})} />;
}

/** Only an address that names something is looked up. */
export function Lost({ route }: { route: Route }) {
  if (!named(route).length) return null;
  if (route.view === "map") return <OnMap route={route} />;
  if (route.view === "compare") return <OnCompare route={route} />;
  if (route.view === "timeline") return <OnTimeline route={route} />;
  if (route.view === "sources") return <OnSources route={route} />;
  if (route.view === "glossary") return <OnGlossary route={route} />;
  if (route.view === "background") return <OnBackground route={route} />;
  return null;
}
