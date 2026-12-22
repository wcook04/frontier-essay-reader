// What the Compare tab shows for one sentence: each comparison that includes it, with the passage of
// the other essay that answers this sentence, and this site's line on the two.

import type { Comparison, ComparisonPair, EditionId } from "../api";

/** One question both essays bear on, as a sentence's own file has it: the short answers are for the opening picture. */
export type Point = Omit<Comparison, "answer">;

/** How many comparisons stand under a sentence until the reader asks for the rest. */
export const FIRST_COMPARISONS = 2;

export interface Side {
  row: Point;
  /** The link between the two essays that includes this sentence, where the comparison records one. */
  pair?: ComparisonPair;
  /** The other essay's sentences to set beside this one. */
  theirs: string[];
}

/** The link of a comparison that is most particular to a sentence: the one naming the fewest others with it. */
export function pairFor(row: Point, sentence: string, here: EditionId): ComparisonPair | undefined {
  return (row.pairs ?? [])
    .filter((pair) => pair.sides[here].includes(sentence))
    .sort((a, b) => a.sides[here].length - b.sides[here].length)[0];
}

const NAMES = ["amode", "opena", "anthr"];
const stems = (text: string) => new Set((text.toLowerCase().match(/[a-z]+/g) ?? []).filter((word) => word.length > 4).map((word) => word.slice(0, 5)).filter((stem) => !NAMES.includes(stem)));

/** Of several passages, the one the line under them is most about: it shares the most words with it. */
export function closest(ids: readonly string[], line: string, text: (id: string) => string): string[] {
  const about = stems(line);
  const shared = (id: string) => [...stems(text(id))].filter((stem) => about.has(stem)).length;
  let best = ids[0];
  for (const id of ids.slice(1)) if (shared(id) > shared(best)) best = id;
  return best === undefined ? [] : [best];
}

/**
 * The comparisons of a sentence in the order they are read. One named in the address comes first
 * (with every passage of its link, if the address names a link too), then those that link this very
 * sentence to a passage of the other essay, then the rest. Within each, the stored order.
 */
export function comparisonsFor(rows: readonly Point[], sentence: string, here: EditionId, text: (id: string) => string, point?: string, chosen?: ComparisonPair): Side[] {
  const there: EditionId = here === "amodei" ? "openai" : "amodei";
  const sides = rows.map((row): Side & { rank: number } => {
    const named = row.id === point;
    const asked = named ? chosen : undefined;
    const pair = asked ?? pairFor(row, sentence, here);
    const theirs = (pair ?? row).sides[there];
    return { row, pair, theirs: asked ? theirs : closest(theirs, pair?.reading ?? row.crux, text), rank: named ? 0 : pair ? 1 : 2 };
  });
  return sides.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...side }) => side);
}
