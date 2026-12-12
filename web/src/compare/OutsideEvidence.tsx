// The same dated record in Compare, the sentence pane and the map. An event
// can precede its public announcement or be a plan for the future.
import type { ReactNode } from "react";
import type { Comparison, EditionId } from "../api";
import { OutGlyph } from "../read/glyphs";
import { href } from "../router";
import { COMPARISON, dayWords, host } from "../words";

export function ComparisonActions({ point, children, focused }: { point: Comparison; children: ReactNode; focused?: boolean }) {
  const count = new Set(point.elsewhere.map((item) => item.event_id)).size;
  return (
    <span className="comparison-actions">
      {children}
      {count > 0 && (
        <a className="textlink comparison-link" href={href({ view: "timeline", row: point.id })}>{focused ? COMPARISON.allEvents : COMPARISON.chronology(count)}</a>
      )}
    </span>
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

export function OutsideEvidence({ point, side }: { point: Comparison; side?: EditionId }) {
  const records = point.elsewhere
    .filter((record) => !side || record.edition === side)
    .sort((a, b) => a.start.localeCompare(b.start) || (a.source_date ?? "").localeCompare(b.source_date ?? ""));
  if (!records.length) return null;
  return (
    <ul className="elsewhere">
      {records.map((each) => (
        <li key={each.event_id + ":" + (each.source_index ?? 0) + ":" + each.edition}>
          <a className="elsewhere__lead" href={href({ view: "timeline", event: each.event_id, row: point.id, ref: (each.source_index ?? 0) + 1 })} title={COMPARISON.timeline}>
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
