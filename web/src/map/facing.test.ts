// The layout of the reasoning map, with every claim of the page's own data opened in turn.

import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { Graph, Manifest } from "../api";
import type { Corpus } from "../corpus";
import { TERMS, layFacing, linksOf, meetsOf, wrap, type Facing, type Hand, type Room } from "./facing";
import { UP, buildModel, underOf } from "./model";

const DATA = ["../../public/data/", "../../../build/reader/"].map((path) => new URL(path, import.meta.url)).find((path) => existsSync(new URL("manifest.json", path)))!;
if (!DATA) throw new Error("Build the data first: frontier-reader build web/public/data");
const json = <T,>(path: string) => JSON.parse(readFileSync(new URL(path, DATA), "utf8")) as T;
const manifest = json<Manifest>("manifest.json");
const graph = json<Graph>(manifest.graph.path);
const editions = Object.fromEntries(manifest.catalog.editions.map((edition) => [edition.id, { order: edition.sections.flatMap((section) => Object.keys(json<{ sentences: object }>(manifest.sections[edition.id][section.id].path).sentences)) }]));
const model = buildModel(graph, { editions, editionOf: (sid: string) => (editions.amodei.order.includes(sid) ? "amodei" : "openai") } as unknown as Corpus);
const claims = [...model.claims.keys()];

/** About the width of the page's own sans, and of its serif. */
const wide = (text: string, px: number, weight: number, serif?: boolean) => text.length * px * (serif ? 0.46 : weight > 500 ? 0.49 : 0.465);
const names = { amodei: "Amodei’s essay", openai: "OpenAI’s essay" };
const room = (w: number, h: number, floor: number, open: boolean, solo: Room["solo"] = null): Room =>
  ({ full: { w, h }, narrow: w - 384, floor, solo, names, w: open && !solo ? w - 384 : w, h });
const REST: Hand = { selected: null, pairs: [], all: false };
const hold = (selected: string): Hand => ({ selected, pairs: [], all: false });

interface Box { x: number; y: number; w: number; h: number }
const over = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 2;

/** Every claim stands under a heading that names the link it hangs by, and no other heading comes between them. */
const headed = (scene: Facing, id: string) => {
  const { above, by } = underOf(model);
  for (const box of [...scene.titles.map((t) => ({ ids: [t.id], edition: t.edition, y: t.y + t.h })), ...scene.runs.map((run) => ({ ids: run.ids, edition: run.edition, y: run.y + run.h }))])
    for (const claim of box.ids) {
      const parent = above.get(claim);
      if (!parent) continue;
      const over = scene.groups.filter((group) => group.right === (box.edition === "openai") && group.key.startsWith(`${parent}:`) && group.y < box.y).sort((a, b) => b.y - a.y)[0];
      expect(over?.key, `${id}: the heading over ${claim}`).toBe(`${parent}:${by.get(claim)!.rel}`);
      expect(over.text).toBe(TERMS.heading(by.get(claim)!.rel));
    }
};

test("a heading says how the link runs, and says so both ways", () => {
  const { by } = underOf(model);
  for (const [claim, { rel, edge }] of by) if (edge) expect(rel, claim).toBe(edge.from === claim ? edge.relation : edge.relation + UP);
  expect(TERMS.heading("motivates")).not.toBe(TERMS.heading("motivates" + UP));
  // OpenAI gives one belief as the reason to keep building and as the reason for limits.
  for (const claim of ["oa-ai-benefits", "oa-human-relative-limit"]) {
    expect([by.get(claim)!.rel, by.get(claim)!.edge!.basis]).toEqual(["motivates:up", "stated"]);
    expect(underOf(model).above.get(claim)).toBe("oa-human-control");
  }
});

test("at rest a claim meets one claim of the other essay at most, and an agreement comes first", () => {
  const meets = meetsOf(model);
  const ends = meets.flatMap((edge) => [edge.from, edge.to]);
  expect(new Set(ends).size).toBe(ends.length);
  expect(meets.map((edge) => edge.comparison_id)).toContain("conditioning-progress");
});

test("a link this site reads in is dashed wherever it is drawn", () => {
  const { by } = underOf(model);
  for (const hand of [REST, { ...REST, all: true }, ...claims.map(hold)])
    for (const branch of layFacing(model, wide, hand, room(1440, 800, 16, !!hand.selected)).branches)
      if (by.has(branch.id) && by.get(branch.id)!.edge) expect(branch.ours, branch.id).toBe(by.get(branch.id)!.edge!.basis === "reconstructed");
});

test("one link in hand lights its two claims on the whole map, with a line between them", () => {
  for (const edge of model.edges.filter((each) => !each.comparison_id)) {
    const scene = layFacing(model, wide, { selected: edge.from, pairs: [], all: false, link: `${edge.from}>${edge.to}` }, room(1440, 800, 16, true));
    for (const end of [edge.from, edge.to]) expect(scene.titles.some((t) => t.id === end), `${edge.from}>${edge.to}: ${end}`).toBe(true);
    const low = [edge.from, edge.to].find((id) => underOf(model).by.get(id)?.edge === edge);
    expect(low ? scene.branches.some((b) => b.id === low) : !!scene.bridge, `${edge.from}>${edge.to}`).toBe(true);
  }
});

test("at rest every claim is on the page once, as a title or a short line", () => {
  const scene = layFacing(model, wide, REST, room(1440, 800, 16, false));
  const { kids } = underOf(model);
  expect(scene.titles.map((t) => t.id).sort()).toEqual(Object.values(model.roots).flatMap((root) => [root, ...kids.get(root)!]).sort());
  expect(new Set([...scene.titles, ...scene.marks].map((each) => each.id)).size).toBe(claims.length);
  expect(scene.h).toBeLessThanOrEqual(800);
  // Claims that meet stand level, so no line between the essays crosses another.
  for (const edge of meetsOf(model)) {
    const [a, b] = [edge.from, edge.to].map((id) => scene.titles.find((t) => t.id === id)!);
    expect(Math.abs(a.y + a.h / 2 - b.y - b.h / 2), `${a.id} and ${b.id}`).toBeLessThan(1.5);
  }
});

test.each([[1440, 800, 16], [1280, 620, 14], [2560, 1325, 16]])("every claim opens at %i by %i with nothing on top of anything", (w, h, floor) => {
  const rest = layFacing(model, wide, REST, room(w, h, floor, false));
  const place = new Map(rest.titles.map((t) => [t.id, t]));
  for (const id of claims) {
    const scene = layFacing(model, wide, hold(id), room(w, h, floor, true));
    const boxes = [...scene.titles, ...scene.words];
    for (const [i, a] of boxes.entries()) {
      expect(a.x >= 0 && a.x + a.w <= scene.w, `${id}: inside the page`).toBe(true);
      for (const b of boxes.slice(i + 1)) expect(over(a, b), `${id}: ${"id" in a ? a.id : a.link.other} and ${"id" in b ? b.id : b.link.other}`).toBe(false);
    }
    // Each link of the claim has its words once, over the claim or in its group's heading, and the claim at its other end is named or on show.
    const links = linksOf(model, hold(id)).filter((link) => link.kind !== "tree");
    headed(scene, id);
    expect(scene.words.map((word) => word.link.key).sort(), id).toEqual(links.map((link) => link.key).sort());
    for (const word of scene.words) expect(!!word.stub || scene.titles.some((t) => t.id === word.link.other), `${id}: ${word.link.other}`).toBe(true);
    // No claim changes side, column or order.
    for (const edition of ["amodei", "openai"] as const) {
      const mine = scene.titles.filter((t) => t.edition === edition && place.has(t.id)).sort((a, b) => a.y - b.y).map((t) => t.id);
      expect(mine, id).toEqual(rest.titles.filter((t) => t.edition === edition && mine.includes(t.id)).sort((a, b) => a.y - b.y).map((t) => t.id));
      expect(new Set(scene.titles.filter((t) => t.edition === edition && t.depth === 1).map((t) => Math.round(edition === "amodei" ? t.x : t.x + t.w))).size, id).toBeLessThanOrEqual(1);
    }
    expect(Math.min(...scene.titles.map((t) => t.px)), id).toBeGreaterThanOrEqual(floor);
  }
}, 60000);

test.each([[1280, 690, 14], [1440, 838, 16], [1920, 953, 16], [2000, 978, 16], [2560, 1313, 16]])("at %i by %i the words where the essays meet end above the row of links at the foot", (w, h, floor) => {
  const FOOT = 44;
  const scene = layFacing(model, wide, REST, { ...room(w, h, floor, false), foot: FOOT });
  expect(scene.meets.length).toBe(meetsOf(model).length);
  for (const meet of scene.meets) {
    const lines = wrap((t) => wide(t, 16 * scene.u, 400), meet.label, 205 * scene.u).length;
    expect(meet.y + (1 + lines) * 16 * scene.u * 1.2, meet.label).toBeLessThanOrEqual(scene.h);
  }
  // The map scrolls where even its smallest type is too tall for the window, and never lays one thing on another.
  if (w > 1280) expect(scene.h + FOOT).toBeLessThanOrEqual(h);
});

test("a claim comes level with the claim it is compared with", () => {
  const scene = layFacing(model, wide, hold("common-rules"), room(1440, 800, 16, true));
  const [here, there] = ["common-rules", linksOf(model, hold("common-rules")).find((link) => link.kind === "across")!.other].map((id) => scene.titles.find((t) => t.id === id)!);
  expect(here.edition).not.toBe(there.edition);
  expect(Math.abs(here.y + here.h / 2 - there.y - there.h / 2)).toBeLessThan(1.5);
});

test("a phone shows one essay, with each comparison at its claim", () => {
  for (const side of ["amodei", "openai"] as const) {
    const scene = layFacing(model, wide, REST, room(390, 700, 14, false, side));
    expect(new Set(scene.titles.map((t) => t.edition))).toEqual(new Set([side]));
    expect(scene.words.map((word) => word.link.key).sort()).toEqual(meetsOf(model).map((edge) => `${edge.from}>${edge.to}`).sort());
    for (const box of [...scene.titles, ...scene.words]) expect(box.x + box.w, "id" in box ? box.id : box.link.other).toBeLessThanOrEqual(390);
  }
});

test("titles break into even lines", () => {
  const count = (text: string) => text.length;
  expect(wrap(count, "AI should slow down enough to be built safely", 60)).toHaveLength(1);
  expect(wrap(count, "AI should slow down enough to be built safely", 28)).toEqual(["AI should slow down", "enough to be built safely"]);
});
