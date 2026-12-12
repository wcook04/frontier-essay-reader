// Short names for places in an essay, shared by the Sources page and the list at an essay's end:
// a body paragraph or list item is "¶n" in reading order, a footnote is "note n".

import type { Edition, EditionId, SourceRow } from "../api";
import { SOURCE_GROUPS, sourceGroup } from "../words";

const labels = new WeakMap<Edition, Map<string, string>>();

/** Sentence id → "¶12" or "note 3". */
export function placeLabels(edition: Edition): Map<string, string> {
  let hit = labels.get(edition);
  if (hit) return hit;
  hit = new Map();
  let paragraph = 0;
  for (const section of edition.sections)
    for (const block of section.blocks) {
      paragraph += 1;
      for (const sid of block.sentence_ids) hit.set(sid, `¶${paragraph}`);
    }
  for (const note of edition.footnotes) for (const sid of note.sentence_ids) hit.set(sid, `note ${note.number}`);
  labels.set(edition, hit);
  return hit;
}

/** Disambiguate sentences in a paragraph, including footnotes. */
export function sentenceLabel(edition: Edition, sid: string): string {
  const label = placeLabels(edition).get(sid) ?? "";
  const mark = edition.marks.get(sid);
  const block = mark && edition.blocks.get(mark.block);
  return block && block.sentence_ids.length > 1 ? label + "." + (block.sentence_ids.indexOf(sid) + 1) : label;
}

/** The first words of a sentence, for a link's title. */
export function firstWords(text: string, count = 12): string {
  const words = text.split(/\s+/).filter(Boolean);
  return words.length <= count ? text : `${words.slice(0, count).join(" ")} …`;
}

export type Provenance = "all" | "amodei" | "openai" | "added";

/** Who put a source in front of the reader. */
export function provenanceWords(row: SourceRow, short: (e: EditionId) => string): string {
  if (row.essay_of) return `${short(row.essay_of)}’s essay`;
  if (row.linked_by.length) return `Linked by ${row.linked_by.map(short).join(" and ")}`;
  return "Added for this site";
}

export const isAdded = (row: Pick<SourceRow, "essay_of" | "linked_by">) => !row.essay_of && row.linked_by.length === 0;

export function inGroups<T extends Pick<SourceRow, "kind" | "party">>(rows: T[]): { id: string; name: string; rows: T[] }[] {
  return SOURCE_GROUPS.map((group) => ({ ...group, rows: rows.filter((row) => sourceGroup(row.kind, row.party).id === group.id) })).filter(
    (group) => group.rows.length > 0,
  );
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];
export const numberWord = (n: number) => WORDS[n] ?? String(n);

/** Sentences as one link per paragraph or note, in the order given, each to its first sentence. */
export function byPlace(edition: Edition, sids: string[]): { sid: string; label: string; count: number }[] {
  const labels = placeLabels(edition);
  const out = new Map<string, { sid: string; label: string; count: number }>();
  for (const sid of sids) {
    const label = labels.get(sid) ?? sid;
    const hit = out.get(label);
    if (hit) hit.count += 1;
    else out.set(label, { sid, label, count: 1 });
  }
  return [...out.values()];
}
