import { expect, test } from "vitest";
import type { ClaimEdge, ClaimNode, Relation } from "../api";
import { countLinks, firstOf, groupsAround, type Group } from "./neighbours";

const node = (id: string) => ({ id, title: id, text: "", kind: "", sentence_ids: [], topic_ids: [] }) as ClaimNode;
const edge = (from: string, relation: Relation, to: string, basis: "stated" | "reconstructed" = "stated", comparison_id?: string) =>
  ({ from, to, relation, basis, comparison_id, why: "", label: "", reads_as: "", stated_in: [] }) as ClaimEdge;
const ids = (groups: Group[]) => groups.map((group) => `${group.key} ${group.links.map((link) => link.node.id).join(",")}`);

const edges = [
  edge("a", "supports", "me", "reconstructed"),
  edge("b", "supports", "me"),
  edge("c", "motivates", "me"),
  edge("me", "supports", "d"),
  edge("me", "complements", "o", "reconstructed", "row"),
  edge("p", "complements", "me", "reconstructed", "row"),
  edge("e", "complements", "me"),
  edge("x", "supports", "y"),
];
const nodes = ["me", "a", "b", "c", "d", "e", "o", "p", "x", "y"].map(node);

test("each linked claim stands once, in the group of its relation, the author's own links first", () => {
  expect(ids(groupsAround(nodes, edges, "me"))).toEqual([
    "before:supports b,a", "before:motivates c", "after:supports d", "beside:compare o,p", "beside:complements e",
  ]);
});

test("a claim linked twice is not drawn twice, nor is a claim whose record is missing", () => {
  const groups = groupsAround(nodes, [edge("a", "supports", "me"), edge("me", "qualifies", "a"), edge("gone", "supports", "me")], "me");
  expect(ids(groups)).toEqual(["before:supports a"]);
});

test("three stand first: one from each side and one from the other essay", () => {
  expect(ids(firstOf(groupsAround(nodes, edges, "me")))).toEqual(["before:supports b", "after:supports d", "beside:compare o"]);
});

test("a claim with links on one side only still gets three", () => {
  const one = groupsAround(nodes, edges.filter((each) => each.to === "me" && each.relation !== "complements"), "me");
  expect(ids(firstOf(one))).toEqual(["before:supports b,a", "before:motivates c"]);
  expect(countLinks(firstOf(groupsAround(nodes, edges, "me"), 99))).toBe(7);
});

test("the way back to the sentence's own claim is always among the first", () => {
  expect(ids(firstOf(groupsAround(nodes, edges, "me"), 3, ["c"]))).toEqual(["before:motivates c", "after:supports d", "beside:compare o"]);
  expect(ids(firstOf(groupsAround(nodes, edges, "me"), 1, ["e"]))).toEqual(["beside:complements e"]);
});
