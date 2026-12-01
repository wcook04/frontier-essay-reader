// How the essays stand on a point, as a small sign beside the words: unequal for a disagreement,
// a single bar for a proposal only one author makes, a wavy equals for the same view put
// differently, equals for agreement. The sign repeats the words next to it, so it is hidden from screen readers.

import type { Stance } from "../api";

const PATHS: Record<Stance, string> = {
  disagree: "M2.5 4.5h7M2.5 7.5h7M8 2 4 10",
  amodei_only: "M2.5 6h7",
  openai_only: "M2.5 6h7",
  differently: "M2.5 4.6c1.2-1.2 2.3-1.2 3.5 0s2.3 1.2 3.5 0M2.5 7.8c1.2-1.2 2.3-1.2 3.5 0s2.3 1.2 3.5 0",
  agree: "M2.5 4.5h7M2.5 7.5h7",
};

export function StanceMark({ stance }: { stance: Stance }) {
  return (
    <svg className="stance-mark" data-stance={stance} viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      <path d={PATHS[stance]} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
