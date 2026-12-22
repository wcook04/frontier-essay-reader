// Defined terms in running text. A term the glossary defines is marked where it first occurs in a
// passage, in the essays and in this site's own explanations alike, and the pointer or the
// keyboard opens its definition (TermTip.tsx).
//
// The rule is the backend's (`term_marker` in src/frontier_reader/corpus.py), kept the same here,
// because the Glossary page lists the sentences that rule marks. A form matches as whole words,
// with or without a closing "s", longest form first. A name (a person, body, law or document)
// matches only as it is written, capitals included. A form that is an ordinary word elsewhere
// (`careful`) is marked only in a place the glossary lists in `ok`. An entry marked `quiet` (the
// essays' own authors and their companies) is never marked. `where` names the place: a sentence
// id, its paragraph (`<id>/c`) or its nth answer (`<id>/a<n>`).

import { useMemo, type ReactNode } from "react";
import type { GlossaryDoc, GlossaryEntry } from "../api";
import { useCorpus, useObject } from "../corpus";

interface Matcher {
  find: RegExp;
  byForm: Map<string, string[]>;
}

const NAMED = new Set(["body", "person", "law", "document"]);
const built = new WeakMap<GlossaryDoc, Matcher>();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function matcher(doc: GlossaryDoc): Matcher {
  let hit = built.get(doc);
  if (hit) return hit;
  const byForm = new Map<string, string[]>();
  for (const [id, entry] of Object.entries(doc))
    for (const form of entry.quiet ? [] : entry.forms) {
      const key = form.toLowerCase();
      if (!byForm.has(key)) byForm.set(key, []);
      if (!byForm.get(key)!.includes(id)) byForm.get(key)!.push(id);
    }
  // Where a name and an ordinary term share a spelling ("FRONTIER", "frontier"), the name is tried first.
  const named = (id: string) => Number(!NAMED.has(doc[id].kind ?? "term"));
  for (const ids of byForm.values()) ids.sort((a, b) => named(a) - named(b));
  // Longest first, so "model weights" wins over "weights".
  const forms = [...byForm.keys()].sort((a, b) => b.length - a.length || (a < b ? -1 : 1)).map(escape);
  hit = { find: new RegExp(`(?<![\\p{L}\\p{N}_-])(${forms.join("|")})(s?)(?![\\p{L}\\p{N}_-])`, "giu"), byForm };
  built.set(doc, hit);
  return hit;
}

function allowed(entry: GlossaryEntry, written: string, where: string): boolean {
  if (NAMED.has(entry.kind ?? "term") && !entry.forms.includes(written)) return false;
  if (!entry.careful?.some((form) => form.toLowerCase() === written.toLowerCase())) return true;
  return !!where && !!entry.ok?.includes(where);
}

export const useGlossary = () => useObject<GlossaryDoc>(useCorpus().manifest.glossary);

/**
 * A function that marks defined terms in a text. `seen` holds the terms already marked in the
 * passage, so each is marked once; pass one set for a whole paragraph. `tabIndex` is -1 in the
 * essays, where only the terms of the sentence in hand are in the tab order (read/stops.ts).
 */
export function useGloss(tabIndex = 0): (text: string, seen: Set<string>, key: string, where?: string) => ReactNode {
  const doc = useGlossary();
  return useMemo(() => {
    if (!doc) return (text: string) => text;
    const { find, byForm } = matcher(doc);
    return (text: string, seen: Set<string>, key: string, where = "") => {
      const out: ReactNode[] = [];
      let at = 0;
      for (const found of text.matchAll(find)) {
        const id = byForm.get(found[1].toLowerCase())?.find((each) => allowed(doc[each], found[1], where));
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push(text.slice(at, found.index));
        out.push(
          <span key={`${key}:${found.index}`} className="term" data-term={id} data-at={where && doc[id].local?.[where] ? where : undefined} tabIndex={tabIndex}>
            {found[0]}
          </span>,
        );
        at = found.index! + found[0].length;
      }
      if (!out.length) return text;
      out.push(text.slice(at));
      return out;
    };
  }, [doc, tabIndex]);
}

/** A passage of this site's own text with its defined terms marked. */
export function Glossed({ text, where }: { text: string; where?: string }) {
  const gloss = useGloss();
  return <>{gloss(text, new Set(), "g", where)}</>;
}
