import { describe, expect, it } from "vitest";
import type { CitedRow, Edition, SourceRow } from "../api";
import { sampleTitles, sentenceLabel, sourcePageGroups, spokenPlace } from "./where";

const row = (id: string, more: object) => ({ id, title: id, url: "", kind: "research_paper", party: "academic", essay_of: null, linked_by: [], citations: [], notes: [], ...more }) as unknown as SourceRow;
const notes = (n: number) => Array.from({ length: n }, () => ({}));

describe("the Sources page's groups", () => {
  const rows = [
    row("late link", { linked_by: ["amodei"], citations: [{ sentence_id: "s9" }] }),
    row("early link", { linked_by: ["openai"], citations: [{ sentence_id: "s2" }] }),
    row("openai essay", { essay_of: "openai" }),
    row("amodei essay", { essay_of: "amodei" }),
    row("quiet paper", { notes: notes(1) }),
  ];
  const cited = [row("busy paper", { notes: notes(5) }), row("card", { kind: "system_card", party: "company", notes: notes(2) })] as unknown as CitedRow[];
  const { linked, added } = sourcePageGroups(rows, cited, (sid) => Number(sid.slice(1)));
  it("puts the essays and what their authors link to first, in reading order", () => {
    expect(linked.map((each) => each.id)).toEqual(["amodei essay", "openai essay", "early link", "late link"]);
  });
  it("lists what was added by kind, the most cited first, and never among the authors' links", () => {
    expect(added.map((group) => [group.id, group.rows.map((each) => each.id)])).toEqual([
      ["company", ["card"]], ["independent", ["busy paper", "quiet paper"]],
    ]);
  });
  it("shows only titles short enough to read in a line", () => {
    expect(sampleTitles([{ title: "x".repeat(80) }, { title: "One" }, {}, { title: "Two" }])).toBe("One · Two");
  });
});

describe("a sentence's place said aloud", () => {
  const blocks = [{ id: "p1", sentence_ids: ["a"] }, { id: "p2", sentence_ids: ["b", "c"] }];
  const notes = [{ id: "n4", number: 4, sentence_ids: ["d"] }, { id: "n5", number: 5, sentence_ids: ["e", "f"] }];
  const all = [...blocks, ...notes];
  const essay = {
    sections: [{ blocks }], footnotes: notes, blocks: new Map(all.map((each) => [each.id, each])),
    marks: new Map(all.flatMap((each) => each.sentence_ids.map((id) => [id, { block: each.id }] as const))),
  } as unknown as Edition;
  it("names the paragraph or footnote, and the sentence where there is more than one", () => {
    expect(sentenceLabel(essay, "c")).toBe("¶2.2");
    expect(["a", "c", "d", "f"].map((id) => spokenPlace(essay, id))).toEqual([
      "paragraph 1", "paragraph 2, sentence 2", "footnote 4", "footnote 5, sentence 2",
    ]);
    expect(spokenPlace(essay, "nowhere")).toBe("");
  });
});
