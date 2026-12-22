// The picture for link previews: the same drawing as the page (geometry.ts), 1200 by 630, with the
// questions left out and each group of threads running to its name, large enough to read when a
// message shows the picture small. tools/link_preview.py photographs it.

import { StrictMode, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/stix-two-text/400.css";
import "@fontsource/stix-two-text/500.css";
import "@fontsource-variable/source-sans-3/wght.css";
import "../styles/tokens.css";
import "../styles/base.css";
import type { Comparison, EditionId } from "../api";
import { CorpusProvider, useComparisons, useCorpus } from "../corpus";
import { PICTURE, SITE_NAME } from "../words";
import { KINDS, kindOf, ordered, sheet, strip, type Row, type Sheet } from "./geometry";
import "./face.css";
import "./link-preview.css";

const SIDES: EditionId[] = ["amodei", "openai"];
const SIZE = { width: 1104, height: 372, row: 14.5, gap: 52 };

function Card({ rows }: { rows: Comparison[] }) {
  const corpus = useCorpus();
  const { amodei, openai } = corpus.editions;
  const points = ordered(rows, amodei, openai);
  const names = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<Sheet | null>(null);
  // Each group's threads arrive side by side at the two ends of its name.
  let y = (SIZE.height - (points.length - KINDS.length) * SIZE.row - (KINDS.length - 1) * SIZE.gap) / 2;
  const at = new Map<string, number>();
  const groups = KINDS.map((kind) => {
    const list = points.filter((point) => kindOf(point.stance) === kind);
    list.forEach((point, i) => at.set(point.id, y + i * SIZE.row));
    const middle = y + ((list.length - 1) * SIZE.row) / 2;
    y += (list.length - 1) * SIZE.row + SIZE.gap;
    return { kind, count: list.length, middle };
  });
  useLayoutEffect(() => {
    void document.fonts.ready.then(() => {
      const home = names.current!.getBoundingClientRect();
      const ends = Object.fromEntries([...names.current!.querySelectorAll<HTMLElement>("p")].map((p) => {
        const box = p.getBoundingClientRect();
        return [p.dataset.kind!, { left: box.left - home.left, right: box.right - home.left }];
      }));
      const list: Row[] = points.map((point) => ({ id: point.id, y: at.get(point.id)!, amodei: ends[kindOf(point.stance)].left - 6, openai: ends[kindOf(point.stance)].right + 6 }));
      setDrawn(sheet({ width: SIZE.width, top: 4, bottom: SIZE.height - 4, rows: list, points, strips: { amodei: strip(amodei), openai: strip(openai) } }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <main className="card face" data-ready={drawn ? "" : undefined}>
      <header>
        {SIDES.map((side) => (
          <div key={side} data-essay={side}>
            <h2>{corpus.editions[side].info.title}</h2>
            <p><b data-essay={side}>{corpus.short(side)}</b>, {PICTURE.sentences(corpus.editions[side].order.length)}</p>
          </div>
        ))}
      </header>
      <div className="card__sheet" ref={names} style={{ width: SIZE.width, height: SIZE.height }}>
        {drawn && (
          <svg width={SIZE.width} height={SIZE.height}>
            {SIDES.map((side) => (
              <g key={side} className="strokes">
                {drawn.lines[side].map((line) => <rect key={line.sid} data-compared="" x={line.x} y={line.y - drawn.thick / 2} width={line.w} height={drawn.thick} />)}
              </g>
            ))}
            {SIDES.flatMap((side) => points.map((point) => {
              const d = drawn.threads.get(point.id)![side];
              const kind = kindOf(point.stance);
              return d && (
                <g key={point.id + side} className="thread" data-kind={kind}>
                  <path className="thread__gap" d={d} />
                  <path className="thread__ink" d={d} />
                  {kind === "agree" && <path className="thread__split" d={d} />}
                </g>
              );
            }))}
          </svg>
        )}
        {groups.map(({ kind, count, middle }) => <p key={kind} data-kind={kind} style={{ top: middle }}>{PICTURE.group[kind](count)}</p>)}
      </div>
      <footer>{SITE_NAME}</footer>
    </main>
  );
}

function Load() {
  const rows = useComparisons();
  return rows ? <Card rows={rows} /> : null;
}

createRoot(document.getElementById("root")!).render(<StrictMode><CorpusProvider><Load /></CorpusProvider></StrictMode>);
