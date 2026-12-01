// Defined terms in running text. A term the glossary defines is marked where it first occurs in a
// passage, in the essays and in this site's own explanations alike, and the pointer or the
// keyboard opens its definition (TermTip.tsx). The glossary lists the forms a term takes; a
// plural "s" after a form is the same term.

import { useMemo, type ReactNode } from "react";
import type { GlossaryDoc } from "../api";
import { useCorpus, useObject } from "../corpus";

interface Matcher {
  find: RegExp;
  byForm: Map<string, string>;
}

const built = new WeakMap<GlossaryDoc, Matcher>();
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function matcher(doc: GlossaryDoc): Matcher {
  let hit = built.get(doc);
  if (hit) return hit;
  const byForm = new Map<string, string>();
  for (const [id, entry] of Object.entries(doc)) for (const form of entry.forms) if (!byForm.has(form.toLowerCase())) byForm.set(form.toLowerCase(), id);
  // Longest first, so "model weights" wins over "weights".
  const forms = [...byForm.keys()].sort((a, b) => b.length - a.length).map(escape);
  hit = { find: new RegExp(`(?<![\\p{L}\\p{N}-])(${forms.join("|")})(s?)(?![\\p{L}\\p{N}-])`, "giu"), byForm };
  built.set(doc, hit);
  return hit;
}

export const useGlossary = () => useObject<GlossaryDoc>(useCorpus().manifest.glossary);

/**
 * A function that marks defined terms in a text. `seen` holds the terms already marked in the
 * passage, so each is marked once; pass one set for a whole paragraph.
 */
export function useGloss(): (text: string, seen: Set<string>, key: string) => ReactNode {
  const doc = useGlossary();
  return useMemo(() => {
    if (!doc) return (text: string) => text;
    const { find, byForm } = matcher(doc);
    return (text: string, seen: Set<string>, key: string) => {
      const out: ReactNode[] = [];
      let at = 0;
      for (const found of text.matchAll(find)) {
        const id = byForm.get(found[1].toLowerCase());
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push(text.slice(at, found.index));
        out.push(
          <span key={`${key}:${found.index}`} className="term" data-term={id} tabIndex={0}>
            {found[0]}
          </span>,
        );
        at = found.index! + found[0].length;
      }
      if (!out.length) return text;
      out.push(text.slice(at));
      return out;
    };
  }, [doc]);
}

/** A passage of this site's own text with its defined terms marked. */
export function Glossed({ text }: { text: string }) {
  const gloss = useGloss();
  return <>{gloss(text, new Set(), "g")}</>;
}
