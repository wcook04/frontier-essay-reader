import { describe, expect, it } from "vitest";
import { lostIn, named } from "./lost";
import { parse } from "./router";

const only = (...ids: string[]) => (id: string) => ids.includes(id);

describe("an address that names something", () => {
  it("lists what each page is asked for", () => {
    expect(named(parse("#/read/amodei/a.s01?c=claim-1"))).toEqual([["sentence", "a.s01"], ["claim", "claim-1"]]);
    expect(named(parse("#/map?c=one&v=links&link=two"))).toEqual([["claim", "one"], ["claim", "two"]]);
    expect(named(parse("#/timeline?e=hearing&s=a.s01"))).toEqual([["event", "hearing"], ["sentence", "a.s01"]]);
    expect(named(parse("#/sources?s=paper"))).toEqual([["source", "paper"]]);
    expect(named(parse("#/questions?s=paper"))).toEqual([["source", "paper"]]);
    expect(named(parse("#/glossary?t=rlhf"))).toEqual([["term", "rlhf"]]);
    expect(named(parse("#/background?p=0"))).toEqual([["piece", "0"]]);
    expect(named(parse("#/compare?r=pace"))).toEqual([["comparison", "pace"]]);
  });
  it("asks for nothing on a bare address", () => {
    for (const hash of ["", "#/read/openai", "#/map", "#/compare", "#/timeline", "#/sources", "#/questions", "#/glossary", "#/background"])
      expect(named(parse(hash))).toEqual([]);
  });
});

describe("what was not found", () => {
  it("says which thing is missing", () => {
    expect(lostIn(parse("#/read/amodei/nope.s99"), { sentence: only("a.s01") })).toBe("sentence");
    expect(lostIn(parse("#/map?c=nope"), { claim: only("one") })).toBe("claim");
    expect(lostIn(parse("#/map?c=one&v=links&link=nope"), { claim: only("one") })).toBe("claim");
    expect(lostIn(parse("#/timeline?e=nope&s=a.s01"), { event: only("hearing"), sentence: only("a.s01") })).toBe("event");
  });
  it("says nothing when all of it is there", () => {
    expect(lostIn(parse("#/read/amodei/a.s01"), { sentence: only("a.s01") })).toBeNull();
    expect(lostIn(parse("#/compare"), { comparison: only() })).toBeNull();
  });
  it("says nothing before the page's data has loaded", () => {
    expect(lostIn(parse("#/sources?s=nope"), {})).toBeNull();
  });
});
