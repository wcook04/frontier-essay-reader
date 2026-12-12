// The same dated record in Compare, the sentence pane and the map. An event
// can precede its public announcement or be a plan for the future.
import { useEffect, useRef, type ReactNode } from "react";
import type { Comparison, ComparisonPair, EditionId } from "../api";
import { useCorpus } from "../corpus";
import { sentenceLabel } from "../sources/where";
import { OutGlyph } from "../read/glyphs";
import { href, navigate, useRoute } from "../router";
import { COMPARISON, dayWords, host } from "../words";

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
export function PairTest({ point, pair }: { point: Comparison; pair: ComparisonPair }) {
  const corpus = useCorpus();
  const route = useRoute();
  const test = pair.test;
  const address = (route.view === "map" || route.view === "compare") && route.pair === pair.id ? route : undefined;
  const section = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const node = section.current;
    const panel = node?.closest(".map-panel");
    if (node && panel && address?.test && node.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom)
      node.scrollIntoView({ block: "start", behavior: "instant" });
  }, [address?.test, pair.id]);
  if (!test) return null;
  return (
    <details className="pair-test" ref={section} key={pair.id} open={!!address?.test}>
      <summary onClick={address ? (event) => {
        event.preventDefault();
        navigate({ ...address, test: !address.test }, { replace: true });
      } : undefined}>{test.question}</summary>
      <p>{test.reason}</p>
      <ul className="elsewhere">
        {(["amodei", "openai"] as const).map((side) => {
          const note = test.notes[side];
          const place = sentenceLabel(corpus.editions[side], note.sentence_id);
          return (
            <li key={side}>
              <span className="elsewhere__lead">{COMPARISON.noteOn(corpus.short(side), place)}</span>{" "}
              <a href={href({ view: "read", edition: side, sentence: note.sentence_id, pane: "sources",
                note: note.id, row: point.id, pair: pair.id })}>{note.heading}</a>{" "}
              <span className="pair-test__place">
                <a className="out" href={note.url} target="_blank" rel="noopener" title={note.source_title}>
                  {note.publisher || host(note.url)}<OutGlyph />
                </a>{" · "}{note.locator}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** A claim's own words stay above the site's supporting evidence. */
export function Records({ point, pair }: { point: Comparison; pair?: string }) {
  const count = recordsFor(point, pair).length;
  if (!count) return null;
  return (
    <details className="map-records" key={pair ?? point.id}>
      <summary>{pair ? COMPARISON.linkedRecords(count) : COMPARISON.records(count)}</summary>
      <OutsideEvidence point={point} pair={pair} />
    </details>
  );
}

function recordDate(record: Comparison["elsewhere"][number]) {
  const { start, end, planned, source_date: dated, public: announced } = record;
  const when = dayWords(start) + (end && end !== start ? ` – ${dayWords(end)}` : "");
  // A later account of a disputed interval need not agree with its start date.
  if (dated && dated !== start && !planned && end && end !== start) return COMPARISON.dated(dayWords(dated));
  const event = planned ? `${COMPARISON.planned} ${when}` : when;
  if (dated && dated !== start && dated !== announced) return `${event} · ${COMPARISON.dated(dayWords(dated))}`;
  return announced && announced !== start ? `${event} · ${COMPARISON.public(dayWords(announced))}` : event;
}

export function OutsideEvidence({ point, side, pair }: { point: Comparison; side?: EditionId; pair?: string }) {
  const records = recordsFor(point, pair)
    .filter((record) => !side || record.edition === side)
    .sort((a, b) => a.start.localeCompare(b.start) || (a.source_date ?? "").localeCompare(b.source_date ?? ""));
  if (!records.length) return null;
  return (
    <ul className="elsewhere">
      {records.map((each) => (
        <li key={each.event_id + ":" + (each.source_index ?? 0) + ":" + each.edition}>
          <a className="elsewhere__lead" href={href({ view: "timeline", event: each.event_id, row: point.id, pair, ref: (each.source_index ?? 0) + 1 })} title={COMPARISON.timeline}>
            {COMPARISON.record} · {recordDate(each)}
          </a>{" "}{each.text}{" "}
          <a className="out" href={each.url} target="_blank" rel="noopener" title={each.source_title ?? each.title}>
            {host(each.url)}{each.locator && ` · ${each.locator}`}<OutGlyph />
          </a>
        </li>
      ))}
    </ul>
  );
}
