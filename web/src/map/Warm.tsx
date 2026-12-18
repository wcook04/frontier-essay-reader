// The map's drawing is chosen from a few hundred candidate layouts, about a second of work the first
// time the map is opened. The guided tour mounts this while its earlier steps play: the cards are
// measured out of sight and the layouts are worked out one at a time, only while the browser is
// idle, so nothing on screen stutters and the map step opens without the wait.

import { useEffect, useMemo, useRef, useState } from "react";
import { useCorpus, useGraph } from "../corpus";
import { cardWidths, Measurer, readHeights, rootSize } from "./MapCanvas";
import { layoutJobs, modelFor, openingModel } from "./model";
import "./map.css";

type Deadline = { timeRemaining(): number };
const whenIdle = (work: (deadline: Deadline) => void): (() => void) => {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(work, { timeout: 400 });
    return () => window.cancelIdleCallback(id);
  }
  // No idle callback (Safari): a short slice between frames.
  const began = performance.now();
  const id = window.setTimeout(() => work({ timeRemaining: () => Math.max(0, 6 - (performance.now() - began - 40)) }), 40);
  return () => window.clearTimeout(id);
};

export function MapWarm() {
  const corpus = useCorpus();
  const graph = useGraph();
  const model = useMemo(() => (graph ? modelFor(graph, corpus) : null), [graph, corpus]);
  const node = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(false);
  const widths = useMemo(() => cardWidths(rootSize()), []);
  useEffect(() => {
    if (!model || measured) return;
    let live = true;
    let cancel = () => {};
    void document.fonts.ready.then(() => {
      if (!live || !node.current) return;
      const jobs = layoutJobs(openingModel(model), readHeights(node.current));
      setMeasured(true);
      const run = (deadline: Deadline) => {
        if (!live) return;
        do {
          if (jobs.next().done) return;
        } while (deadline.timeRemaining() > 5);
        cancel = whenIdle(run);
      };
      cancel = whenIdle(run);
    });
    return () => {
      live = false;
      cancel();
    };
    // Measured once: the jobs run on after the measurer has gone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);
  if (!model || measured) return null;
  // In a box of no size, so the hidden cards add nothing to the page's length.
  return (
    <div style={{ position: "fixed", left: 0, top: 0, width: 0, height: 0, overflow: "hidden" }}>
      <Measurer model={model} widths={widths} at={node} />
    </div>
  );
}
