import { describe, expect, it } from "vitest";
import { evidenceRoute, href, parse } from "./router";
import type { CitedRow, DatedEvent, NoteRef, SearchRow, SourceRow } from "./api";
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

describe("following a source", () => {
  const note: NoteRef = { use: "note", sentence_id: "a", heading: "Checking who owns a process", id: "a#check" };
  const secondary: CitedRow = {
    id: "entry", title: "An external review", url: "https://example.com/report", publisher: "Lab",
    kind: "report", party: "academic", date: "2026", sentence_ids: ["a"], notes: [note],
  };
  it("resolves the three types of citation and preserves fragment characters", () => {
    const question: NoteRef = { ...note, use: "question", number: 5, id: "a?5" };
    const phrase: NoteRef = { ...note, use: "phrase", number: 2, id: "a~2" };
    expect(href(evidenceRoute("amodei", note))).toBe("#/read/amodei/a?v=sources&n=a%23check");
    expect(href(evidenceRoute("openai", question))).toBe("#/read/openai/a?q=5");
    expect(href(evidenceRoute("openai", phrase))).toBe("#/read/openai/a?v=sources&cite=2");
    for (const ref of [note, question, phrase]) {
      const route = evidenceRoute("amodei", ref);
      expect(parse(href(route))).toMatchObject(route);
      const back = { view: "sources" as const, source: secondary.id, from: ref.id };
      expect(parse(href(back))).toEqual(back);
    }
  });
  it("opens secondary records, research notes and timeline titles", () => {
    const event: DatedEvent = {
      id: "update", title: "An assessment is published", start: "2026-12", end: "", actor: "Lab",
      public: "", kind: "publication", planned: false, text: "", limit: "", sources: [], sentences: ["a"], context: [],
    };
    const entries = buildSearchIndex([row], [secondary], [event]);
    expect(findMatches(entries, words("external review"))[0].entry).toHaveProperty("source.id", secondary.id);
    expect(findMatches(entries, words("owns a process"))[0].entry).toHaveProperty("note.id", note.id);
    expect(findMatches(entries, words("assessment is published"))[0].entry).toHaveProperty("event.id", event.id);
  });
  it("ignores malformed links and invalid citation numbers", () => {
    expect(parse("#/read/amodei/%ef?q=-1&cite=2.5")).toMatchObject({ view: "read", ask: undefined, cite: undefined });
  });
});
