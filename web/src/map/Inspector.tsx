// The panel over the right edge of the map. It opens only when there is something to show: a
// selected claim with the author's sentences behind it and its links in words, a comparison
// between the essays, or the list of places where the essays meet.

import { Fragment, useEffect, useRef } from "react";
import { ComparisonActions, PairTest, Records } from "../compare/OutsideEvidence";
import { NoteRow } from "../read/Pane";
import type { Comparison, EditionId } from "../api";
import { useCorpus } from "../corpus";
import { Words } from "../read/Words";
import { href, navigate, useRoute } from "../router";
import { EVIDENCE, MAP_COMPARE, MAP_EVIDENCE, SEARCH, STANCE, RELATION, RELATION_ORDER, dayWords } from "../words";
import type { ClaimEdge, Voice } from "../api";
import { StanceMark } from "../compare/StanceMark";
import { numberWord, placeLabels, sentenceLabel } from "../sources/where";
import { edgeKey, type MapModel } from "./model";

/** What the panel shows of a claim: the author's sentences, its links to other claims, or what other people have published on it. */
export type PanelTab = "essay" | "links" | "others";

interface Props {
  model: MapModel;
  selected: string | null;
  comparison: string | null;
  pairId?: string;
  link?: ClaimEdge;
  context?: boolean;
  meet: boolean;
  tab: PanelTab;
  noteOpen?: string;
  onTab(tab: PanelTab, note?: string): void;
  /** The link under the pointer, on the map or in the list here, by its key. */
  hot: string | null;
  onHot(key: string | null): void;
  onSelect(id: string): void;
  onPin(id: string): void;
  onHoverRow(id: string | null): void;
  onClose(): void;
}

function Quote({ sentence, place, point, pair }: { sentence: string; place?: boolean; point?: string; pair?: string }) {
  const corpus = useCorpus();
  const edition = corpus.editionOf(sentence);
  if (!edition) return null;
  const tone = corpus.editions[edition].marks.get(sentence)?.topic_ids[0];
  return (
    <li>
      {place && <span className="map-panel__place num">{sentenceLabel(corpus.editions[edition], sentence)}</span>}
      <button
        type="button"
        className="quote map-panel__quote"
        data-tone={tone}
        title={`Open this sentence in ${corpus.short(edition)}’s essay`}
        onClick={() => navigate({ view: "read", edition, sentence, pane: point ? "compare" : "notes", row: point, pair })}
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

export function Panel({ model, selected, comparison, pairId, link, context, meet, tab, noteOpen, onTab, hot, onHot, onSelect, onPin, onHoverRow, onClose }: Props) {
  const corpus = useCorpus();
  const route = useRoute();
  const testing = route.view === "map" && route.test;
  const voiceOpen = route.view === "map" ? route.voice : undefined;
  const evidenceBody = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = evidenceBody.current;
    const citation = body?.querySelector<HTMLElement>(".snote[data-open], .map-voice[data-open]");
    const row = citation ?? body?.querySelector<HTMLElement>(".map-reading");
    if (!row) return;
    const panel = row.closest(".map-panel");
    const top = panel?.querySelector(".map-tabs")?.getBoundingClientRect().bottom;
    if (!panel) return;
    // A keyboard reader following a number should land at the cited
    // argument, then return to that number in the reading.
    if (citation && document.activeElement?.closest(".map-reading"))
      (citation.querySelector("button") ?? citation).focus({ preventScroll: true });
    const box = row.getBoundingClientRect();
    if (box.top < (top ?? panel.getBoundingClientRect().top) || box.bottom > panel.getBoundingClientRect().bottom)
      row.scrollIntoView({ block: "start", behavior: "instant" });
  }, [noteOpen, voiceOpen, tab, link]);
  const close = (
    <button type="button" className="control control--plain map-panel__close" onClick={onClose} title="Close (Escape)">
      Close
    </button>
  );

  if (link && selected) {
    const claims = [model.claims.get(link.from)!, model.claims.get(link.to)!];
    const who = corpus.short(claims[0].edition);
    const edition = corpus.editions[claims[0].edition];
    const passages = link.inferred_from ?? link.stated_in;
    const note = claims.flatMap((entry) => entry.evidence ?? []).find((n) => n.id === link.note_id);
    const back = href({ view: "map", claim: selected, panel: "links" });
    return (
      <aside className="map-panel map-panel--link" aria-label={SEARCH.link}>
        <div className="map-panel__top">
          <a className="control control--plain map-panel__close" href={back} title={MAP_COMPARE.links}>{MAP_COMPARE.return}</a>
        </div>
        <h2 className="map-panel__h" data-basis={link.basis}>
          {link.basis === "stated" ? MAP_COMPARE.statedBy(who) : MAP_COMPARE.readingOf(who)}
        </h2>
        <p className="map-panel__text">{link.reads_as}</p>
        <p className="map-panel__text"><strong>{MAP_COMPARE.why}.</strong> {link.commentary}</p>
        <div ref={evidenceBody}>
          {note && <section className="map-panel__section">
            <h3 className="map-panel__h">{MAP_COMPARE.noteFor(sentenceLabel(edition, note.sentence_id))}</h3>
            <NoteRow note={note} open={noteOpen === note.id}
              passage={{
                label: MAP_EVIDENCE.passage(who, sentenceLabel(edition, note.sentence_id)),
                href: href({ view: "read", edition: edition.info.id, sentence: note.sentence_id, pane: "sources", note: note.id }),
              }}
              onOpen={() => onTab("links", noteOpen === note.id ? undefined : note.id)} />
          </section>}
        </div>
        <section className="map-panel__section">
          <h3 className="map-panel__h">{MAP_COMPARE.passages(who)}</h3>
          <ul className="map-panel__quotes">
            {passages.map((sid) => <Quote key={sid} sentence={sid} place />)}
          </ul>
        </section>
      </aside>
    );
  }

  const c = comparison ? model.comparisons.find((x) => x.id === comparison) : null;
  if (c) {
    const chosen = c.pairs?.find((p) => p.id === pairId);
    const pairs = model.pairs.get(c.id)?.filter((e) => !chosen || edgeKey(e) === chosen.id);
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
        <p className="map-panel__text">{chosen ? <><strong>{MAP_COMPARE.reading}.</strong> {chosen.reading}</> : c.crux}</p>
        <ComparisonActions point={c} pair={chosen?.id}>
          <a className="comparison-link textlink" href={href({ view: "compare", row: c.id, pair: chosen?.id, test: testing })}>{MAP_COMPARE.open}</a>
          {chosen && <a className="comparison-link textlink" href={href({ view: "map", row: c.id, pair: chosen.id, context: !context, test: testing })}>
            {context ? MAP_COMPARE.isolate : MAP_COMPARE.context}
          </a>}
          {chosen && <a className="comparison-link textlink" href={href({ view: "map", row: c.id })}>{MAP_COMPARE.allLines}</a>}
        </ComparisonActions>
        {chosen && <PairTest point={c} pair={chosen} />}
        <Records point={c} pair={chosen?.id} />
        {pairs && (!chosen || context) && (
          <section className="map-conns">
            <h3 className="map-panel__h">{MAP_COMPARE.pairs}</h3>
            {pairs.map((pair) => {
              const key = edgeKey(pair);
              return (
                <div className="map-conn" key={key} data-compare={c.id} data-hot={hot === key ? "" : undefined}
                  onPointerEnter={() => onHot(key)} onPointerLeave={() => onHot(null)}
                  onFocus={() => onHot(key)} onBlur={() => onHot(null)}>
                  {[pair.from, pair.to].map((id) => {
                    const member = model.claims.get(id)!;
                    return <button type="button" key={id} className="map-link__claim" onClick={() => onSelect(id)}>
                      {corpus.short(member.edition)} · {member.title}
                    </button>;
                  })}
                  {!chosen && <>
                    <span className="map-conn__says">{pair.reads_as ?? pair.why}</span>
                    <a className="comparison-link textlink" href={href({ view: "compare", row: c.id, pair: key })}>
                      {MAP_COMPARE.pair} · {pair.label}
                    </a>
                  </>}
                </div>
              );
            })}
          </section>
        )}
        {(["amodei", "openai"] as EditionId[]).map((e) => {
          return (
            <section key={e} className="map-panel__section">
              <h3 className="map-panel__h">{corpus.short(e)}’s essay</h3>
              <ul className="map-panel__quotes">
                {(chosen ?? c).sides[e].map((s) => (
                  <Quote key={s} sentence={s} point={c.id} pair={chosen?.id} />
                ))}
              </ul>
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
      if (e.comparison_id) {
        const other = e.from === claim.id ? e.to : e.from;
        rows.push({ key: edgeKey(e), words: MAP_COMPARE.with(corpus.short(model.claims.get(other)!.edition)), other, edge: e, order: -1 });
      } else if (e.relation === "complements") rows.push({ key: edgeKey(e), words: RELATION.complements.name, other: e.from === claim.id ? e.to : e.from, edge: e, order: 99 });
      else if (e.to === claim.id) rows.push({ key: edgeKey(e), words: RELATION[e.relation].incoming, other: e.from, edge: e, order: RELATION_ORDER.indexOf(e.relation) });
      else rows.push({ key: edgeKey(e), words: RELATION[e.relation].outgoing, other: e.to, edge: e, order: 10 + RELATION_ORDER.indexOf(e.relation) });
    }
    rows.sort((a, b) => a.order - b.order);
    const groups: { words: string; rows: typeof rows }[] = [];
    for (const row of rows) {
      if (groups[groups.length - 1]?.words !== row.words) groups.push({ words: row.words, rows: [] });
      groups[groups.length - 1].rows.push(row);
    }
    const reading = href({ view: "map", claim: claim.id, panel: "evidence" });
    const back = <a className="map-reading__back" href={reading} onClick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      evidenceBody.current?.querySelector<HTMLAnchorElement>(".map-reading a[aria-current]")?.focus({ preventScroll: true });
    }}>{MAP_EVIDENCE.return}</a>;
    const voices = (list: Voice[]) => (
      <ul className="map-voices">
        {list.map((voice) => (
          <li key={voice.id} className="map-voice" tabIndex={-1} data-open={voiceOpen === voice.id ? "" : undefined}>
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
              {voice.clips?.map((clip) => (
                <a key={clip.url} className="out" href={clip.url} target="_blank" rel="noopener">{MAP_EVIDENCE.play(clip.locator)}</a>
              )) ?? <span>{voice.locator}</span>}
              <a href={href({ view: "sources", source: voice.catalog_id, voice: voice.id })}>{EVIDENCE.open}</a>
            </p>
            {voiceOpen === voice.id && claim.assessment && back}
          </li>
        ))}
      </ul>
    );
    const evidence = claim.evidence ?? [];
    const edition = corpus.editions[claim.edition];
    const forIt = claim.case_for ?? [];
    const againstIt = claim.case_against ?? [];
    const references = new Map([
      ...evidence.map((n) => [n.id, n.heading] as const),
      ...forIt.map((v) => [v.id, MAP_EVIDENCE.title(MAP_EVIDENCE.sides.for, v.who)] as const),
      ...againstIt.map((v) => [v.id, MAP_EVIDENCE.title(MAP_EVIDENCE.sides.against, v.who)] as const),
    ]);
    let number = 0;
    // One thing at a time: the author's own sentences, the claim's links, or what other people
    // have published. A tab with nothing to show is left out, and the tab stays from claim to claim.
    const tabs = (
      [
        { id: "essay", label: "In the essay", count: claim.sentence_ids.length },
        { id: "links", label: "Links", count: rows.length },
        { id: "others", label: evidence.length ? MAP_EVIDENCE.tab : MAP_EVIDENCE.other, count: evidence.length + forIt.length + againstIt.length },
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
        <div className="map-panel__body" key={shown} ref={evidenceBody} role="tabpanel">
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
                  <div
                    key={r.key}
                    className="map-conn"
                    data-compare={r.edge.comparison_id}
                    data-tone={model.claims.get(r.other)?.topic_ids[0]}
                    data-hot={hot === r.key ? "" : undefined}
                    onPointerEnter={() => onHot(r.key)}
                    onPointerLeave={() => onHot(null)}
                    onFocus={() => onHot(r.key)}
                    onBlur={() => onHot(null)}
                  >
                    <button type="button" className="map-conn__target" onClick={() => onSelect(r.other)}>
                      <span className="map-conn__title">{model.claims.get(r.other)?.title}</span>
                      <span className="map-conn__says">{r.edge.reads_as ?? r.edge.why}</span>
                    </button>
                    {r.edge.comparison_id && (
                      <a className="comparison-link textlink" href={href({ view: "compare", row: r.edge.comparison_id, pair: r.key })}>
                        {MAP_COMPARE.label} · {model.comparisons.find((c) => c.id === r.edge.comparison_id)?.title}
                      </a>
                    )}
                    {r.edge.note_id && <a className="textlink map-conn__read" data-link={r.key}
                      href={href({ view: "map", claim: claim.id, panel: "links", link: r.other })}>
                      {MAP_COMPARE.link} · {r.edge.label}
                    </a>}
                    <span className="map-conn__basis" data-basis={r.edge.basis}>
                      {r.edge.basis === "stated" ? MAP_EVIDENCE.stated : MAP_EVIDENCE.reading}
                      {(r.edge.inferred_from ?? r.edge.stated_in)?.map((sid) => {
                        const block = edition.blocks.get(edition.marks.get(sid)!.block)!;
                        const position = block.sentence_ids.indexOf(sid) + 1;
                        return (
                          <span key={sid}>
                            {" · "}
                            <a className="textlink" href={href({ view: "read", edition: claim.edition, sentence: sid, pane: "notes" })}
                              title={edition.text(sid)} aria-label={MAP_EVIDENCE.open + " — " + edition.text(sid)}>
                              {placeLabels(edition).get(sid)}{block.sentence_ids.length > 1 && "." + position}
                            </a>
                          </span>
                        );
                      })}
                    </span>
                  </div>
                ))}
              </section>
            ))}
          {shown === "others" && (
            <>
              {claim.assessment && (
                <section className="map-conns map-reading">
                  <h3 className="map-panel__h">{MAP_EVIDENCE.assessment}</h3>
                  <p className="map-panel__text">
                    {claim.assessment.map(({ text, note, voice }, i) => {
                      const target = note ?? voice;
                      const label = target && MAP_EVIDENCE.citation(++number, references.get(target)!);
                      return <span key={i}>
                        {i > 0 && " "}{text}
                        {target && <sup className="cite-n">
                          <a title={label} aria-label={label} aria-current={target === (voiceOpen ?? noteOpen) ? "location" : undefined}
                            href={href({ view: "map", claim: claim.id, panel: "evidence", note, voice })}>{number}</a>
                        </sup>}
                      </span>;
                    })}
                  </p>
                </section>
              )}
              {evidence.length > 0 && (
                <section className="map-conns">
                  <h3 className="map-panel__h">{MAP_EVIDENCE.notes}</h3>
                  {evidence.map((note) => (
                    <Fragment key={note.id}>
                      <NoteRow note={note} open={noteOpen === note.id}
                        passage={{
                          label: MAP_EVIDENCE.passage(corpus.short(claim.edition), sentenceLabel(edition, note.sentence_id)),
                          href: href({ view: "read", edition: claim.edition, sentence: note.sentence_id, pane: "sources", note: note.id }),
                        }}
                        onOpen={() => onTab("others", noteOpen === note.id ? undefined : note.id)} />
                      {claim.assessment && noteOpen === note.id && back}
                    </Fragment>
                  ))}
                </section>
              )}
              {forIt.length + againstIt.length > 0 && (
                <p className="map-panel__aside">{MAP_EVIDENCE.voices}</p>
              )}
              {forIt.length > 0 && (
                <section className="map-conns">
                  <h3 className="map-panel__h">{MAP_EVIDENCE.sides.for}</h3>
                  {voices(forIt)}
                </section>
              )}
              {againstIt.length > 0 && (
                <section className="map-conns">
                  <h3 className="map-panel__h">{MAP_EVIDENCE.sides.against}</h3>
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
