// Sentences as links to their places, grouped by essay: "Amodei ¶3 ¶5  OpenAI ¶2".
// The Background page uses it for where a piece matters and the Glossary for where a term is used.

import type { Edition, EditionId } from "../api";
import { useCorpus } from "../corpus";
import { href } from "../router";
import { placeLabels, placeName } from "./where";
import "./places.css";

export const SIDES: EditionId[] = ["amodei", "openai"];

export function Where({ ids }: { ids: readonly string[] }) {
  const corpus = useCorpus();
  const side = (edition: Edition) => {
    const labels = placeLabels(edition);
    const mine = ids.filter((id) => edition.marks.has(id));
    // One link a paragraph: the first sentence of each place.
    const first = new Map<string, string>();
    for (const id of mine) if (!first.has(labels.get(id) ?? id)) first.set(labels.get(id) ?? id, id);
    return [...first];
  };
  return (
    <>
      {SIDES.map((id) => {
        const edition = corpus.editions[id];
        const places = side(edition);
        if (!places.length) return null;
        return (
          <span key={id} className="where-line__essay">
            <span className="where-line__name">{corpus.short(id)}</span>
            {places.map(([label, sid]) => (
              <a key={sid} href={href({ view: "read", edition: id, sentence: sid, pane: "notes" })} aria-label={placeName(corpus.short(id), edition, sid)} title={edition.text(sid)}>
                {label}
              </a>
            ))}
          </span>
        );
      })}
    </>
  );
}
