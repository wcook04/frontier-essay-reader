// Argdown files through Argdown's own parser: the two files this site writes, examples from
// Argdown's documentation, and files that are empty, broken, hostile or long.

import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { Edition, Graph, Manifest } from "../api";
import type { Corpus } from "../corpus";
import { layFacing, type Terms } from "../map/facing";
import { buildModel, underOf } from "../map/model";
import { fileModel, mainOf, type FileModel } from "./model";
import { readArgdown } from "./parse";
import { inSite, plain, web, type ArgdownFile, type Problem } from "./shape";

// The page's own data, or the bundle the README builds before these tests.
const DATA = ["../../public/data/", "../../../build/reader/"].map((path) => new URL(path, import.meta.url)).find((path) => existsSync(new URL("manifest.json", path)))!;
if (!DATA) throw new Error("Build the data first: frontier-reader build web/public/data");
const text = (path: string) => readFileSync(new URL(path, DATA), "utf8");
const manifest = JSON.parse(text("manifest.json")) as Manifest;
const graph = JSON.parse(text(manifest.graph.path)) as Graph;
const example = (name: string) => readFileSync(new URL(`./examples/${name}.argdown`, import.meta.url), "utf8");

const open = (source: string): ArgdownFile => {
  const reading = readArgdown(source);
  if (!reading.ok) throw new Error(JSON.stringify(reading.problems));
  return reading.file;
};
const termsOf = (heading: FileModel["heading"], relation: FileModel["relation"]): Terms =>
  ({ heading: (rel) => heading[rel], phrase: (rel) => relation[rel].incoming, plain: () => false, also: "" });
const problems = (source: string): Problem[] => {
  const reading = readArgdown(source);
  return reading.ok ? [] : reading.problems;
};
const card = (file: ArgdownFile, id: string) => file.cards.find((each) => each.id === id)!;
const links = (file: ArgdownFile) => file.ties.map((tie) => `${tie.from} ${tie.kind} ${tie.to}`).sort();
const topics = Object.entries(manifest.catalog.topics).map(([id, topic]) => ({ id, label: topic.label }));
const editionOf = (id: string) => (graph.nodes[id].sentence_ids[0].startsWith("oa-") ? "openai" : "amodei");

test.each(["amodei", "openai"] as const)("the %s file gives back every claim and link of the map", (edition) => {
  const file = open(text(manifest.argdown![edition].path));
  const nodes = Object.entries(graph.nodes).filter(([id]) => editionOf(id) === edition);
  const byTitle = new Map(nodes.map(([id, node]) => [`[${node.title}]`, id]));
  expect(file.unseen).toEqual([]);
  expect(file.cards.map((each) => each.id).sort()).toEqual([...byTitle.keys()].sort());
  for (const [id, node] of nodes) {
    const back = card(file, `[${node.title}]`);
    expect(plain(back.text), id).toBe(node.text.replace(/\s+/g, " ").trim());
    expect(back.tags, id).toEqual(node.topic_ids.map((topic) => manifest.catalog.topics[topic].label));
    expect(back.quotes.map((quote) => quote.address!.split("/").pop()), id).toEqual(node.sentence_ids);
    expect(back.comment, id).toBe(node.wording?.note);
  }
  const edges = graph.edges.filter((edge) => !edge.comparison_id && editionOf(edge.from) === edition);
  expect(file.ties.map((tie) => [byTitle.get(tie.from), tie.kind, byTitle.get(tie.to), tie.reads, tie.stated, tie.comment, tie.passages.map((p) => p.split("/").pop())].join("|")).sort())
    .toEqual(edges.map((e) => [e.from, e.relation, e.to, e.reads_as, e.basis === "stated", e.commentary, (e.basis === "stated" ? e.stated_in : e.inferred_from!)].join("|")).sort());
});

test.each(["amodei", "openai"] as const)("the %s file folds as the essay does on the map", (edition) => {
  const { map } = fileModel(open(text(manifest.argdown![edition].path)), topics);
  // The essay's own model needs only the order of its sentences.
  const marks = (id: "amodei" | "openai") => new Map(Object.values(manifest.sections[id]).flatMap((section) => {
    const { blocks, footnotes } = JSON.parse(text(section.path)) as { blocks: { sentence_ids?: string[] }[]; footnotes: Record<string, { sentence_ids?: string[] }> };
    return [...blocks, ...Object.values(footnotes)].flatMap((block) => block.sentence_ids ?? []);
  }).map((sid) => [sid, {}]));
  const inOrder = (id: "amodei" | "openai") => { const each = marks(id); return { marks: each, order: [...each.keys()] }; };
  const editions = { amodei: inOrder("amodei"), openai: inOrder("openai") } as unknown as Record<"amodei" | "openai", Edition>;
  const corpus = { editions, editionOf: (sid: string) => (sid.startsWith("oa-") ? "openai" : "amodei") } as unknown as Corpus;
  const site = buildModel(graph, corpus);
  const title = (id: string) => graph.nodes[id].title;
  expect(map.claims.get(map.roots.amodei)!.title).toBe(title(site.roots[edition]));
  // Every claim hangs as deep as on the site and for the same reason. Where two claims are an equally good
  // place, the site takes the nearer one in sentences and an opened file the nearer one in claims.
  const mine = underOf(map);
  const theirs = underOf(site);
  const depth = (above: Map<string, string>, id: string): number => (above.has(id) ? 1 + depth(above, above.get(id)!) : 0);
  const ids = Object.keys(graph.nodes).filter((id) => editionOf(id) === edition && id !== site.roots[edition]);
  expect(ids.map((id) => [title(id), mine.by.get(`[${title(id)}]`)?.rel, depth(mine.above, `[${title(id)}]`)]))
    .toEqual(ids.map((id) => [title(id), theirs.by.get(id)?.rel, depth(theirs.above, id)]));
});

test("Argdown's own examples open whole", () => {
  const censorship = open(example("state-censorship"));
  expect(censorship.title).toBe("Censorship from the State");
  expect(card(censorship, "<Argument from Freedom of Speech>").steps.map((step) => step.role)).toEqual(["premise", "premise", "premise", "conclusion"]);
  expect(card(censorship, "<Argument from Freedom of Speech>").steps[3].rules).toEqual(["Specification", "Modus ponens"]);
  expect(links(censorship)).toContain("<Argument from Freedom of Speech> attacks [Censorship]");
  expect(links(censorship)).toContain("[Absolute Freedom of Speech] supports <Argument from Freedom of Speech>");
  expect(links(censorship)).toContain("<Argument from expertise> supports [Causal link]");
  expect(censorship.unseen.map((each) => each.what)).toEqual(["comments", "settings"]);

  const rivals = open(example("semmelweis_betz"));
  expect(links(rivals)).toContain("[Epidemic Influence Hypothesis] contrary [Rough Examination Hypothesis]");

  expect(card(rivals, "<Inexperienced Medical Students>").group[1]).toBe("Inferential Relations between Rough Examination Hypothesis and the Available Evidence");

  const debate = open(example("veggie_debate"));
  expect(card(debate, "<Genusserlebnis-Argument>").group).toEqual(["Kulinarische Erwägungen"]);
  expect(links(debate)).toContain("[Fleisch-OK] attacks [Strikt-Veggie]");

  const primer = open(example("argdown-primer"));
  expect(card(primer, "<Argument title>").tags).toEqual(["tag"]);
  expect(open(example("legalisation-softdrugs")).cards).toHaveLength(18);
});

test("every claim of every example is on the map once, under one other", () => {
  for (const name of ["state-censorship", "semmelweis_betz", "veggie_debate", "argdown-primer", "legalisation-softdrugs"]) {
    const { map } = fileModel(open(example(name)), topics);
    const { above, total } = underOf(map);
    expect(above.size, name).toBe(map.claims.size - 1);
    expect(total.get(map.roots.amodei), name).toBe(map.claims.size - 1);
    for (const [id, by] of underOf(map).by) expect(map.file!.kinds, `${name} ${id}`).toContain(by.rel);
  }
});

test("relations by indentation, in both directions, and titles used again", () => {
  const file = open(`# One

[A]: First.
  + [B]: Second. #(two words)
    - <C>: Third.
  +> [D]: Fourth.
  -> [E]
  >< [F]: Sixth.
  <_ <G>: Seventh.

## Two

[E]: Fifth, said later. {source: "a book", pages: [3, 4]}
`);
  expect(links(file)).toEqual(["<C> attacks [B]", "<G> undercuts [A]", "[A] attacks [E]", "[A] contradicts [F]", "[A] supports [D]", "[B] supports [A]"]);
  expect(plain(card(file, "[E]").text)).toBe("Fifth, said later.");
  expect(card(file, "[E]").group).toEqual(["One", "Two"]);
  expect(card(file, "[B]").tags).toEqual(["two words"]);
  expect(card(file, "[E]").data).toEqual([{ key: "source", value: "a book" }, { key: "pages", value: ["3", "4"] }]);
});

test("a claim the main claim leads to hangs from it, and an unlinked one is said to be unlinked", () => {
  const { map, heading, relation } = fileModel(open("===\nmain-claim: Main\n===\n\n[Main]: m\n  + [Reason]: r\n  -> [Other]: o\n\n[Alone]: a\n"), topics);
  const { by } = underOf(map);
  expect(map.roots.amodei).toBe("[Main]");
  expect([by.get("[Reason]")!.rel, by.get("[Other]")!.rel, by.get("[Alone]")!.rel]).toEqual(["supports", "attacks:up", "apart"]);
  const room = { w: 900, h: 700, full: { w: 900, h: 700 }, narrow: 516, floor: 16, solo: null };
  const scene = layFacing(map, (text, px) => text.length * px * 0.5, { selected: null, pairs: [], all: true }, room, termsOf(heading, relation));
  expect(scene.titles).toHaveLength(4);
  expect(scene.groups.map((group) => group.text)).toEqual([heading.supports, heading["attacks:up"], heading.apart]);
  // A claim no link leads to has its heading and no line.
  expect(scene.branches.map((branch) => branch.id)).toEqual(["[Reason]", "[Other]"]);
});

test("the main claim is the one most others lead to", () => {
  const file = open("[Small]: s\n  + [One]: 1\n\n[Large]: l\n  + [Two]: 2\n    + [Three]: 3\n");
  expect(mainOf(file.cards, file.ties)).toBe("[Large]");
});

test("Windows line ends and a byte-order mark change nothing", () => {
  const source = '[A]: First.\n{\nsource: "x"\n}\n  + [B]: Second.\n';
  expect(open(`\uFEFF${source.replaceAll("\n", "\r\n")}`)).toEqual(open(source));
});

test("an empty file and a file with nothing to draw say so", () => {
  expect(problems("")).toEqual([{ kind: "empty" }]);
  expect(problems(" \n\t\n")).toEqual([{ kind: "empty" }]);
  expect(problems("Only a paragraph of prose.\n")).toEqual([{ kind: "claims" }]);
});

test("a link in a file's data stands for Argdown's sign between the same two claims, whichever way the sign points", () => {
  const file = open('[A]: a {\n  links:\n    - relation: "carries_out"\n      to: "B"\n      stated-by-author: true\n}\n  <+ [B]: b\n  >< [C]: c\n');
  expect(links(file)).toEqual(["[A] carries_out [B]", "[A] contradicts [C]"]);
});

test("an indent the parser can't place is named in plain words, with its line", () => {
  expect(problems("[A]: a\n    + [B]: b\n  + [C]: c\n")).toEqual([{ line: 3, kind: "indent" }]);
  expect(problems("[A]: a\n    + [B]: b\n  - [C]: c\n\n[D]: d\n")).toEqual([{ line: 3, kind: "indent" }]);
});

test("an error names its line", () => {
  const at = (source: string) => problems(source)[0] as { line?: number; says: string };
  expect(at("[A]: fine\n\n[B]: also fine\n\n  + [C]: no parent\n")).toMatchObject({ line: 5 });
  expect(at("[A]: one\n\n(1) a premise\n(2) no inference\n").line).toBeGreaterThan(2);
  expect(at('[A]: one\n\n[B]: two {\n  a: 1\n  b: "open\n}\n').line).toBeGreaterThanOrEqual(3);
  expect(at("===\ntitle: a\nauthor: [b\n===\n\n[A]: one\n").line).toBeGreaterThanOrEqual(3);
  expect(at("<A>\n\n(1) p\n----\n(2) q\n\n<A>\n\n(1) p\n----\n(2) q\n")).toMatchObject({ line: 9 });
});

test("nothing in a file becomes HTML, a script address or a crash", () => {
  // Argdown reads <…> as the title of an argument, so a tag in a sentence is an error with a line, and one in a title or in data is text.
  expect(problems("[A]: See <img src=x onerror=alert(1)>\n")).toMatchObject([{ line: 1 }]);
  const file = open(`[A <b>x</b>]: See [here](javascript:alert(1)) and [there](https://example.org/a) #ok {url: "javascript:alert(1)", note: "<img src=x onerror=alert(1)>"}

[__proto__]: One title every object has.
  + [constructor]: Another.
  + <toString>: A third.
`);
  const first = file.cards[0];
  expect(first.data).toEqual([{ key: "url", value: "javascript:alert(1)" }, { key: "note", value: "<img src=x onerror=alert(1)>" }]);
  expect(first.text.filter((run) => run.url).map((run) => run.url)).toEqual(["https://example.org/a"]);
  expect(file.cards.map((each) => each.title)).toEqual(["A <b>x</b>", "__proto__", "constructor", "toString"]);
  expect(links(file)).toEqual(["<toString> supports [__proto__]", "[constructor] supports [__proto__]"]);
  expect(Object.keys({})).toEqual([]);
  expect([web("javascript:alert(1)"), web("data:text/html,x"), web(" https://a.org \"t\""), web("ftp://a")]).toEqual([undefined, undefined, "https://a.org/", undefined]);
  expect(inSite("https://wcook04.github.io/frontier-essay-reader/#/read/openai")).toBe("#/read/openai");
  expect(inSite("https://wcook04.github.io.example.org/frontier-essay-reader/#/read")).toBeUndefined();
});

test("data that refers to itself is cut, and the cut is named", () => {
  const file = open("[A]: one {\n  a: &x\n    b: *x\n}\n  + [B]: two\n");
  expect(file.unseen.map((each) => each.what)).toContain("deep");
});

test.each([["under one claim", 1], ["in a tree", 5], ["in one chain", 299]])("300 claims %s open and lay out quickly", (_, shape) => {
  const level = (i: number) => (shape === 1 ? 1 : shape === 5 ? 1 + ((i - 1) % 5) : 1);
  const lines = shape === 299
    ? Array.from({ length: 299 }, (_, i) => `[C${i}]\n  + [C${i + 1}]: Claim number ${i + 1}.\n`)
    : ["[C0]: The main claim.", ...Array.from({ length: 299 }, (_, i) => `${"  ".repeat(level(i + 1))}${i % 3 ? "+" : "-"} [C${i + 1}]: Claim number ${i + 1}.`)];
  const file = open(lines.join("\n") + "\n");
  expect(file.cards).toHaveLength(300);
  const { map, heading, relation } = fileModel(file, topics);
  const terms = termsOf(heading, relation);
  const wide = (text: string, px: number) => text.length * px * 0.5;
  const room = { w: 1000, h: 800, full: { w: 1400, h: 800 }, narrow: 1000, floor: 16, solo: null };
  const start = performance.now();
  expect(layFacing(map, wide, { selected: null, pairs: [], all: true }, room, terms).titles).toHaveLength(300);
  const opened = layFacing(map, wide, { selected: map.roots.amodei, pairs: [], all: false }, room, terms);
  expect(opened.titles.length + opened.marks.length).toBe(300);
  expect(performance.now() - start).toBeLessThan(5000);
});
