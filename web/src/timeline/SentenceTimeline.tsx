// The pane's Timeline tab: the dated events the research ties to the sentence in hand, newest
// first under year headings, with the essay's own publication marked in its place so the reader
// sees what came before it and what is planned for after.

import { useEffect, useMemo, useRef, useState } from "react";
import type { DatedEvent, Edition } from "../api";
import { useTimeline } from "../corpus";
import { href } from "../router";
import { dayKey, dayShort, TIMELINE } from "../words";
import { EventRow, SentenceReading } from "./EventRow";
import "./timeline.css";

type Item = { essay: true; day: string } | { essay?: false; event: DatedEvent };

export function SentenceTimeline({ edition, sentence, selected }: { selected?: string; edition: Edition; sentence: string }) {
  const doc = useTimeline();
  const { direct, context } = useMemo(() => {
    const direct: string[] = [], context: string[] = [];
    for (const event of doc?.events ?? []) {
      if (event.sentences.includes(sentence)) direct.push(event.id);
      if (event.context.includes(sentence)) context.push(event.id);
    }
    return { direct, context };
  }, [doc, sentence]);
  // With three events or fewer there is room to show each in full, so they start open.
  const [open, setOpen] = useState<Set<string>>(new Set());
  // Preserve the exact event on a return from the wider topic timeline. Only
  // the requested background event joins the usual list of direct evidence.
  const [expanded, setExpanded] = useState<string>();
  const showAll = expanded === sentence;
  const related = selected && context.includes(selected) ? selected : undefined;
  const target = selected && direct.includes(selected) ? selected : related;
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setOpen(new Set(target ? [target] : direct.length <= 3 ? direct : []));
  }, [target, direct]);
  const pending = useRef<string | undefined>(undefined);
  useEffect(() => { pending.current = target; setExpanded(undefined); }, [target, sentence]);
  useEffect(() => {
    const id = pending.current;
    if (!id || !open.has(id)) return;
    const event = view.current?.querySelector<HTMLElement>("#" + CSS.escape("timeline-" + id) + "[data-open]");
    const body = event?.closest<HTMLElement>(".pane__body");
    if (event && body) {
      if (id !== target) event.querySelector<HTMLButtonElement>(".ev__head")?.focus({ preventScroll: true });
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
    const ids = new Set(direct);
    if (related) ids.add(related);
    if (showAll) for (const id of context) ids.add(id);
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
  }, [doc, direct, edition, related, showAll, context]);

  if (!doc) return <div className="view" aria-busy="true" />;
  const loose = context.length - (related ? 1 : 0);
  return (
    <div className="view stl" ref={view}>
      <SentenceReading doc={doc} sentence={sentence} events={doc.events} onJump={(id) => {
        pending.current = id;
        setOpen((was) => new Set(was).add(id));
      }} />
      {loose > 0 && (
        <button className="textlink stl__related" type="button" aria-expanded={showAll}
          onClick={() => setExpanded(showAll ? undefined : sentence)}>
          {showAll ? TIMELINE.hideRelated : TIMELINE.includeRelated(loose)}
        </button>
      )}
      {years.map(([year, items]) => (
        <section key={year} className="stl__year" aria-label={year}>
          <h3 className="stl__y num">{year}</h3>
          <div className="stl__rows">
            {items.map((item) =>
              item.essay ? (
                <p key="essay" className="stl__essay">
                  <span className="stl__when num">{dayShort(item.day, false)}</span>
                  <span>{TIMELINE.thisEssay}</span>
                </p>
              ) : (
                <EventRow id={"timeline-" + item.event.id} key={item.event.id} event={item.event} sentence={sentence} contextual={context.includes(item.event.id)} underYear open={open.has(item.event.id)} onOpen={() => toggle(item.event.id)}>
                  <p className="ev__more">
                    {context.includes(item.event.id)
                      ? <a href={href({ view: "timeline", event: item.event.id, sentence })}>{TIMELINE.backToSubject}</a>
                      : <a href={href({ view: "timeline", event: item.event.id })}>{TIMELINE.amongAll}</a>}
                  </p>
                </EventRow>
              ),
            )}
          </div>
        </section>
      ))}
      <p className="view__foot">
        <a href={href({ view: "timeline", sentence })}>{TIMELINE.seeSubject}</a>
      </p>
    </div>
  );
}
