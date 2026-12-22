// The panel over the right edge of the map. It opens only when there is something to show: a
// selected claim with the author's sentences behind it and its links in words, a comparison
// between the essays, or the list of points the essays are compared on.

import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { ComparisonActions, PairTest, Records } from "../compare/OutsideEvidence";
import { NoteRow } from "../read/Pane";
import type { Comparison, EditionId } from "../api";
import { useCorpus } from "../corpus";
import { Words } from "../read/Words";
import { href, navigate, useRoute } from "../router";
import { EVIDENCE, MAP_COMPARE, MAP_EVIDENCE, SEARCH, STANCE, RELATION, RELATION_ORDER, WORDING, dayWords } from "../words";
import type { ClaimEdge, Voice } from "../api";
import { StanceMark } from "../compare/StanceMark";
import { numberWord, placeLabels, sentenceLabel } from "../sources/where";
import { EDITIONS, edgeKey, type MapModel } from "./model";
import { usePhrases } from "./phrases";

/** What the panel shows of a claim: the author's sentences, its links to other claims, or what other people have published on it. */
export type PanelTab = "essay" | "links" | "others";

interface Props {
  model: MapModel;
  selected: string | null;
  comparison: string | null;
  pairId?: string;
  link?: ClaimEdge;
  meet: boolean;
  tab: PanelTab;
  noteOpen?: string;
  onTab(tab: PanelTab, note?: string): void;
  /** The link under the pointer, on the map or in the list here, by its key. */
  hot: string | null;
  onHot(key: string | null): void;
  /** One of the selected claim's links, pointed at on the map: the panel shows that link alone until the pointer leaves it. */
  pointed?: string | null;
  onSelect(id: string): void;
  onPin(id: string): void;
  onHoverRow(id: string | null): void;
  onClose(): void;
}

/** One of the author's sentences. `still` sets it as text to read, for a view that lasts only while the pointer is on the map. */
function Quote({ sentence, place, point, pair, still }: { sentence: string; place?: boolean; point?: string; pair?: string; still?: boolean }) {
  const corpus = useCorpus();
  const edition = corpus.editionOf(sentence);
  if (!edition) return null;
  const tone = corpus.editions[edition].marks.get(sentence)?.topic_ids[0];
  if (still) return (
    <li>
      {place && <span className="map-panel__place num">{sentenceLabel(corpus.editions[edition], sentence)}</span>}
      <div className="quote map-panel__quote" data-tone={tone}>
        <Words edition={corpus.editions[edition]} sentence={sentence} />
      </div>
    </li>
  );
  return (
    <li>
      {place && <span className="map-panel__place num">{sentenceLabel(corpus.editions[edition], sentence)}</span>}
      <button
        type="button"
        data-sentence={sentence}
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
      <span className="map-row__kind">{c.title}</span>
      <span className="map-row__stance">
        <StanceMark stance={c.stance} /> {STANCE[c.stance].label}
      </span>
    </button>
  );
}

export function Panel({ model, selected, comparison, pairId, link, meet, tab, noteOpen, onTab, hot, onHot, pointed, onSelect, onPin, onHoverRow, onClose }: Props) {
  const corpus = useCorpus();
  // The claim's panel keeps its place while a pointed-at link stands in for it: the link opens at
  // its top, and the claim comes back scrolled to where the reader left it.
  const claimPanel = useRef<HTMLElement>(null);
  const place = useRef(0);
  useLayoutEffect(() => {
    if (claimPanel.current) claimPanel.current.scrollTop = pointed ? 0 : place.current;
  }, [pointed]);
  const route = useRoute();
  const testing = route.view === "map" && route.test;
  const voiceOpen = route.view === "map" ? route.voice : undefined;
  const evidenceBody = useRef<HTMLDivElement>(null);
  // In the author's own sentences, the phrases that carry the claim are washed.
  const quotes = useRef<HTMLUListElement>(null);
  usePhrases(quotes, selected && tab === "essay" && !pointed ? model.claims.get(selected)?.wording?.phrases : undefined);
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
        <div className="map-ends">
          <a href={href({ view: "map", claim: link.from })}>{claims[0].title}</a>
          <span><span className="rel-line" data-rel={link.relation} data-ours={link.basis === "reconstructed" ? "" : undefined} />{RELATION[link.relation].outgoing}</span>
          <a href={href({ view: "map", claim: link.to })}>{claims[1].title}</a>
        </div>
        <p className="map-panel__text">{link.reads_as}{link.commentary && ` ${link.commentary}`}</p>
        <section className="map-panel__section">
          <h3 className="map-panel__h">{MAP_COMPARE.passages(who)}</h3>
          <ul className="map-panel__quotes">
            {passages.map((sid) => <Quote key={sid} sentence={sid} place />)}
          </ul>
        </section>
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
      </aside>
    );
  }

  const c = comparison ? model.comparisons.find((x) => x.id === comparison) : null;
  if (c) {
    const chosen = c.pairs?.find((p) => p.id === pairId);
    const pairs = model.pairs.get(c.id)?.filter((e) => !chosen || edgeKey(e) === chosen.id);
    return (
      <aside className="map-panel" aria-label={c.title}>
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
        <p className="map-panel__text"><strong>{MAP_COMPARE.reading}.</strong> {chosen ? chosen.reading : c.crux}</p>
        <ComparisonActions point={c} pair={chosen?.id}>
          <a className="comparison-link textlink" href={href({ view: "compare", row: c.id, pair: chosen?.id, test: testing })}>{MAP_COMPARE.open}</a>
          {chosen && <a className="comparison-link textlink" href={href({ view: "map", row: c.id })}>{MAP_COMPARE.allLines}</a>}
        </ComparisonActions>
        {/* The question about a pair belongs to Compare. An address that opens it here still does. */}
        {chosen && testing && <PairTest point={c} pair={chosen} />}
        <Records point={c} pair={chosen?.id} />
        {pairs && (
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
                      <span className="map-link__who">{corpus.short(member.edition)}</span>{member.title}
                    </button>;
                  })}
                  {!chosen && <>
                    <span className="map-conn__says">{pair.reads_as ?? pair.why}</span>
                    <a className="comparison-link textlink" href={href({ view: "compare", row: c.id, pair: key })}>
                      {MAP_COMPARE.comparePassages}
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
    // One link, pointed at on the map: the two claims with the link's words between them, the
    // link in a sentence, and the sentences behind it. Text to read, with nothing to press: it
    // goes when the pointer leaves the link.
    const aimed = pointed ? rows.find((r) => r.key === pointed) : undefined;
    if (aimed) {
      const e = aimed.edge;
      const other = model.claims.get(aimed.other)!;
      const who = corpus.short(claim.edition);
      const point = e.comparison_id ? model.comparisons.find((x) => x.id === e.comparison_id) : undefined;
      const chosen = point?.pairs?.find((p) => p.id === aimed.key);
      const passages = e.inferred_from ?? e.stated_in ?? [];
      return (
        <aside ref={claimPanel} className="map-panel map-panel--claim map-panel--pointed" aria-label={MAP_COMPARE.pointed}>
          <div className="map-panel__top">{close}</div>
          <h2 className="map-panel__title">{claim.title}</h2>
          {/* Keyed apart from the claim's own panel: an element carried over from one view to the other would move as it changed. */}
          <Fragment key="pointed">
          <p className="map-pointed__rel" data-compare={e.comparison_id}>
            <span className="rel-line" data-rel={e.comparison_id ? "comparison" : e.relation} data-ours={e.basis === "reconstructed" ? "" : undefined} />
            {point ? MAP_COMPARE.lineWords(point.stance, e.label ?? "") : aimed.words}
          </p>
          <div className="map-conn map-pointed__other" data-tone={other.topic_ids[0]} data-compare={e.comparison_id}>
            {point && <span className="map-link__who">{corpus.short(other.edition)}</span>}
            <span className="map-conn__title">{other.title}</span>
            <span className="map-conn__says">{other.text}</span>
          </div>
          <p className="map-panel__text">{chosen?.reading ?? e.reads_as ?? e.why}{!point && e.commentary && ` ${e.commentary}`}</p>
          {!point && <p className="map-conn__basis" data-basis={e.basis}>{MAP_COMPARE.basis[e.basis](who)}</p>}
          {point && (
            <section className="map-panel__section">
              <h3 className="map-panel__h">{MAP_COMPARE.comparedWith(corpus.short(other.edition))}</h3>
              <p className="map-pointed__point">{point.title}</p>
            </section>
          )}
          {point ? EDITIONS.map((each) => (
            <section key={each} className="map-panel__section">
              <h3 className="map-panel__h">{MAP_COMPARE.passages(corpus.short(each))}</h3>
              <ul className="map-panel__quotes">
                {(chosen ?? point).sides[each].map((s) => <Quote key={s} sentence={s} place still />)}
              </ul>
            </section>
          )) : passages.length > 0 && (
            <section className="map-panel__section">
              <h3 className="map-panel__h">{MAP_COMPARE.passages(who)}</h3>
              <ul className="map-panel__quotes">
                {passages.map((sid) => <Quote key={sid} sentence={sid} place still />)}
              </ul>
            </section>
          )}
          </Fragment>
        </aside>
      );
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
              <a href={href({ view: "sources", source: voice.catalog_id, voice: voice.id })} aria-label={EVIDENCE.openOf(voice.source_title ?? "")}>{EVIDENCE.open}</a>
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
      <aside ref={claimPanel} className="map-panel map-panel--claim" aria-label="Selected claim" onScroll={(event) => (place.current = event.currentTarget.scrollTop)}>
        <div className="map-panel__top">{close}</div>
        <h2 className="map-panel__title">{claim.title}</h2>
        <Fragment key="claim">
        <p className="map-panel__topics">
          {claim.topic_ids.map((t) => (
            <span key={t} className="topic" data-tone={t}>
              <span className="topic__dot" />
              {corpus.topic(t).label}
            </span>
          ))}
        </p>
        <p className="map-panel__text">{claim.text}</p>
        {claim.wording && (
          <p className="map-panel__whose">
            {WORDING[claim.wording.grade](corpus.short(claim.edition))}
          </p>
        )}
        {claim.wording?.note && <p className="map-panel__whose"><strong>{WORDING.comment}.</strong> {claim.wording.note}</p>}
        <div
          className="map-tabs"
          role="tablist"
          aria-label="About this claim"
          onKeyDown={(event) => {
            const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            event.stopPropagation();
            const next = (tabs.findIndex((each) => each.id === shown) + step + tabs.length) % tabs.length;
            onTab(tabs[next].id);
            event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus({ preventScroll: true });
          }}
        >
          {tabs.map((each) => (
            <button key={each.id} type="button" role="tab" id={`claim-tab-${each.id}`} aria-controls="claim-body" tabIndex={shown === each.id ? 0 : -1} className="map-tabs__tab" aria-selected={shown === each.id} onClick={() => onTab(each.id)}>
              {each.label}
              <span className="count num">{each.count}</span>
            </button>
          ))}
        </div>
        <div className="map-panel__body" key={shown} ref={evidenceBody} role="tabpanel" id="claim-body" aria-labelledby={`claim-tab-${shown}`}>
          {shown === "essay" && (
            <>
              <ul className="map-panel__quotes" ref={quotes}>
                {claim.sentence_ids.map((s) => (
                  <Quote key={s} sentence={s} place />
                ))}
              </ul>
              {claim.comparisons.length > 0 && (
                <section className="map-panel__sub">
                  <h3 className="map-panel__h">{MAP_COMPARE.comparedWith(corpus.short(corpus.other(claim.edition)))}</h3>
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
                        {MAP_COMPARE.comparePassages}
                      </a>
                    )}
                    {!r.edge.comparison_id && <a className="textlink map-conn__read" data-link={r.key}
                      href={href({ view: "map", claim: claim.id, panel: "links", link: r.other })}>
                      {MAP_COMPARE.link}
                    </a>}
                    <span className="map-conn__basis" data-basis={r.edge.basis}>
                      {r.edge.basis === "stated" ? MAP_EVIDENCE.stated : MAP_EVIDENCE.reading}
                      {(r.edge.inferred_from ?? r.edge.stated_in)?.map((sid, i) => {
                        const block = edition.blocks.get(edition.marks.get(sid)!.block)!;
                        const position = block.sentence_ids.indexOf(sid) + 1;
                        return (
                          <span key={sid}>
                            {i === 0 ? " in " : ", "}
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
        <p className="map-panel__note">{MAP_EVIDENCE.credit}</p>
        </Fragment>
      </aside>
    );
  }

  if (!meet) return null;
  return (
    <aside className="map-panel map-panel--list" aria-label={MAP_COMPARE.between}>
      <div className="map-panel__top">{close}</div>
      <p className="map-panel__text">
        {MAP_COMPARE.betweenLead(numberWord(model.comparisons.length).replace(/^./, (c) => c.toUpperCase()))}
      </p>
      <div className="map-rows">
        {model.comparisons.map((c) => (
          <ComparisonRow key={c.id} c={c} onPin={onPin} onHoverRow={onHoverRow} />
        ))}
      </div>
    </aside>
  );
}
