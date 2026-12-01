// Compute the topic colours stored in the corpus. Each topic belongs to a family; a family takes one
// hue and its topics shades of it (scripts/palette.ts, the generator every Library reader shares).
// Run `npm run topic-colours` to print the colours, `npm run topic-colours -- --write` to store them,
// and `npm run topic-colours -- --check` to fail when the stored colours differ.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { oklabToLinear, palette, parseOklch, relatedness, type PhraseIn } from "./palette.ts";

const CORPUS = fileURLToPath(new URL("../../src/frontier_reader/data/corpus.json", import.meta.url));

const hex = (text: string): string => {
  const encode = (x: number) => {
    const c = Math.min(1, Math.max(0, x));
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.round(s * 255).toString(16).padStart(2, "0");
  };
  return `#${oklabToLinear(parseOklch(text)).map(encode).join("")}`;
};

const corpus = JSON.parse(readFileSync(CORPUS, "utf8"));
const ids: string[] = Object.keys(corpus.topics);
const claimsOf = new Map<string, string[]>();
for (const [claim, node] of Object.entries<{ sentence_ids: string[] }>(corpus.argument.nodes))
  for (const sid of node.sentence_ids) claimsOf.set(sid, [...(claimsOf.get(sid) ?? []), claim]);
const phrases: PhraseIn[] = [];
for (const [sid, row] of Object.entries<{ topic_ids: string[]; anchor: string }>(corpus.sentences))
  for (const topic of row.topic_ids) phrases.push({ topic, section: row.anchor, lean: claimsOf.get(sid) ?? [] });

const result = palette({
  topics: ids.map((id) => ({ id, name: corpus.topics[id].label, family: corpus.topics[id].family })),
  families: corpus.families,
  related: relatedness(ids, phrases),
});
const colours = Object.fromEntries(result.topics.map((t) => [t.id, { light: hex(t.light), dark: hex(t.dark), order: t.index }]));

const mode = process.argv[2];
if (mode === "--write") {
  for (const id of ids) {
    corpus.topics[id].color = { light: colours[id].light, dark: colours[id].dark };
    corpus.topics[id].order = colours[id].order;
  }
  writeFileSync(CORPUS, `${JSON.stringify(corpus, null, 2)}\n`);
} else if (mode === "--check") {
  const stale = ids.filter((id) => corpus.topics[id].color.light !== colours[id].light || corpus.topics[id].color.dark !== colours[id].dark || corpus.topics[id].order !== colours[id].order);
  if (stale.length) {
    console.error(`Stored topic colours differ from the computed ones: ${stale.join(", ")}`);
    process.exit(1);
  }
}
console.log(JSON.stringify({ families: result.families.map((f) => ({ id: f.id, hue: Math.round(f.hue), topics: f.topics })), colours, floors: result.floors }, null, 1));
