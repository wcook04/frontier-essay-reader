// The loaded corpus: both essays (they are small, so both arrive with the first screen) and the
// shared documents, each fetched when a view first asks for it.

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  loadEdition,
  loadManifest,
  object,
  type Catalog,
  type Comparison,
  type Descriptor,
  type Edition,
  type EditionId,
  type Graph,
  type Manifest,
  type SearchRow,
  type SourceRow,
  type CitedRow,
  type PrimerDoc,
  type TimelineDoc,
  type Statement,
  type Synthesis,
  type Topic,
} from "./api";

export interface Corpus {
  manifest: Manifest;
  catalog: Catalog;
  editions: Record<EditionId, Edition>;
  /** The edition a sentence belongs to. */
  editionOf(sentenceId: string): EditionId | null;
  other(edition: EditionId): EditionId;
  /** A short name for an essay's authors: "Amodei", "OpenAI". */
  short(edition: EditionId): string;
  topic(id: string): Topic;
  /** Topics in colour order, grouped by family. */
  topicGroups: { id: string; name: string; topics: string[] }[];
}

const SHORT: Record<EditionId, string> = { amodei: "Amodei", openai: "OpenAI" };

const Context = createContext<Corpus | null>(null);

export function useCorpus(): Corpus {
  const corpus = useContext(Context);
  if (!corpus) throw new Error("The corpus is not loaded");
  return corpus;
}

function build(manifest: Manifest, amodei: Edition, openai: Edition): Corpus {
  const catalog = manifest.catalog;
  const editions = { amodei, openai };
  const topics = Object.entries(catalog.topics).sort((a, b) => a[1].order - b[1].order);
  const groups = new Map<string, string[]>();
  for (const [id, topic] of topics) groups.set(topic.family, [...(groups.get(topic.family) ?? []), id]);
  return {
    manifest,
    catalog,
    editions,
    editionOf: (sid) => (amodei.marks.has(sid) ? "amodei" : openai.marks.has(sid) ? "openai" : null),
    other: (edition) => (edition === "amodei" ? "openai" : "amodei"),
    short: (edition) => SHORT[edition],
    topic: (id) => catalog.topics[id],
    topicGroups: [...groups].map(([id, list]) => ({ id, name: catalog.families.find((f) => f.id === id)?.name ?? id, topics: list })),
  };
}

/** The topic colours as CSS: `--tone-<id>` per theme, and `[data-tone="<id>"]` setting `--tone`. */
function topicCss(catalog: Catalog): string {
  const ids = Object.keys(catalog.topics);
  const vars = (theme: "light" | "dark") => ids.map((id) => `--tone-${id}: ${catalog.topics[id].color[theme]};`).join(" ");
  return [
    `:root { ${vars("light")} }`,
    `:root[data-theme="dark"] { ${vars("dark")} }`,
    `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${vars("dark")} } }`,
    ...ids.map((id) => `[data-tone="${id}"] { --tone: var(--tone-${id}); }`),
  ].join("\n");
}

export function CorpusProvider({ children }: { children: ReactNode }) {
  const [corpus, setCorpus] = useState<Corpus | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const manifest = await loadManifest();
      const [amodei, openai] = await Promise.all([loadEdition(manifest, "amodei"), loadEdition(manifest, "openai")]);
      if (live) setCorpus(build(manifest, amodei, openai));
    })().catch((error: unknown) => live && setFailed(String(error)));
    return () => {
      live = false;
    };
  }, []);
  const css = useMemo(() => (corpus ? topicCss(corpus.catalog) : ""), [corpus]);
  useEffect(() => {
    if (!css) return;
    const style = document.createElement("style");
    style.id = "topic-colours";
    style.textContent = css;
    document.head.appendChild(style);
    return () => style.remove();
  }, [css]);
  if (failed)
    return (
      <p className="app-state" role="alert">
        The essays could not be loaded ({failed}). Reload the page to try again.
      </p>
    );
  if (!corpus) return <p className="app-state">Loading the two essays</p>;
  return <Context.Provider value={corpus}>{children}</Context.Provider>;
}

const settled = new Map<string, unknown>();

/** An immutable object: `undefined` until it arrives, then the same value on every render. */
export function useObject<T>(descriptor: Descriptor | null | undefined): T | undefined {
  const path = descriptor?.path;
  const [, bump] = useState(0);
  useEffect(() => {
    if (!descriptor || settled.has(descriptor.path)) return;
    let live = true;
    object<T>(descriptor).then((value) => {
      settled.set(descriptor.path, value);
      if (live) bump((n) => n + 1);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  return path ? (settled.get(path) as T | undefined) : undefined;
}

export function prefetch(descriptor: Descriptor | undefined): void {
  if (!descriptor || settled.has(descriptor.path)) return;
  object(descriptor).then((value) => settled.set(descriptor.path, value));
}

export const useStatement = (sentenceId: string | null) => {
  const corpus = useCorpus();
  const edition = sentenceId ? corpus.editionOf(sentenceId) : null;
  return useObject<Statement>(edition && sentenceId ? corpus.editions[edition].statements.get(sentenceId) : null);
};
export const useGraph = (enabled = true) => {
  const corpus = useCorpus();
  return useObject<Graph>(enabled ? corpus.manifest.graph : null);
};
export const useSynthesis = () => useObject<Synthesis>(useCorpus().manifest.synthesis);
interface SourceCatalog { sources: SourceRow[]; cited_in_notes: CitedRow[] }
const byUse = new WeakMap<SourceCatalog, Map<string, { source: string; claims: SourceRow["notes"][number]["claims"] }>>();
/** Index once, on demand. A timed video and the same video at another time share a record. */
export function useCitationSource(use: string) {
  const catalog = useObject<SourceCatalog>(useCorpus().manifest.sources);
  if (!catalog) return undefined;
  let index = byUse.get(catalog);
  if (!index) {
    index = new Map();
    for (const row of [...catalog.sources, ...catalog.cited_in_notes])
      for (const note of row.notes) index.set(note.id, { source: row.id, claims: note.claims });
    byUse.set(catalog, index);
  }
  return index.get(use);
}

export const useSources = () => useObject<{ sources: SourceRow[] }>(useCorpus().manifest.sources)?.sources;
export const useCited = () => useObject<{ cited_in_notes: CitedRow[] }>(useCorpus().manifest.sources)?.cited_in_notes;
export const useTimeline = () => useObject<TimelineDoc>(useCorpus().manifest.timeline);
export const usePrimer = () => useObject<PrimerDoc>(useCorpus().manifest.primer);
export function useSearchRows(wanted: boolean) {
  const corpus = useCorpus();
  return useObject<SearchRow[]>(wanted ? corpus.manifest.search : null);
}
export function useComparisons(enabled = true) {
  const { manifest } = useCorpus();
  return useObject<{ rows: Comparison[] }>(enabled ? manifest.comparison : null)?.rows;
}
