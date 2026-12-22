// An opened Argdown file as the map's own model (map/model.ts), so the map draws it, folds it and
// lights its links as it does the essays'. One tree: the file's main claim on top, and every other
// card under one it is linked to. A card the main claim does not reach through the links stands
// under it in a last group with a heading that says so, and no line.

import type { ClaimEdge, Relation } from "../api";
import { APART, UP, edgeKey, type MapClaim, type MapModel } from "../map/model";
import { ARGDOWN } from "../words";
import { plain, type ArgdownFile, type At, type Card, type Tie } from "./shape";

export interface FileModel {
  map: MapModel;
  cards: Map<string, Card>;
  /** Every link of the file, two links between the same two cards included. */
  ties: Tie[];
  /** Tag → the topic colour its cards carry. A tag past the last colour has none. */
  tones: Map<string, string>;
  relation: Record<string, { name: string; incoming: string; outgoing: string; plain?: boolean }>;
  heading: Record<string, string>;
}

/** Links that read the same from both ends. */
const BOTH_WAYS = new Set(["contradicts", "contrary", "complements"]);
const ORDER = ["supports", "entails", "motivates", "carries_out", "part_of", "attacks", "contrary", "contradicts", "undercuts", "qualifies", "illustrates", "addresses", "complements"];

const step = (at: At | undefined) => (at ? ARGDOWN.step(at.role, at.n) : "");

/** What stands after the kind of link on the map: the file's own words, or the step the link touches. */
export const tieLabel = (tie: Tie) => tie.label ?? [step(tie.fromAt), step(tie.toAt)].filter(Boolean).join(", ");

/** The claim the others lead to: the one most cards reach by following their links, the first in the file if two are level. */
export function mainOf(cards: readonly Card[], ties: readonly Tie[]): string {
  const into = new Map<string, string[]>();
  const bears = new Set<string>();
  for (const tie of ties) {
    if (BOTH_WAYS.has(tie.kind)) continue;
    into.set(tie.to, [...(into.get(tie.to) ?? []), tie.from]);
    bears.add(tie.from);
  }
  let best = { id: cards[0].id, n: -1 };
  // A claim that bears on nothing else is preferred: its reach already counts everything under it.
  const ends = cards.filter((card) => !bears.has(card.id));
  for (const card of ends.length ? ends : cards) {
    const seen = new Set([card.id]);
    const stack = [card.id];
    while (stack.length) for (const id of into.get(stack.pop()!) ?? []) if (!seen.has(id)) (seen.add(id), stack.push(id));
    if (seen.size > best.n) best = { id: card.id, n: seen.size };
  }
  return best.id;
}

export function fileModel(file: ArgdownFile, topics: readonly { id: string; label: string }[]): FileModel {
  const cards = new Map(file.cards.map((card) => [card.id, card]));
  const main = file.main && cards.has(file.main) ? file.main : mainOf(file.cards, file.ties);

  // A tag named as one of the site's topics takes that topic's colour; the others take the colours left.
  const tones = new Map<string, string>();
  const tags = [...new Set(file.cards.flatMap((card) => card.tags))];
  for (const tag of tags) {
    const topic = topics.find((each) => each.label === tag);
    if (topic) tones.set(tag, topic.id);
  }
  const spare = topics.filter((topic) => ![...tones.values()].includes(topic.id));
  for (const tag of tags) if (!tones.has(tag) && spare.length) tones.set(tag, spare.shift()!.id);

  const kinds = [...ORDER, ...new Set(file.ties.map((tie) => tie.kind).filter((kind) => !ORDER.includes(kind)))];
  const relation: FileModel["relation"] = {};
  const heading: FileModel["heading"] = { [APART]: ARGDOWN.apart };
  for (const kind of kinds) {
    const words = ARGDOWN.relation[kind] ?? ARGDOWN.unknown(kind);
    relation[kind] = { name: words.name, incoming: words.incoming, outgoing: words.outgoing, plain: BOTH_WAYS.has(kind) };
    heading[kind] = words.below;
    heading[kind + UP] = words.above;
  }

  const claims = new Map<string, MapClaim>(file.cards.map((card, at) => [card.id, {
    id: card.id, title: card.title, text: plain(card.text), kind: "", sentence_ids: [],
    topic_ids: card.tags.flatMap((tag) => tones.get(tag) ?? []).slice(0, 1),
    edition: "amodei", comparisons: [], alongside: [], at,
  }]));
  const edges: ClaimEdge[] = [];
  const pairs = new Set<string>();
  for (const tie of file.ties) {
    // The map draws one line from one card to another; the panel lists every link.
    if (pairs.has(edgeKey(tie))) continue;
    pairs.add(edgeKey(tie));
    edges.push({
      from: tie.from, to: tie.to, relation: tie.kind as Relation, why: "", label: tieLabel(tie),
      reads_as: tie.reads ?? ARGDOWN.reads(cards.get(tie.from)!.title, ARGDOWN.relation[tie.kind]?.outgoing ?? tie.kind, cards.get(tie.to)!.title, step(tie.toAt)),
      basis: (tie.stated === undefined ? undefined : tie.stated ? "stated" : "reconstructed") as ClaimEdge["basis"], stated_in: [],
    });
    if (tie.kind === "complements") {
      claims.get(tie.from)!.alongside.push(tie.to);
      claims.get(tie.to)!.alongside.push(tie.from);
    }
  }
  const drawn = edges.filter((edge) => (edge.relation as string) !== "complements");
  const map: MapModel = {
    claims, edges, drawn, byEdition: { amodei: [...claims.keys()], openai: [] }, roots: { amodei: main } as MapModel["roots"],
    comparisons: [], pairs: new Map(), members: new Map(),
    // In each kind's group, then what the claim above leads to, then the cards it does not reach.
    file: { kinds: [...kinds, ...kinds.map((kind) => kind + UP), APART], plain: BOTH_WAYS },
  };
  return { map, cards, ties: file.ties, tones, relation, heading };
}
