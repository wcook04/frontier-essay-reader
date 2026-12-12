// The pane's Timeline tab: the dated events the research ties to the sentence in hand, newest
// first under year headings, with the essay's own publication marked in its place so the reader
// sees what came before it and what is planned for after.

import { useEffect, useMemo, useRef, useState } from "react";
import type { DatedEvent, Edition, Statement } from "../api";
import { useTimeline } from "../corpus";
import { href } from "../router";
import { dayKey, dayShort, TIMELINE } from "../words";
import { EventRow } from "./EventRow";
import "./timeline.css";

type Item = { essay: true; day: string } | { essay?: false; event: DatedEvent };

export function SentenceTimeline({ edition, statement, selected }: { selected?: string; edition: Edition; statement: Pick<Statement, "id" | "events"> }) {
  const doc = useTimeline();
  // With three events or fewer there is room to show each in full, so they start open.
  const [open, setOpen] = useState<Set<string>>(new Set());
  // Preserve the exact event on a return from the wider topic timeline. Only
  // the requested background event joins the usual list of direct evidence.
  const related = selected && statement.events.context.includes(selected) ? selected : undefined;
  const target = selected && statement.events.direct.includes(selected) ? selected : related;
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setOpen(new Set(target ? [target] : statement.events.direct.length <= 3 ? statement.events.direct : []));
  }, [target, statement]);
  const pending = useRef<string | undefined>(undefined);
  useEffect(() => { pending.current = target; }, [target, statement]);
  useEffect(() => {
    if (!target || pending.current !== target || !open.has(target)) return;
    const event = view.current?.querySelector<HTMLElement>("#" + CSS.escape("timeline-" + target) + "[data-open]");
    const body = event?.closest<HTMLElement>(".pane__body");
    if (event && body) {
      body.scrollTop += event.getBoundingClientRect().top - body.getBoundingClientRect().top;
      pending.current = undefined;
    }
  }, [target, doc, open]);
  const toggle = (id: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const years = useMemo(() => {
    if (!doc) return [];
    const ids = new Set(statement.events.direct);
    if (related) ids.add(related);
    const items: Item[] = doc.events.filter((event) => ids.has(event.id)).map((event) => ({ event }));
    const day = doc.essays[edition.info.id];
    const at = items.findIndex((item) => !item.essay && dayKey(item.event.start) > dayKey(day));
    items.splice(at < 0 ? items.length : at, 0, { essay: true, day });
    const out = new Map<string, Item[]>();
    for (const item of items.reverse()) {
      const year = (item.essay ? item.day : item.event.start).slice(0, 4);
      out.set(year, [...(out.get(year) ?? []), item]);
    }
    return [...out];
  }, [doc, statement, edition, related]);

  if (!doc) return <div className="view" aria-busy="true" />;
  const loose = statement.events.context.length - (related ? 1 : 0);
  return (
    <div className="view stl" ref={view}>
      {years.map(([year, items]) => (
        <section key={year} className="stl__year" aria-label={year}>
          <h3 className="stl__y num">{year}</h3>
          <div className="stl__rows">
            {items.map((item) =>
              item.essay ? (
                <p key="essay" className="stl__essay">
                  <span className="stl__when num">{dayShort(item.day, false)}</span>
                  <span>This essay is published</span>
                </p>
              ) : (
                <EventRow id={"timeline-" + item.event.id} key={item.event.id} event={item.event} sentence={statement.id} contextual={item.event.id === related} underYear open={open.has(item.event.id)} onOpen={() => toggle(item.event.id)}>
                  <p className="ev__more">
                    {item.event.id === related
                      ? <a href={href({ view: "timeline", event: related, sentence: statement.id })}>{TIMELINE.backToSubject}</a>
                      : <a href={href({ view: "timeline", event: item.event.id })}>{TIMELINE.amongAll}</a>}
                  </p>
                </EventRow>
              ),
            )}
          </div>
        </section>
      ))}
      {loose > 0 && (
        <p className="view__foot">
          {loose === 1 ? "One more event is" : `${loose} more events are`} on the same subject without being tied to this sentence.{" "}
          <a href={href({ view: "timeline", sentence: statement.id })}>See them on the timeline</a>
        </p>
      )}
    </div>
  );
}
