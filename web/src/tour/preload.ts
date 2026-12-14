// Everything the guided tour will show, fetched before it starts, so that no step waits for a page
// or a file to load in. The "?" button calls this when the pointer rests on it or it takes focus, and
// the tour calls it again as it opens. Each download is the one the page itself would make (the
// module and object caches are shared), so nothing is fetched twice.

import type { Manifest } from "../api";
import { prefetch } from "../corpus";

let tourModule: Promise<typeof import("./Tour")> | null = null;

/** The tour's own code: one download, shared with the lazy component in App.tsx. */
export const loadTour = () => {
  tourModule ??= import("./Tour").catch((error: unknown) => {
    tourModule = null;
    throw error;
  });
  return tourModule;
};

let warmed = false;

/** Start every download the whole tour needs. Safe to call often; it runs once. */
export function warmTour(manifest: Manifest): void {
  if (warmed) return;
  warmed = true;
  const quiet = (work: Promise<unknown>) => void work.catch(() => undefined);
  quiet(loadTour());
  // The pages the tour visits, in its order.
  quiet(import("../compare/ComparePage"));
  quiet(import("../map/MapPage"));
  quiet(import("../background/BackgroundPage"));
  quiet(import("../map/Warm"));
  // The files those pages and the graph of claims read.
  for (const each of [manifest.graph, manifest.comparison, manifest.synthesis, manifest.primer, manifest.glossary]) prefetch(each);
}
