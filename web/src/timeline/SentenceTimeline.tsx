// The pane's Timeline tab: the dated events the research ties to the sentence in hand, newest
// first under year headings, with the essay's own publication marked in its place so the reader
// sees what came before it and what is planned for after.

import { useEffect, useMemo, useRef, useState } from "react";
import type { DatedEvent, Edition, Statement } from "../api";
import { useTimeline } from "../corpus";
import { href } from "../router";
import { dayKey, dayShort } from "../words";
import { EventRow } from "./EventRow";
import "./timeline.css";

type Item = { essay: true; day: string } | { essay?: false; event: DatedEvent };

export function SentenceTimeline({ edition, statement, selected }: { selected?: string; edition: Edition; statement: Statement }) {
  const doc = useTimeline();
  // With three events or fewer there is room to show each in full, so they start open.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const target = selected && statement.events.direct.includes(selected) ? selected : undefined;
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
    const byId = new Map(doc.events.map((event) => [event.id, event]));
    const items: Item[] = statement.events.direct.flatMap((id) => {
      const event = byId.get(id);
      return event ? [{ event }] : [];
    });
    const day = doc.essays[edition.info.id];
    const at = items.findIndex((item) => !item.essay && dayKey(item.event.start) > dayKey(day));
    items.splice(at < 0 ? items.length : at, 0, { essay: true, day });
    const out = new Map<string, Item[]>();
    for (const item of items.reverse()) {
      const year = (item.essay ? item.day : item.event.start).slice(0, 4);
      out.set(year, [...(out.get(year) ?? []), item]);
    }
    return [...out];
  }, [doc, statement, edition]);

  if (!doc) return <div className="view" aria-busy="true" />;
  const loose = statement.events.context.length;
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
                <EventRow id={"timeline-" + item.event.id} key={item.event.id} event={item.event} underYear open={open.has(item.event.id)} onOpen={() => toggle(item.event.id)}>
                  <p className="ev__more">
                    <a href={href({ view: "timeline", event: item.event.id })}>See it among all the events</a>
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
