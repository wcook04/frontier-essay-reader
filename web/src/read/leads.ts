// The questions shown first at a sentence, counted from one in the order the data stores them. The
// editors choose up to three (src/frontier_reader/data/leads.json). A question keeps its number in
// every address whatever its place in the pane.

import type { Reading } from "../api";

export const LEADS = 3;

export function leadQuestions(reading: Pick<Reading, "questions" | "leads"> | null | undefined): number[] {
  const count = reading?.questions?.length ?? 0;
  const chosen = (reading?.leads ?? []).filter((n, i, all) => n >= 1 && n <= count && all.indexOf(n) === i);
  return (chosen.length ? chosen : Array.from({ length: count }, (_, i) => i + 1)).slice(0, LEADS);
}
