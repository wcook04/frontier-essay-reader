// Questions that were merged into a neighbour, by their old names. A link someone was sent to one of
// them opens the question that took it in. The data makes the same change to the map's links
// (`comparisons_merged` in editorial.json); tests/test_reader.py holds the two lists together.

const MERGED: Record<string, string> = {
  "what-companies-publish": "outside-checkers",
  "competition-and-safety": "competition-with-leaders",
};

export const nowIn = (point: string) => (Object.hasOwn(MERGED, point) ? MERGED[point] : point);
