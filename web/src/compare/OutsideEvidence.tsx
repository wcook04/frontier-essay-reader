// The same dated record in Compare, the sentence pane and the map. An event
// can precede its public announcement or be a plan for the future.
import type { Comparison, EditionId } from "../api";
import { OutGlyph } from "../read/glyphs";
import { href } from "../router";
import { COMPARISON, dayWords, host } from "../words";

export function OutsideEvidence({ point, side }: { point: Comparison; side?: EditionId }) {
  const records = point.elsewhere
    .filter((record) => !side || record.edition === side)
    .sort((a, b) => a.start.localeCompare(b.start));
  if (!records.length) return null;
  return (
    <ul className="elsewhere">
      {records.map((each) => (
        <li key={each.event_id + each.url}>
          <a className="elsewhere__lead" href={href({ view: "timeline", event: each.event_id })} title={COMPARISON.timeline}>
            {COMPARISON.record} · {each.planned && COMPARISON.planned + " "}{dayWords(each.start)}
            {each.public && each.public !== each.start && " · " + COMPARISON.public(dayWords(each.public))}
          </a>{" "}{each.text}{" "}
          <a className="out" href={each.url} target="_blank" rel="noopener" title={each.source_title ?? each.title}>
            {host(each.url)}{each.locator && ` · ${each.locator}`}<OutGlyph />
          </a>
        </li>
      ))}
    </ul>
  );
}
