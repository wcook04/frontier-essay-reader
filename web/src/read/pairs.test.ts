import { expect, test } from "vitest";
import type { Comparison, ComparisonPair } from "../api";
import { closest, comparisonsFor, pairFor } from "./pairs";

const pair = (id: string, amodei: string[], openai: string[]) => ({ id, label: id, reading: "", sides: { amodei, openai } }) as unknown as ComparisonPair;
const row = (id: string, pairs: ComparisonPair[]) => ({
  id, pairs, crux: "",
  sides: { amodei: ["a1", "a2", "a3"], openai: ["o1", "o2"] },
}) as unknown as Comparison;

const text = (id: string) => id;
const wide = pair("wide", ["a1", "a2", "a3"], ["o1"]);
const close = pair("close", ["a1"], ["o2", "o1"]);

test("the link that names the fewest other sentences is the one shown", () => {
  expect(pairFor(row("r", [wide, close]), "a1", "amodei")?.id).toBe("close");
  expect(pairFor(row("r", [wide, close]), "a2", "amodei")?.id).toBe("wide");
  expect(pairFor(row("r", [close]), "a2", "amodei")).toBeUndefined();
});

test("comparisons that link this sentence come first, each with one passage of the other essay", () => {
  const sides = comparisonsFor([row("none", []), row("linked", [close])], "a1", "amodei", text);
  expect(sides.map((side) => side.row.id)).toEqual(["linked", "none"]);
  expect(sides.map((side) => side.theirs)).toEqual([["o2"], ["o1"]]);
});

test("an address's comparison leads, with every passage of the link it names", () => {
  const rows = [row("first", [wide]), row("named", [wide, close])];
  expect(comparisonsFor(rows, "a1", "amodei", text, "named").map((side) => side.row.id)).toEqual(["named", "first"]);
  expect(comparisonsFor(rows, "a1", "amodei", text, "named", close)[0].theirs).toEqual(["o2", "o1"]);
});

test("both essays are read the same way", () => {
  expect(comparisonsFor([row("r", [wide, close])], "o1", "openai", text)[0]).toMatchObject({ pair: { id: "wide" }, theirs: ["a1"] });
});

test("of several passages, the one the line is about is quoted", () => {
  const words: Record<string, string> = { x: "We propose two principles.", y: "There should be limits on how smart systems become." };
  expect(closest(["x", "y"], "OpenAI would limit how far systems can go.", (id) => words[id])).toEqual(["y"]);
  expect(closest(["x", "y"], "Nothing shared.", (id) => words[id])).toEqual(["x"]);
  expect(closest([], "", text)).toEqual([]);
});
