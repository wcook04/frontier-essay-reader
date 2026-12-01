// The panel over the right edge of the map. It opens only when there is something to show: a
// selected claim with the author's sentences behind it and its links in words, a comparison
// between the essays, or the list of the ten places where the essays meet.

import type { Comparison, EditionId } from "../api";
import { useCorpus } from "../corpus";
import { Words } from "../read/Words";
import { navigate } from "../router";
import { STANCE, RELATION, RELATION_ORDER, dayWords } from "../words";
import type { ClaimEdge, Voice } from "../api";
import { StanceMark } from "../compare/StanceMark";
import { numberWord } from "../sources/where";
import type { MapModel } from "./model";

interface Props {
  model: MapModel;
  selected: string | null;
  comparison: string | null;
  meet: boolean;
  onSelect(id: string): void;
  onPin(id: string): void;
  onHoverRow(id: string | null): void;
  onClose(): void;
}

function Quote({ sentence }: { sentence: string }) {
  const corpus = useCorpus();
  const edition = corpus.editionOf(sentence);
  if (!edition) return null;
  const tone = corpus.editions[edition].marks.get(sentence)?.topic_ids[0];
  return (
    <li>
      <button
        type="button"
        className="quote map-panel__quote"
        data-tone={tone}
        title={`Open this sentence in ${corpus.short(edition)}’s essay`}
        onClick={() => navigate({ view: "read", edition, sentence, pane: "notes" })}
      >
        <Words edition={corpus.editions[edition]} sentence={sentence} />
      </button>
    </li>
  );
}

function ComparisonRow({ c, onPin, onHoverRow }: { c: Comparison; onPin(id: string): void; onHoverRow?(id: string | null): void }) {
  const corpus = useCorpus();
  return (
    <button
      type="button"
      className="map-row"
      data-tone={c.topic_id}
      onClick={() => onPin(c.id)}
      onPointerEnter={() => onHoverRow?.(c.id)}
      onPointerLeave={() => onHoverRow?.(null)}
      onFocus={() => onHoverRow?.(c.id)}
      onBlur={() => onHoverRow?.(null)}
    >
      <span className="map-row__kind" title={STANCE[c.stance].label}>
        <StanceMark stance={c.stance} /> {c.title}
      </span>
      <span className="topic map-row__topic">
        <span className="topic__dot" />
        {corpus.topic(c.topic_id).label}
      </span>
    </button>
  );
}

export function Panel({ model, selected, comparison, meet, onSelect, onPin, onHoverRow, onClose }: Props) {
  const corpus = useCorpus();
  const close = (
    <button type="button" className="control control--plain map-panel__close" onClick={onClose} title="Close (Escape)">
      Close
    </button>
  );

  const c = comparison ? model.comparisons.find((x) => x.id === comparison) : null;
  if (c) {
    const members = model.members.get(c.id) ?? new Set<string>();
    return (
      <aside className="map-panel" aria-label="Where the essays meet">
        <div className="map-panel__top">{close}</div>
        <p className="map-panel__stance">
          <span className="stance-tag" data-stance={c.stance}>
            <StanceMark stance={c.stance} /> {STANCE[c.stance].label}
          </span>
        </p>
        <h2 className="map-panel__title">{c.title}</h2>
        <p className="map-panel__topics">
          <span className="topic" data-tone={c.topic_id}>
            <span className="topic__dot" />
            {corpus.topic(c.topic_id).label}
          </span>
        </p>
        <p className="map-panel__text">{c.crux}</p>
        {(["amodei", "openai"] as EditionId[]).map((e) => {
          const claims = [...members].filter((id) => model.claims.get(id)!.edition === e);
          return (
            <section key={e} className="map-panel__section">
              <h3 className="map-panel__h">{corpus.short(e)}’s essay</h3>
              <ul className="map-panel__quotes">
                {c.sides[e].map((s) => (
                  <Quote key={s} sentence={s} />
                ))}
              </ul>
              {claims.map((id) => (
                <p key={id} className="map-link">
                  On the map: <button type="button" className="map-link__claim" onClick={() => onSelect(id)}>{model.claims.get(id)!.title}</button>
                </p>
              ))}
            </section>
          );
        })}
      </aside>
    );
  }

  const claim = selected ? model.claims.get(selected) : null;
  if (claim) {
    const rows: { key: string; words: string; other: string; edge: ClaimEdge; order: number }[] = [];
    for (const e of model.edges) {
      if (e.relation === "complements") continue;
      if (e.to === claim.id) rows.push({ key: `${e.from}>${e.to}`, words: RELATION[e.relation].incoming, other: e.from, edge: e, order: RELATION_ORDER.indexOf(e.relation) });
      else if (e.from === claim.id) rows.push({ key: `${e.from}>${e.to}`, words: RELATION[e.relation].outgoing, other: e.to, edge: e, order: 10 + RELATION_ORDER.indexOf(e.relation) });
    }
    const said = (e: ClaimEdge) => (
      <>
        <p className="map-link__reads">{e.reads_as ?? e.why}</p>
        {e.reads_as && e.why !== e.reads_as && <p className="map-link__why">{e.why}</p>}
        {e.basis && (
          <p className="map-link__basis" title={e.basis === "stated" ? "The author makes this link in the essay" : "The author does not make this link in so many words. It is this site’s reading of the argument."}>
            {e.basis === "stated" ? "Stated by the author" : "Our reading of the argument"}
          </p>
        )}
      </>
    );
    const voices = (list: Voice[]) => (
      <ul className="map-voices">
        {list.map((voice) => (
          <li key={voice.who + voice.url} className="map-voice">
            <p className="map-voice__who">
              <strong>{voice.who}</strong>
              <span>{voice.role}</span>
            </p>
            <p className="map-voice__says">{voice.says}</p>
            <p className="map-voice__from">
              <a className="out" href={voice.url} target="_blank" rel="noopener">
                {voice.source_title}
              </a>
              {voice.date && <span>{dayWords(voice.date)}</span>}
            </p>
          </li>
        ))}
      </ul>
    );
    const forIt = claim.case_for ?? [];
    const againstIt = claim.case_against ?? [];
    const searched = claim.case_searched ?? [];
    rows.sort((a, b) => a.order - b.order);
    const goesWith = model.edges.filter((e) => e.relation === "complements" && (e.from === claim.id || e.to === claim.id));
    return (
      <aside className="map-panel" aria-label="Selected claim">
        <div className="map-panel__top">{close}</div>
        <h2 className="map-panel__title">{claim.title}</h2>
        <p className="map-panel__text">{claim.text}</p>
        <p className="map-panel__topics">
          {claim.topic_ids.map((t) => (
            <span key={t} className="topic" data-tone={t}>
              <span className="topic__dot" />
              {corpus.topic(t).label}
            </span>
          ))}
        </p>
        <section className="map-panel__section">
          <h3 className="map-panel__h">From the essay</h3>
          <ul className="map-panel__quotes">
            {claim.sentence_ids.map((s) => (
              <Quote key={s} sentence={s} />
            ))}
          </ul>
        </section>
        {rows.length > 0 && (
          <section className="map-panel__section">
            <h3 className="map-panel__h">How it connects</h3>
            {rows.map((r) => (
              <div key={r.key} className="map-link">
                <p className="map-link__line">
                  {r.words}{" "}
                  <button type="button" className="map-link__claim" onClick={() => onSelect(r.other)}>
                    {model.claims.get(r.other)?.title}
                  </button>
                </p>
                {said(r.edge)}
              </div>
            ))}
          </section>
        )}
        {goesWith.length > 0 && (
          <section className="map-panel__section">
            <h3 className="map-panel__h">{RELATION.complements.name}</h3>
            {goesWith.map((e) => {
              const other = e.from === claim.id ? e.to : e.from;
              return (
                <div key={other} className="map-link">
                  <p className="map-link__line">
                    <button type="button" className="map-link__claim" onClick={() => onSelect(other)}>
                      {model.claims.get(other)?.title}
                    </button>
                  </p>
                  {said(e)}
                </div>
              );
            })}
          </section>
        )}
        {(forIt.length > 0 || againstIt.length > 0 || searched.length > 0) && (
          <section className="map-panel__section">
            <h3 className="map-panel__h">What others have published on it</h3>
            <p className="map-panel__aside">Named people, in their own published work. Most wrote before the essay and are not replying to it.</p>
            {forIt.length > 0 && (
              <>
                <h4 className="map-panel__h4">The case made for it</h4>
                {voices(forIt)}
              </>
            )}
            {againstIt.length > 0 && (
              <>
                <h4 className="map-panel__h4">Objections and qualifications</h4>
                {voices(againstIt)}
              </>
            )}
            {searched.length > 0 && (
              <>
                <h4 className="map-panel__h4">Looked for and not found</h4>
                <ul className="map-searched">
                  {searched.map((each) => (
                    <li key={each}>{each}</li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
        {claim.comparisons.length > 0 && (
          <section className="map-panel__section">
            <h3 className="map-panel__h">Where {corpus.short(corpus.other(claim.edition))}’s essay meets it</h3>
            <div className="map-rows">
              {claim.comparisons.map((id) => (
                <ComparisonRow key={id} c={model.comparisons.find((x) => x.id === id)!} onPin={onPin} />
              ))}
            </div>
          </section>
        )}
        <p className="map-panel__note">The claims and arrows were written for this site with AI assistance.</p>
      </aside>
    );
  }

  if (!meet) return null;
  return (
    <aside className="map-panel map-panel--list" aria-label="Where the essays meet">
      <div className="map-panel__top">{close}</div>
      <p className="map-panel__text">
        <strong>Where the essays meet.</strong> {numberWord(model.comparisons.length).replace(/^./, (c) => c.toUpperCase())} points, {numberWord(model.comparisons.filter((c) => c.stance === "differently" || c.stance === "disagree").length)} of them where the essays differ. Point at one to light its claims on both sides. Select it to read each author’s sentences.
      </p>
      <div className="map-rows">
        {model.comparisons.map((c) => (
          <ComparisonRow key={c.id} c={c} onPin={onPin} onHoverRow={onHoverRow} />
        ))}
      </div>
    </aside>
  );
}
