// An essay as a row of ticks, one per sentence in reading order, with a small gap at each section
// boundary and before the footnotes. A sentence the source bears on stands tall in its topic's
// colour and links to that sentence; the rest are a faint baseline.

import { useMemo } from "react";
import type { Edition, EditionId } from "../api";
import { href } from "../router";
import { firstWords, placeLabels } from "./where";

const STEP = 3;
const TICK = 2;
const GAP = 5;
const H = 20;

interface Layout {
  ticks: { sid: string; x: number }[];
  width: number;
}

const layouts = new WeakMap<Edition, Layout>();

function layout(edition: Edition): Layout {
  let hit = layouts.get(edition);
  if (hit) return hit;
  const ticks: Layout["ticks"] = [];
  let x = 0;
  let last: string | null | undefined;
  for (const sid of edition.order) {
    const section = edition.sectionOf(sid)?.id ?? null;
    if (last !== undefined && section !== last) x += GAP;
    last = section;
    ticks.push({ sid, x });
    x += STEP;
  }
  hit = { ticks, width: x - (STEP - TICK) };
  layouts.set(edition, hit);
  return hit;
}

export function Strip({ edition, editionId, lit }: { edition: Edition; editionId: EditionId; lit: string[] }) {
  const { ticks, width } = layout(edition);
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
      {ticks.map(({ sid, x }) =>
        on.has(sid) ? (
          <a key={sid} href={href({ view: "read", edition: editionId, sentence: sid, pane: "notes" })}>
            <title>{`${labels.get(sid) ?? ""}: ${firstWords(edition.text(sid))}`}</title>
            <rect className="strip__lit" x={x} y={0} width={TICK} height={H} style={{ fill: `var(--tone-${edition.marks.get(sid)?.topic_ids[0]}, var(--ink-2))` }} />
          </a>
        ) : (
          <rect key={sid} className="strip__rest" x={x} y={H - 3} width={STEP} height={3} />
        ),
      )}
    </svg>
  );
}
