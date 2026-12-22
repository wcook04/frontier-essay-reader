// The sources at the end of an essay, in two parts kept visibly apart: the links the essay's own
// author placed in the text, and the sources added in research for this site.

import type { EditionId, SourceRow } from "../api";
import { useCorpus, useObject } from "../corpus";
import { OutGlyph } from "../read/glyphs";
import { href } from "../router";
import { EVIDENCE, host } from "../words";
import { byPlace, firstWords, inGroups, isAdded, placeName } from "./where";
import "./sources.css";

type Entry = Pick<SourceRow, "id" | "title" | "url" | "kind" | "party" | "essay_of" | "linked_by"> & {
  first_sentence_id?: string;
  sentence_ids?: string[];
  citations: { sentence_id: string }[];
};

export function EssaySources({ edition }: { edition: EditionId }) {
  const corpus = useCorpus();
  const { manifest } = corpus;
  const sources = useObject<{ sources: Entry[] }>(manifest.bibliographies?.[edition] ?? manifest.bibliography ?? manifest.sources)?.sources;
  if (!sources) return null;
  const essay = corpus.editions[edition];
  const position = (sid: string) => essay.position.get(sid) ?? Infinity;
  const mine = (sid: string) => essay.position.has(sid);

  const linked = sources
    .filter((row) => row.linked_by.includes(edition))
    .map((row) => ({ row, at: row.citations.map((c) => c.sentence_id).filter(mine).sort((a, b) => position(a) - position(b)) }))
    .sort((a, b) => position(a.at[0]) - position(b.at[0]));

  const firstUse = (row: Entry) => row.first_sentence_id ? position(row.first_sentence_id)
    : Math.min(...(row.sentence_ids ?? []).map(position));
  const added = sources
    .filter((row) => isAdded(row) && Number.isFinite(firstUse(row)))
    .sort((a, b) => firstUse(a) - firstUse(b));

  const title = (row: Entry) => (
    <a className="out esrc__title" href={row.url} target="_blank" rel="noopener">
      {row.title}
      <OutGlyph />
    </a>
  );

  return (
    <aside className="esrc" aria-label={`Sources for ${corpus.short(edition)}’s essay`}>
      <section aria-labelledby={`esrc-linked-${edition}`}>
        <h2 id={`esrc-linked-${edition}`} className="esrc__h">
          Links in the essay <span className="count">{linked.length}</span>
        </h2>
        <p className="esrc__lede">
          {linked.length === 1 ? "The source" : "The sources"} {corpus.short(edition)} links in the text, in order of first link. ¶ numbers
          count the essay’s paragraphs.
        </p>
        <ul className="esrc__list">
          {linked.map(({ row, at }) => (
            <li key={row.id} className="esrc__line">
              {title(row)} <span className="esrc__host">{host(row.url)}</span>
              {at.length > 0 && (
                <span className="esrc__at">
                  {" "}
                  cited in{" "}
                  {byPlace(essay, at).map(({ sid, label }, i) => (
                    <span key={sid}>
                      {i > 0 && ", "}
                      <a href={href({ view: "read", edition, sentence: sid, pane: "notes" })} aria-label={placeName(corpus.short(edition), essay, sid)} title={firstWords(essay.text(sid))}>
                        {label}
                      </a>
                    </span>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="esrc__added" aria-labelledby={`esrc-added-${edition}`}>
        <h2 id={`esrc-added-${edition}`} className="esrc__h">
          Added for this site <span className="count">{added.length}</span>
        </h2>
        <p className="esrc__lede">
          These sources were added in research for this site. {corpus.short(edition)}’s essay does not cite them.
        </p>
        {inGroups(added).map((group) => (
          <section key={group.id} className="esrc__group" aria-labelledby={`esrc-${edition}-${group.id}`}>
            <h3 id={`esrc-${edition}-${group.id}`} className="esrc__gh">
              {group.name} <span className="count">{group.rows.length}</span>
            </h3>
            <ul className="esrc__list esrc__list--cols">
              {group.rows.map((row) => (
                <li key={row.id} className="esrc__line">
                  {title(row)} <span className="esrc__host">{host(row.url)}</span>{" "}
                  <a className="esrc__open" href={href({ view: "sources", source: row.id })} aria-label={EVIDENCE.openInSourcesOf(row.title ?? row.url)}>
                    {EVIDENCE.openInSources}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>
    </aside>
  );
}
