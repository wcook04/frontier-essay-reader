// An essay as a row of ticks, one per sentence in reading order, with a small gap at each section
// boundary and before the footnotes. A sentence the source bears on stands tall in its topic's
// colour and links to that sentence; the rest are a faint baseline.

import { useMemo } from "react";
import type { Edition, EditionId } from "../api";
import { href } from "../router";
import { firstWords, placeLabels } from "./where";

const STEP = 3;
const TICK = 2;
const GAP = 0.01; // a section break occupies the same share of either strip
const H = 20;

interface Layout {
  ticks: { sid: string; x: number }[];
  width: number;
  baseline: string;
}

const layouts = new WeakMap<Edition, Layout>();

function layout(edition: Edition): Layout {
  let hit = layouts.get(edition);
  if (hit) return hit;
  const ticks: Layout["ticks"] = [];
  const gap = Math.max(1, Math.round(edition.order.length * STEP * GAP));
  let x = 0;
  let last: string | null | undefined;
  for (const sid of edition.order) {
    const section = edition.sectionOf(sid)?.id ?? null;
    if (last !== undefined && section !== last) x += gap;
    last = section;
    ticks.push({ sid, x });
    x += STEP;
  }
  // One baseline per strip. Drawing 188 faint rectangles for every row
  // used to add tens of thousands of inert elements to the source list.
  const width = x - (STEP - TICK);
  let baseline = "";
  let start = 0;
  for (const [i, tick] of ticks.entries()) {
    if (ticks[i + 1]?.x === tick.x + STEP) continue;
    baseline += `M${start} ${H - 3}H${Math.min(tick.x + STEP, width)}v3H${start}Z`;
    start = ticks[i + 1]?.x ?? 0;
  }
  hit = { ticks, width, baseline };
  layouts.set(edition, hit);
  return hit;
}

export function Strip({ edition, editionId, lit }: { edition: Edition; editionId: EditionId; lit: string[] }) {
  const { ticks, width, baseline } = layout(edition);
  const on = useMemo(() => new Set(lit), [lit]);
  const labels = placeLabels(edition);
  const count = ticks.filter((t) => on.has(t.sid)).length;
  return (
    <svg
      className="strip"
      viewBox={`0 0 ${width} ${H}`}
      preserveAspectRatio="none"
      role="group"
      aria-label={count ? `${count} of ${ticks.length} sentences` : `No sentence of ${ticks.length}`}
    >
      <path className="strip__rest" d={baseline} />
      {ticks.map(({ sid, x }) =>
        on.has(sid) ? (
          <a key={sid} href={href({ view: "read", edition: editionId, sentence: sid, pane: "notes" })}>
            <title>{`${labels.get(sid) ?? ""}: ${firstWords(edition.text(sid))}`}</title>
            <rect x={x} y={0} width={TICK} height={H} fill="transparent" />
            <path className="strip__lit" d={`M${x + TICK / 2} 0v${H}`} style={{ color: `var(--tone-${edition.marks.get(sid)?.topic_ids[0]}, var(--ink-2))` }} />
          </a>
        ) : null,
      )}
    </svg>
  );
}
