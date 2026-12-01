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
import { placeLabels } from "../sources/where";
import { edgeKey, type MapModel } from "./model";

/** What the panel shows of a claim: the author's sentences, its links to other claims, or what other people have published on it. */
export type PanelTab = "essay" | "links" | "others";

interface Props {
  model: MapModel;
  selected: string | null;
  comparison: string | null;
  meet: boolean;
  tab: PanelTab;
  onTab(tab: PanelTab): void;
  /** The link under the pointer, on the map or in the list here, by its key. */
  hot: string | null;
  onHot(key: string | null): void;
  onSelect(id: string): void;
  onPin(id: string): void;
  onHoverRow(id: string | null): void;
  onClose(): void;
}

function Quote({ sentence, place }: { sentence: string; place?: boolean }) {
  const corpus = useCorpus();
  const edition = corpus.editionOf(sentence);
  if (!edition) return null;
  const tone = corpus.editions[edition].marks.get(sentence)?.topic_ids[0];
  return (
    <li>
      {place && <span className="map-panel__place num">{placeLabels(corpus.editions[edition]).get(sentence)}</span>}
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

export function Panel({ model, selected, comparison, meet, tab, onTab, hot, onHot, onSelect, onPin, onHoverRow, onClose }: Props) {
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
    // Every link of the claim, grouped under the words that name its relation: first the claims
    // that bear on this one, then the claims it bears on, then the claims that go with it.
    const rows: { key: string; words: string; other: string; edge: ClaimEdge; order: number }[] = [];
    for (const e of model.edges) {
      if (e.from !== claim.id && e.to !== claim.id) continue;
      if (!model.claims.has(e.from) || !model.claims.has(e.to)) continue;
      if (e.relation === "complements") rows.push({ key: edgeKey(e), words: RELATION.complements.name, other: e.from === claim.id ? e.to : e.from, edge: e, order: 99 });
      else if (e.to === claim.id) rows.push({ key: edgeKey(e), words: RELATION[e.relation].incoming, other: e.from, edge: e, order: RELATION_ORDER.indexOf(e.relation) });
      else rows.push({ key: edgeKey(e), words: RELATION[e.relation].outgoing, other: e.to, edge: e, order: 10 + RELATION_ORDER.indexOf(e.relation) });
    }
    rows.sort((a, b) => a.order - b.order);
    const groups: { words: string; rows: typeof rows }[] = [];
    for (const row of rows) {
      if (groups[groups.length - 1]?.words !== row.words) groups.push({ words: row.words, rows: [] });
      groups[groups.length - 1].rows.push(row);
    }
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
    // One thing at a time: the author's own sentences, the claim's links, or what other people
    // have published. A tab with nothing to show is left out, and the tab stays from claim to claim.
    const tabs = (
      [
        { id: "essay", label: "In the essay", count: claim.sentence_ids.length },
        { id: "links", label: "Links", count: rows.length },
        { id: "others", label: "Other views", count: forIt.length + againstIt.length },
      ] as { id: PanelTab; label: string; count: number }[]
    ).filter((each) => each.count > 0);
    const shown = tabs.some((each) => each.id === tab) ? tab : (tabs[0]?.id ?? "essay");
    return (
      <aside className="map-panel map-panel--claim" aria-label="Selected claim">
        <div className="map-panel__top">{close}</div>
        <h2 className="map-panel__title">{claim.title}</h2>
        <p className="map-panel__topics">
          {claim.topic_ids.map((t) => (
            <span key={t} className="topic" data-tone={t}>
              <span className="topic__dot" />
              {corpus.topic(t).label}
            </span>
          ))}
        </p>
        <p className="map-panel__text">{claim.text}</p>
        <div className="map-tabs" role="tablist" aria-label="About this claim">
          {tabs.map((each) => (
            <button key={each.id} type="button" role="tab" className="map-tabs__tab" aria-selected={shown === each.id} onClick={() => onTab(each.id)}>
              {each.label}
              <span className="count num">{each.count}</span>
            </button>
          ))}
        </div>
        <div className="map-panel__body" role="tabpanel">
          {shown === "essay" && (
            <>
              <ul className="map-panel__quotes">
                {claim.sentence_ids.map((s) => (
                  <Quote key={s} sentence={s} place />
                ))}
              </ul>
              {claim.comparisons.length > 0 && (
                <section className="map-panel__sub">
                  <h3 className="map-panel__h">Where {corpus.short(corpus.other(claim.edition))}’s essay meets it</h3>
                  <div className="map-rows">
                    {claim.comparisons.map((id) => (
                      <ComparisonRow key={id} c={model.comparisons.find((x) => x.id === id)!} onPin={onPin} />
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
          {shown === "links" &&
            groups.map((group) => (
              <section key={group.words} className="map-conns">
                <h3 className="map-panel__h">{group.words}</h3>
                {group.rows.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    className="map-conn"
                    data-tone={model.claims.get(r.other)?.topic_ids[0]}
                    data-hot={hot === r.key ? "" : undefined}
                    title="Select this claim on the map"
                    onClick={() => onSelect(r.other)}
                    onPointerEnter={() => onHot(r.key)}
                    onPointerLeave={() => onHot(null)}
                    onFocus={() => onHot(r.key)}
                    onBlur={() => onHot(null)}
                  >
                    <span className="map-conn__title">{model.claims.get(r.other)?.title}</span>
                    <span className="map-conn__says">{r.edge.reads_as ?? r.edge.why}</span>
                    {r.edge.basis && (
                      <span className="map-conn__basis" data-basis={r.edge.basis} title={r.edge.basis === "stated" ? "The author makes this link in the essay" : "The author does not make this link in so many words. It is this site’s reading of the argument."}>
                        {r.edge.basis === "stated" ? "Stated by the author" : "Our reading of the argument"}
                      </span>
                    )}
                  </button>
                ))}
              </section>
            ))}
          {shown === "others" && (
            <>
              <p className="map-panel__aside">Named people, in their own published work. Most wrote before the essay and are not replying to it.</p>
              {forIt.length > 0 && (
                <section className="map-conns">
                  <h3 className="map-panel__h">The case made for it</h3>
                  {voices(forIt)}
                </section>
              )}
              {againstIt.length > 0 && (
                <section className="map-conns">
                  <h3 className="map-panel__h">Objections and qualifications</h3>
                  {voices(againstIt)}
                </section>
              )}
            </>
          )}
        </div>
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
