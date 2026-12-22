// An Argdown file as plain data. Argdown's own parser (@argdown/core, MIT) reads the file; this
// module turns what it returns into cards, the links between them and a list of what the file
// has that a map cannot show. It runs in a worker (worker.ts), so nothing here touches the page.
//
// Everything that comes out is text, numbers and lists of them. Nothing from the file is used as
// HTML, and an address is kept only when it starts with http or https.
//
// What becomes a card: every argument; every statement with a title that stands outside an
// argument's list of premises, or in more than one list; and an untitled statement with a link of
// its own. A premise or conclusion used in one argument alone is a step of that argument, shown in
// its panel, and a link to or from the step is drawn at the argument.

import { ArgdownApplication, DataPlugin, ModelPlugin, ParserPlugin } from "@argdown/core";
import { plain, shorten, web, type Card, type Datum, type Field, type Problem, type Quotation, type Reading, type Run, type Step, type Tie, type At, type Unseen } from "./shape";

// ---- The parts of the parser's answer that are read here -----------------------------------

interface Token { image: string; startLine: number; endLine?: number; tokenType: { name: string }; title?: string }
interface Range { type: string; start: number; stop: number; url?: string; title?: string }
interface Section { title: string; parent?: Section; tags?: string[]; data?: unknown; startLine: number; children: Section[] }
interface Member { title: string; text?: string; ranges?: Range[]; role?: string; isReference?: boolean; isTopLevel?: boolean; startLine: number; argumentTitle?: string; inference?: Inference }
interface Inference { type: "inference"; argumentTitle?: string; conclusionIndex?: number; inferenceRules?: string[] }
interface Node { type: string; title: string; members: Member[]; pcs?: Member[]; tags?: string[]; data?: unknown; section?: Section; startLine?: number }
interface Relation { relationType: string; from: Node | Inference; to: Node | Inference; occurrences: { startLine?: number }[] }
interface Answer {
  tokens: Token[];
  lexerErrors: { line?: number; message: string }[];
  parserErrors: { message: string; token?: Token }[];
  statements: Record<string, Node>;
  arguments: Record<string, Node>;
  relations: Relation[];
  sections: Section[];
  frontMatter?: unknown;
}

const KIND: Record<string, string> = { support: "supports", attack: "attacks", undercut: "undercuts", entails: "entails", contrary: "contrary", contradictory: "contradicts" };
/** Settings in the front matter that change only the pictures and pages Argdown itself makes. */
const DRAWING = ["color", "colour", "dot", "map", "group", "graphml", "html", "images", "webComponent", "webcomponent", "explodeArguments", "sourceHighlighter", "saysWho", "vizJs", "svg", "layout", "process", "processes"];
/** Settings that are neither about the text nor about a picture, so they are not shown as facts about the file. */
const QUIET = ["model", "selection", "parser", "data", "logLevel", "inputPath", "outputs", "outputPath", "config"];
/** The keys this site's own files use. */
const OURS = ["closeness", "site-comment", "sentences", "links", "compared-with"];

/** Argdown's links that read the same from both ends. */
const BOTH_WAYS = new Set(["contrary", "contradicts"]);

/** A title that is also the name of something every JavaScript object has would confuse the parser's own tables. */
const GUARD = "\u0001";
const reserved = (title: string) => title in Object.prototype;
const clean = (title: string) => (title.startsWith(GUARD) ? title.slice(1) : title);

const DEEP = 8;
const MANY = 20000;
/** What YAML gives, as text and lists of text. `left` stops a file whose data repeats itself without end. */
function datum(value: unknown, left: { n: number; cut: boolean }, depth = 0): Datum {
  if (--left.n < 0 || depth > DEEP) {
    left.cut = true;
    return "…";
  }
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().replace(/T00:00:00\.000Z$/, "");
  if (Array.isArray(value)) return value.map((each) => datum(each, left, depth + 1));
  if (typeof value === "object") return Object.entries(value).map(([key, each]) => ({ key, value: datum(each, left, depth + 1) }));
  return String(value);
}
const isFields = (value: Datum | undefined): value is Field[] => Array.isArray(value) && value.length > 0 && value.every((each) => typeof each === "object" && !Array.isArray(each) && "key" in each);
const fieldsOf = (value: Datum | undefined): Field[] => (isFields(value) ? value : []);
const field = (fields: Field[], key: string) => fields.find((each) => each.key === key)?.value;
const word = (value: Datum | undefined) => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const list = (value: Datum | undefined): Datum[] => (Array.isArray(value) && !isFields(value) ? (value as Datum[]) : []);

/** The text of one statement as runs, without the space at its ends. */
function runs(member: Member, claimOf: (title: string, kind: "statement" | "argument") => string | undefined): Run[] {
  const text = member.text ?? "";
  const ranges = member.ranges ?? [];
  const cuts = [...new Set([0, text.length, ...ranges.flatMap((r) => [r.start, r.stop + 1])])].filter((at) => at >= 0 && at <= text.length).sort((a, b) => a - b);
  const out: Run[] = [];
  cuts.slice(0, -1).forEach((from, i) => {
    const over = ranges.filter((r) => r.start <= from && r.stop >= from);
    const mention = over.find((r) => r.type === "statement-mention" || r.type === "argument-mention");
    const run: Run = { text: text.slice(from, cuts[i + 1]) };
    if (mention?.title) {
      run.text = clean(mention.title) + (/\s$/.test(run.text) ? " " : "");
      run.claim = claimOf(mention.title, mention.type === "argument-mention" ? "argument" : "statement");
    }
    if (over.some((r) => r.type === "bold")) run.bold = true;
    if (over.some((r) => r.type === "italic")) run.italic = true;
    const url = web(over.find((r) => r.type === "link")?.url);
    if (url) run.url = url;
    out.push(run);
  });
  const ends = out.filter((run) => run.text);
  if (ends.length) {
    ends[0].text = ends[0].text.trimStart();
    ends[ends.length - 1].text = ends[ends.length - 1].text.trimEnd();
  }
  return ends.filter((run) => run.text);
}
const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function readArgdown(source: string): Reading {
  // One kind of line end, no byte-order mark, and a last line end, without which a comment on the last line is read as text.
  const input = `${source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")}\n`;
  if (!input.trim()) return { ok: false, problems: [{ kind: "empty" }] };

  const app = new ArgdownApplication();
  app.addPlugin(new ParserPlugin(), "parse");
  const data = new DataPlugin();
  // The last part of the file reached, for an error that comes without a line.
  let at = 1;
  const reach = (_request: unknown, _response: unknown, node: { startLine?: number }) => void (node.startLine && (at = node.startLine));
  app.addPlugin({ name: "Where", ruleListeners: { headingEntry: reach, statementEntry: reach, argumentEntry: reach, pcsEntry: reach } } as never, "model");
  app.addPlugin(data, "model");
  app.addPlugin(new ModelPlugin(), "model");
  const request = { input, throwExceptions: true, logLevel: "error", data: { frontMatterSettingsMode: "ignore", switchToBlockFormatIfMultiline: true }, model: { mode: "loose", removeTagsFromText: true } };
  let answer: Answer;
  try {
    answer = app.run({ ...request, process: ["parse"] } as never) as unknown as Answer;
  } catch (error) {
    return { ok: false, problems: [{ says: message(error) }] };
  }
  const problems: Problem[] = [
    ...answer.lexerErrors.map((e) => ({ line: e.line, says: e.message })),
    ...answer.parserErrors.map((e): Problem => {
      // The parser's own report of a token it did not expect names its tokens. At the sign of a link it is the indent.
      if (!e.message.startsWith("Expecting")) return { line: e.token?.startLine, says: e.message };
      return { line: e.token?.startLine, kind: /^[ \t]+(<?[-+_]|[-+_]>|><)/.test(e.token?.image ?? "") ? "indent" : "syntax" };
    }),
  ];
  // The data between braces and at the head of the file is YAML. Each piece is read alone first, so an error in it has a line.
  for (const token of answer.tokens) {
    const name = token.tokenType.name;
    if (name !== "Data" && name !== "FrontMatter") continue;
    try {
      (data.tokenListeners as Record<string, (...args: unknown[]) => void>)[name]({ ...request }, {}, token, {});
    } catch (error) {
      const mark = (error as { mark?: { line?: number } }).mark?.line ?? 0;
      const before = name === "Data" ? Number(/^{[ \t]*\n/.test(token.image)) : token.image.match(/^\s*/)![0].split("\n").length - 1;
      problems.push({ line: token.startLine + before + mark, says: (error as { reason?: string }).reason ?? message(error) });
    }
  }
  if (problems.length) {
    const seen = new Set<string>();
    return { ok: false, problems: problems.filter((p) => !seen.has(JSON.stringify(p)) && seen.add(JSON.stringify(p))).slice(0, 8) };
  }
  for (const token of answer.tokens) {
    const named = /^(@?[[<])(.+)([\]>]:?\s?)$/.exec(token.image);
    if (named && /Statement|Argument/.test(token.tokenType.name) && reserved(named[2])) token.image = named[1] + GUARD + named[2] + named[3];
  }
  const front = answer.tokens.find((token) => token.tokenType.name === "FrontMatter");
  if (front) {
    const read: { frontMatter?: { model?: { mode?: unknown } } } = {};
    (data.tokenListeners as Record<string, (...args: unknown[]) => void>).FrontMatter({ ...request }, read, front, {});
    if (read.frontMatter?.model?.mode === "strict") request.model.mode = "strict";
  }
  try {
    answer = app.run({ ...request, process: ["model"] } as never, answer as never) as unknown as Answer;
  } catch (error) {
    return { ok: false, problems: [{ line: at, says: clean(message(error).replaceAll(GUARD, "")) }] };
  }
  return build(answer, input);
}

function build(answer: Answer, input: string): Reading {
  const left = { n: MANY, cut: false };
  const statements = Object.values(answer.statements);
  const argumentsOf = Object.values(answer.arguments);
  const titled = new Set(answer.tokens.filter((t) => /^(Statement|Argument)(Definition|Reference)$/.test(t.tokenType.name)).map((t) => `${t.tokenType.name[0]}${t.title}`));
  const isNamed = (node: Node) => titled.has(`${node.type === "argument" ? "A" : "S"}${node.title}`);
  const linked = new Set<unknown>(answer.relations.flatMap((r) => [r.from, r.to]));
  const idOf = (node: Node) => (node.type === "argument" ? `<${clean(node.title)}>` : `[${clean(node.title)}]`);

  // Which statements are steps of one argument alone.
  const stepOf = new Map<Node, Node>();
  const listItems: number[] = [];
  const prose: number[] = [];
  const cards = new Map<Node, Card>();
  const uses = new Map<string, Set<Node>>();
  for (const argument of argumentsOf) for (const step of argument.pcs ?? []) uses.set(step.title, (uses.get(step.title) ?? new Set()).add(argument));
  const shown: Node[] = [...argumentsOf];
  for (const statement of statements) {
    const outside = statement.members.filter((m) => !m.argumentTitle);
    const inside = [...(uses.get(statement.title) ?? [])];
    if (outside.length === 0 && inside.length === 1) stepOf.set(statement, inside[0]);
    else if (isNamed(statement) || inside.length || linked.has(statement)) shown.push(statement);
    else for (const m of outside) (m.isTopLevel || m.role ? prose : listItems).push(m.startLine);
  }
  const claimOf = (title: string, kind: "statement" | "argument") => {
    const table = kind === "argument" ? answer.arguments : answer.statements;
    const node = Object.hasOwn(table, title) ? table[title] : undefined;
    return !node ? undefined : shown.includes(node) ? idOf(node) : stepOf.has(node) ? idOf(stepOf.get(node)!) : undefined;
  };
  const lineOf = (node: Node) => Math.min(...[...node.members.map((m) => m.startLine), node.startLine ?? Infinity].filter((n) => n));
  shown.sort((a, b) => lineOf(a) - lineOf(b));

  const images: number[] = [];
  const pending: { from: Card; link: Field[] }[] = [];
  for (const node of shown) {
    // Argdown takes the last full wording of a title as the one to show.
    const wordings = node.members.filter((m) => !m.isReference && m.text?.trim()).map((m) => runs(m, claimOf));
    const text = wordings[wordings.length - 1] ?? [];
    const also = wordings.slice(0, -1).filter((each, i, all) => !same(plain(each), plain(text)) && all.findIndex((other) => same(plain(other), plain(each))) === i);
    const named = isNamed(node);
    const steps = (node.pcs ?? []).map((step, i, all): Step => {
      const own = answer.statements[step.title];
      const full = step.text?.trim() ? step : own?.members.findLast((m) => !m.isReference && m.text?.trim());
      return {
        n: i + 1,
        role: step.role === "premise" ? "premise" : i === all.length - 1 ? "conclusion" : "step",
        title: own && isNamed(own) ? clean(step.title) : undefined,
        text: full ? runs(full, claimOf) : [],
        claim: own && shown.includes(own) ? idOf(own) : undefined,
        rules: step.inference?.inferenceRules?.filter(Boolean),
      };
    });
    const conclusion = steps[steps.length - 1];
    const start = plain(text) || (conclusion && (conclusion.title ?? plain(conclusion.text))) || "";
    const group: string[] = [];
    for (let s = node.section; s; s = s.parent) if (s.title) group.unshift(s.title.replace(/@(?:\[([^\]]+)\]|<([^>]+)>)/g, "$1$2"));
    const all = fieldsOf(datum(node.data, left));
    if (field(all, "images") || field(all, "image")) images.push(lineOf(node));
    const quotes = list(field(all, "sentences")).flatMap((each): Quotation[] => {
      const quote = word(field(fieldsOf(each), "quote"));
      return quote ? [{ text: quote, address: web(word(field(fieldsOf(each), "address"))) }] : [];
    });
    const links = list(field(all, "links")).map(fieldsOf).filter((link) => word(field(link, "relation")) && word(field(link, "to")));
    const compared = list(field(all, "compared-with")).map(fieldsOf).flatMap((row) => {
      const claim = word(field(row, "claim"));
      return claim ? [{ essay: word(field(row, "essay")) ?? "", claim, how: word(field(row, "how")) ?? "", address: web(word(field(row, "address"))) }] : [];
    });
    const taken = { closeness: word(field(all, "closeness")), "site-comment": word(field(all, "site-comment")), sentences: quotes.length > 0, links: links.length > 0, "compared-with": compared.length > 0 };
    const card: Card = {
      id: idOf(node),
      title: named ? clean(node.title) : shorten(start || clean(node.title)),
      named,
      text,
      also,
      tags: node.tags ?? [],
      group,
      line: lineOf(node),
      steps,
      data: all.filter((each) => !(OURS.includes(each.key) && taken[each.key as keyof typeof taken])),
      closeness: taken.closeness,
      comment: taken["site-comment"],
      quotes,
      compared,
    };
    cards.set(node, card);
    for (const link of links) pending.push({ from: card, link });
  }
  if (!cards.size) return { ok: false, problems: [{ kind: "claims" }] };

  // ---- Links ----
  const ties: Tie[] = [];
  const inside: number[] = [];
  const add = (tie: Tie) => {
    const twin = ties.find((t) => t.kind === tie.kind && t.from === tie.from && t.to === tie.to);
    if (!twin) ties.push(tie);
    else if (!tie.fromAt && !tie.toAt) twin.fromAt = twin.toAt = undefined;
  };
  const end = (node: Node | Inference): { id: string; at?: At } | undefined => {
    if (node.type === "inference") {
      const { argumentTitle, conclusionIndex } = node as Inference;
      const argument = argumentTitle !== undefined ? answer.arguments[argumentTitle] : undefined;
      if (!argument) return undefined;
      const last = (argument.pcs?.length ?? 0) - 1;
      return { id: idOf(argument), at: conclusionIndex === last ? undefined : { role: "inference", n: (conclusionIndex ?? 0) + 1 } };
    }
    const each = node as Node;
    const card = cards.get(each);
    if (card) return { id: card.id };
    const argument = stepOf.get(each);
    if (!argument) return undefined;
    const n = argument.pcs!.findIndex((s) => s.title === each.title);
    return { id: idOf(argument), at: { role: argument.pcs![n].role === "premise" ? "premise" : n === argument.pcs!.length - 1 ? "conclusion" : "step", n: n + 1 } };
  };
  for (const relation of answer.relations) {
    const from = end(relation.from);
    const to = end(relation.to);
    if (!from || !to) continue;
    if (from.id === to.id) {
      inside.push(relation.occurrences[0]?.startLine ?? 1);
      continue;
    }
    // An argument acts through its conclusion, so a link from there needs no more said.
    add({ from: from.id, to: to.id, kind: KIND[relation.relationType] ?? relation.relationType, fromAt: from.at?.role === "conclusion" ? undefined : from.at, toAt: to.at, passages: [] });
  }
  for (const argument of argumentsOf)
    for (const step of cards.get(argument)!.steps) {
      if (!step.claim) continue;
      const me = idOf(argument);
      if (step.role === "premise") add({ from: step.claim, to: me, kind: "supports", toAt: { role: "premise", n: step.n }, passages: [] });
      else add({ from: me, to: step.claim, kind: "supports", fromAt: { role: step.role, n: step.n }, passages: [] });
    }
  // The links this site's own files describe in full. One also written with Argdown's sign is the same link.
  const missing: string[] = [];
  const byTitle = new Map<string, string>();
  for (const card of cards.values()) if (card.named) byTitle.set(card.id, card.id).set(byTitle.has(card.title) ? card.id : card.title, card.id);
  for (const { from, link } of pending) {
    const title = word(field(link, "to"))!;
    const to = byTitle.get(title);
    if (!to || to === from.id) {
      missing.push(title);
      continue;
    }
    const kind = shorten(word(field(link, "relation"))!, 40);
    const stated = word(field(link, "stated-by-author"));
    const more = {
      label: word(field(link, "label")),
      reads: word(field(link, "reads")),
      stated: stated === "true" ? true : stated === "false" ? false : undefined,
      comment: word(field(link, "site-comment")),
      passages: list(field(link, "passages")).map((each) => web(word(each))).filter((each): each is string => !!each),
    };
    // Argdown's sign for the same link says less, and can point the other way: a claim is a reason for the way of doing it.
    const twin = ties.findIndex((t) => (t.from === from.id && t.to === to) || (t.from === to && t.to === from.id && !BOTH_WAYS.has(t.kind)));
    const same = twin >= 0 && ties[twin].from === from.id && (ties[twin].kind === kind || (kind === "supports" && ties[twin].kind === "entails"));
    if (same) Object.assign(ties[twin], more);
    else ties.splice(twin < 0 ? ties.length : twin, twin < 0 ? 0 : 1, { from: from.id, to, kind, ...more });
  }

  // ---- What a map cannot show ----
  const facts = fieldsOf(datum(answer.frontMatter, left));
  const headings: number[] = [];
  const walk = (sections: Section[]) => sections.forEach((s) => (((s.tags?.length ?? 0) > 0 || s.data) && headings.push(s.startLine), walk(s.children)));
  walk(answer.sections);
  const drawing = facts.filter((each) => DRAWING.includes(each.key));
  const unseen: Unseen[] = [
    { what: "comments", lines: comments(answer.tokens, input) },
    { what: "prose", lines: prose },
    { what: "lists", lines: listItems },
    { what: "headings", lines: headings },
    { what: "inside", lines: inside },
    { what: "images", lines: images },
    { what: "targets", lines: [], names: missing },
    { what: "settings", lines: [], names: drawing.map((each) => each.key) },
    { what: "deep", lines: [], names: left.cut ? [""] : [] },
  ];
  const main = word(field(facts, "main-claim"));
  return {
    ok: true,
    file: {
      title: word(field(facts, "title"))?.replace(/\s+/g, " "),
      front: facts.filter((each) => each.key !== "title" && each.key !== "main-claim" && !QUIET.includes(each.key) && !DRAWING.includes(each.key)),
      main: main && byTitle.get(main),
      cards: [...cards.values()],
      ties,
      unseen: unseen.filter((each) => each.lines.length || each.names?.length).map((each) => ({ ...each, lines: [...new Set(each.lines)].sort((a, b) => a - b) })),
    },
  };
}

/** The lines the comments start on. The parser drops comments, so they are looked for in the text between its tokens. */
function comments(tokens: Token[], input: string): number[] {
  const out: number[] = [];
  let from = 0;
  let line = 1;
  const look = (to: number) => {
    const gap = input.slice(from, to);
    for (const found of gap.matchAll(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g)) out.push(line + gap.slice(0, found.index).split("\n").length - 1);
    line += gap.split("\n").length - 1;
  };
  for (const token of tokens) {
    const { startOffset, endOffset } = token as unknown as { startOffset?: number; endOffset?: number };
    if (startOffset === undefined || endOffset === undefined || !(startOffset >= from) || endOffset < startOffset) continue;
    look(startOffset);
    const text = input.slice(startOffset, endOffset + 1);
    line += text.split("\n").length - 1;
    from = endOffset + 1;
  }
  look(input.length);
  return out;
}
