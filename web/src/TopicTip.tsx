// The card for a topic under the pointer or the keyboard focus: what the topic is about, in one
// sentence, and how many sentences of each essay are on it. One card for the whole site, after the
// definition card (glossary/TermTip.tsx): wherever a topic's name is shown with its colour, the
// card says what that colour stands for. Beside the contents column it opens to the right of the
// list, so the list stays readable; elsewhere it opens above the name.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { EditionId } from "./api";
import { useCorpus } from "./corpus";

const EDGE = 8;
const GAP = 8;
// The map's topic strip is left out: pointing at a topic there lights its claims, and a card would cover them.
const NAMED = "[data-topic-tip], .topic[data-tone]:not(.map-topics__topic), .cmp__topic[data-tone]";

export function TopicTip() {
  const corpus = useCorpus();
  const [at, setAt] = useState<{ id: string; el: HTMLElement; does: string } | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef(0);

  // The sentences of each essay that are on each topic.
  const counts = useMemo(() => {
    const tally = new Map<string, Record<EditionId, number>>();
    for (const essay of ["amodei", "openai"] as const)
      for (const row of corpus.editions[essay].marks.values())
        for (const topic of row.topic_ids) {
          if (!tally.has(topic)) tally.set(topic, { amodei: 0, openai: 0 });
          tally.get(topic)![essay] += 1;
        }
    return tally;
  }, [corpus]);

  useEffect(() => {
    const named = (target: EventTarget | null) => {
      const el = target instanceof Element ? target.closest<HTMLElement>(NAMED) : null;
      return el && !el.closest(".topic-tip") ? el : null;
    };
    const show = (el: HTMLElement, wait: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAt({ id: el.dataset.topicTip ?? el.dataset.tone ?? "", el, does: el.dataset.topicDoes ?? "" }), wait);
    };
    const hide = (wait: number) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setAt(null), wait);
    };
    const over = (event: PointerEvent) => {
      const el = named(event.target);
      if (el) show(el, 220);
    };
    const out = (event: PointerEvent) => named(event.target) && hide(120);
    const focus = (event: FocusEvent) => {
      const el = named(event.target);
      if (el && el.matches(":focus-visible")) show(el, 0);
    };
    const blur = (event: FocusEvent) => named(event.target) && hide(0);
    const key = (event: KeyboardEvent) => event.key === "Escape" && hide(0);
    const away = () => hide(0);
    // A scroll closes an open card. It does not cancel one about to open: the pointer may have just arrived.
    const scrolled = () => setAt(null);
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", blur);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", scrolled, true);
    window.addEventListener("hashchange", away);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", blur);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("hashchange", away);
    };
  }, []);

  useLayoutEffect(() => {
    const node = card.current;
    if (!node || !at) return;
    if (!at.el.isConnected) return setAt(null);
    const name = at.el.getBoundingClientRect();
    const top = (document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0) + EDGE;
    const within = (value: number, low: number, high: number) => Math.max(low, Math.min(value, Math.max(low, high)));
    const beside = at.el.closest(".contents") && name.right + GAP + node.offsetWidth <= window.innerWidth - EDGE;
    const above = name.top - GAP - node.offsetHeight;
    const x = beside ? name.right + GAP : within(name.left - 10, EDGE, window.innerWidth - node.offsetWidth - EDGE);
    const y = beside ? within(name.top - 8, top, window.innerHeight - node.offsetHeight - EDGE) : above >= top ? above : within(name.bottom + GAP, top, window.innerHeight - node.offsetHeight - EDGE);
    node.style.left = `${Math.round(x)}px`;
    node.style.top = `${Math.round(y)}px`;
  }, [at]);

  const topic = at ? corpus.catalog.topics[at.id] : undefined;
  if (!at || !topic) return null;
  const tally = counts.get(at.id) ?? { amodei: 0, openai: 0 };
  const sentences = (n: number) => (n === 0 ? "no sentence on it" : n === 1 ? "one sentence" : `${n} sentences`);
  return (
    <div ref={card} className="term-tip topic-tip" role="tooltip">
      <p className="term-tip__label topic" data-tone={at.id}>
        <span className="topic__dot" />
        {topic.label}
      </p>
      <p className="term-tip__text">{topic.says}</p>
      <dl className="topic-tip__essays">
        {(["amodei", "openai"] as const).map((essay) => (
          <div key={essay}>
            <dt>{corpus.short(essay)}’s essay</dt>
            <dd data-none={tally[essay] ? undefined : ""}>{sentences(tally[essay])}</dd>
          </div>
        ))}
      </dl>
      {at.does && <p className="topic-tip__does">{at.does}</p>}
    </div>
  );
}
