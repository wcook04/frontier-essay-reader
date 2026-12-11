import { describe, expect, it } from "vitest";
import type { SearchRow, SourceRow } from "./api";
import { buildSearchIndex, findMatches, words } from "./SearchPalette";
import { SEARCH, sourceGroup } from "./words";

const row: SearchRow = {
  id: "a", edition_id: "amodei", topic_ids: ["control"], terms: ["audit"],
  text: "What does the test cover?", plain_language: "",
  commentary: "The launch came first. The GPT‑6.3 Astra report followed.",
  questions: [
    { q: "Who asked?", a: "The evaluator.", for: "" },
    { q: "Which part?", a: "Look at the scoring rubric.", for: "technical" },
  ],
};

const source = (date: string): SourceRow => ({
  id: date, title: "Astra System Card", date, kind: "system_card", party: "company",
  url: "https://example.com/", essay_of: null, linked_by: [], notes: [], citations: [],
  finding_ids: [], sentence_ids: [], mentioned_in: [],
});

describe("finding a passage", () => {
  const index = buildSearchIndex([row, { ...row, id: "b", text: "Astra" }], [source("2025"), source("2026")]);
  it("orders exact essay matches before source titles and explanations", () => {
    const hits = findMatches(index, words("Astra"));
    expect(hits.map((hit) => hit.fields[0].label)).toEqual([SEARCH.author, SEARCH.source, SEARCH.source, SEARCH.commentary]);
    expect(hits[1].entry).toHaveProperty("source.id", "2026");
  });
  it("keeps the matching passage across punctuation and case changes", () => {
    const match = findMatches(index, words("GPT-6.3 astra"))[0];
    expect(match.fields[0].text).toBe(row.commentary);
  });
  it("opens the correct answer, even when the query also needs its question", () => {
    const [match] = findMatches(index, words("part rubric"));
    expect(match.ask).toBe(2);
    expect(match.fields.map((field) => field.label)).toEqual([SEARCH.question, SEARCH.answer]);
    expect(findMatches(index, words("scoring rubric"))[0].ask).toBe(2);
    expect(findMatches(index, words("rubric missing"))).toEqual([]);
    expect(findMatches(index, words("..."))).toEqual([]);
  });
});

it("groups publications by issuer and keeps bills under law", () => {
  expect(sourceGroup("system_card", "company").id).toBe("company");
  expect(sourceGroup("research_report", "company").id).toBe("company");
  expect(sourceGroup("research_report", "academic").id).toBe("independent");
  expect(sourceGroup("video", "press").id).toBe("press");
  expect(sourceGroup("legislation", "government").id).toBe("law");
  expect(sourceGroup("unknown").id).toBe("other");
});
