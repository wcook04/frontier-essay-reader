// The same dated record in Compare, the sentence pane and the map. An event
// can precede its public announcement or be a plan for the future.
import { useEffect, useRef, type ReactNode } from "react";
import type { Comparison, ComparisonPair, EditionId } from "../api";
import { useCorpus } from "../corpus";
import { sentenceLabel } from "../sources/where";
import { Disclosure } from "./Disclosure";
import { OutGlyph } from "../read/glyphs";
import { href, navigate, useRoute } from "../router";
import { COMPARISON, daySaid, dayWords, host, passageUrl } from "../words";

/** What a company said on the question outside an essay that doesn't say it: one dated sentence, which opens its source. */
export function SaidElsewhere({ point, side: only }: { point: Pick<Comparison, "said_elsewhere">; side?: EditionId }) {
  return (["amodei", "openai"] as const).filter((side) => !only || side === only).map((side) => {
    const said = point.said_elsewhere?.[side];
    return said && <span key={side}>{" "}<a className="out" href={said.url} target="_blank" rel="noopener">{COMPARISON.said(daySaid(said.date), said.text)}<OutGlyph /></a></span>;
  });
}

function recordsFor(point: Comparison, pair?: string) {
  return pair ? point.elsewhere.filter((item) => item.pair_ids?.includes(pair)) : point.elsewhere;
}

export function ComparisonActions({ point, children, pair }: { point: Comparison; children: ReactNode; pair?: string }) {
  const count = new Set(recordsFor(point, pair).map((item) => item.event_id)).size;
  return (
    <span className="comparison-actions">
      {children}
      {count > 0 ? (
        <a className="textlink comparison-link" href={href({ view: "timeline", row: point.id, pair })}>{pair ? COMPARISON.linkedEvents(count) : COMPARISON.chronology(count)}</a>
      ) : pair && point.elsewhere.length > 0 && (
        <a className="textlink comparison-link" href={href({ view: "timeline", row: point.id })}>{COMPARISON.allEvents}</a>
      )}
    </span>
  );
}

/** An editorial thought experiment. The linked notes assess the individual
 * sentences, never the views of the other author or the hypothetical outcome. */
export function PairTest({ point, pair }: { point: Omit<Comparison, "answer">; pair: ComparisonPair }) {
  const corpus = useCorpus();
  const route = useRoute();
  const test = pair.test;
  const address = (route.view === "map" || route.view === "compare") && route.pair === pair.id ? route : undefined;
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = section.current;
    const panel = node?.closest(".map-panel");
    if (node && panel && address?.test && node.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom)
      node.scrollIntoView({ block: "start", behavior: "instant" });
  }, [address?.test, pair.id]);
  if (!test) return null;
  return (
    <Disclosure className="pair-test" ref={section} key={pair.id} label={test.question}
      open={address ? !!address.test : undefined}
      onToggle={address ? () => navigate({ ...address, test: !address.test }, { replace: true }) : undefined}>
      <p>{test.reason}</p>
      <ul className="outside">
        {(["amodei", "openai"] as const).map((side) => {
          const note = test.notes[side];
          const place = sentenceLabel(corpus.editions[side], note.sentence_id);
          return (
            <li key={side}>
              <span className="outside__who">{COMPARISON.noteOn(corpus.short(side), place)}</span>
              <a href={href({ view: "read", edition: side, sentence: note.sentence_id, pane: "sources",
                note: note.id, row: point.id, pair: pair.id })}>{note.heading}</a>
              <span className="outside__src">
                <a className="out" href={passageUrl(note.source_id, note.url, note.locator)} target="_blank" rel="noopener" title={note.source_title}>
                  {note.publisher || host(note.url)}<OutGlyph />
                </a>{" "}{note.locator}
              </span>
            </li>
          );
        })}
      </ul>
    </Disclosure>
  );
}

/** Dated sources outside the essays, behind one quiet row that opens. With a side, only that
 * author's company; with a pair, only what is cited for that link. */
export function OutsideEvidence({ point, side, pair }: { point: Comparison; side?: EditionId; pair?: string }) {
  const count = recordsFor(point, pair).filter((record) => !side || record.edition === side).length;
  if (!count) return null;
  const label = pair ? COMPARISON.linkedRecords(count) : side ? COMPARISON.outside(count) : COMPARISON.records(count);
  return (
    <Disclosure className="map-records" key={(pair ?? point.id) + (side ?? "")} label={label}>
      <OutsideList point={point} side={side} pair={pair} />
    </Disclosure>
  );
}

/** The same opener, under the name the map and the pane already use. */
export const Records = OutsideEvidence;

function recordDate(record: Comparison["elsewhere"][number]) {
  const { start, end, planned, source_date: dated, public: announced } = record;
  const when = dayWords(start) + (end && end !== start ? ` to ${dayWords(end)}` : "");
  // A later account of a disputed interval need not agree with its start date.
  if (dated && dated !== start && !planned && end && end !== start) return COMPARISON.dated(dayWords(dated));
  const event = planned ? `${COMPARISON.planned} ${when}` : when;
  if (dated && dated !== start && dated !== announced) return `${event}, ${COMPARISON.datedLater(dayWords(dated))}`;
  return announced && announced !== start ? `${event}, ${COMPARISON.public(dayWords(announced))}` : event;
}

/** Each entry: its date (which opens it on the timeline), one sentence, and the source with the place in it. */
function OutsideList({ point, side, pair }: { point: Comparison; side?: EditionId; pair?: string }) {
  const records = recordsFor(point, pair)
    .filter((record) => !side || record.edition === side)
    .sort((a, b) => a.start.localeCompare(b.start) || (a.source_date ?? "").localeCompare(b.source_date ?? ""));
  if (!records.length) return null;
  return (
    <ul className="outside">
      {records.map((each) => (
        <li key={each.event_id + ":" + (each.source_index ?? 0) + ":" + each.edition}>
          <a className="outside__date" href={href({ view: "timeline", event: each.event_id, row: point.id, pair, ref: (each.source_index ?? 0) + 1 })} title={COMPARISON.timeline}>
            {recordDate(each)}
          </a>
          <p>{each.text}</p>
          <span className="outside__src">
            <a className="out" href={passageUrl(each.source_id, each.url, each.locator)} target="_blank" rel="noopener" title={each.title}>
              {each.source_title || host(each.url)}<OutGlyph />
            </a>
            {each.locator && <>{" "}{each.locator}</>}
          </span>
        </li>
      ))}
    </ul>
  );
}
