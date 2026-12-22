// Short names for places in an essay, shared by the Sources page and the list at an essay's end:
// a body paragraph or list item is "¶n" in reading order, a footnote is "note n".

import type { CitedRow, Edition, EditionId, SourceRow } from "../api";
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

/** The same place in words that can be said aloud: "paragraph 3, sentence 2", "footnote 4". */
export function spokenPlace(edition: Edition, sid: string): string {
  const [, note, place, at] = sentenceLabel(edition, sid).match(/^(note |¶)(\d+)(?:\.(\d+))?$/) ?? [];
  if (!place) return "";
  return (note === "¶" ? "paragraph " : "footnote ") + place + (at ? `, sentence ${at}` : "");
}

/** The spoken name of a link that prints only "¶3": "Amodei, paragraph 3, sentence 2". */
export const placeName = (short: string, edition: Edition, sid: string): string => `${short}, ${spokenPlace(edition, sid)}`;

/** The first words of a sentence, for a link's title. */
export function firstWords(text: string, count = 12): string {
  const words = text.split(/\s+/).filter(Boolean);
  return words.length <= count ? text : `${words.slice(0, count).join(" ")} …`;
}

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

/** The Sources page's groups. First the two essays and what their authors link to, in the order the
 *  essays reach them. Then what was added for this site, by kind, the most cited first. */
export function sourcePageGroups(rows: SourceRow[], cited: CitedRow[], position: (sid: string) => number) {
  const first = (row: SourceRow) => Math.min(Infinity, ...row.citations.map((each) => position(each.sentence_id)));
  const byTitle = (a: SourceRow | CitedRow, b: SourceRow | CitedRow) => (a.title ?? a.url).localeCompare(b.title ?? b.url);
  const linked = rows.filter((row) => !isAdded(row))
    .sort((a, b) => Number(!a.essay_of) - Number(!b.essay_of) || (a.essay_of ?? "").localeCompare(b.essay_of ?? "") || first(a) - first(b) || byTitle(a, b));
  const added: (SourceRow | CitedRow)[] = [...rows.filter(isAdded), ...cited];
  added.sort((a, b) => b.notes.length - a.notes.length || byTitle(a, b));
  return { linked, added: inGroups(added as (SourceRow & CitedRow)[]) as { id: string; name: string; rows: (SourceRow | CitedRow)[] }[] };
}

/** A few of a group's titles, short enough to read in a line, for the row that opens it. */
export function sampleTitles(rows: { title?: string }[], count = 3): string {
  return rows.map((row) => row.title ?? "").filter((title) => title && title.length <= 60).slice(0, count).join(" · ");
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];
export const numberWord = (n: number) => WORDS[n] ?? String(n);

/** Sentences as one link per paragraph or note, in reading order, each to its first sentence. */
export function byPlace(edition: Edition, given: string[]): { sid: string; label: string; count: number }[] {
  const labels = placeLabels(edition);
  const sids = [...given].sort((a, b) => (edition.position.get(a) ?? 0) - (edition.position.get(b) ?? 0));
  const out = new Map<string, { sid: string; label: string; count: number }>();
  for (const sid of sids) {
    const label = labels.get(sid) ?? sid;
    const hit = out.get(label);
    if (hit) hit.count += 1;
    else out.set(label, { sid, label, count: 1 });
  }
  return [...out.values()];
}
