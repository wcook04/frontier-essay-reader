// The left column: the essay's parts, a ribbon of its sentences coloured by topic, and the topics
// as a key that also filters. After the Library reader's
// outline (reader/page/Outline.tsx): contents coloured by topic, sticky, with its own scroll.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Edition } from "../api";
import { useCorpus } from "../corpus";
import { READING } from "../words";
import { reducedMotion } from "../theme";

interface Props {
  edition: Edition;
  subject: string | null;
  /** The sentence under the pointer, or else the one in hand: its topics head the key. */
  lit: string | null;
  spot: string | null;
  onSpot(topic: string | null): void;
  /** Go to the topic's next sentence (the one before it with `back`), in this essay and then the other. */
  onTopic(topic: string, back: boolean): void;
  onSentence(sentence: string): void;
  open: boolean;
  onClose(): void;
}

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });

export function Contents({ edition, subject, lit, spot, onSpot, onTopic, onSentence, open, onClose }: Props) {
  const corpus = useCorpus();
  const [topics, setTopics] = useState(false);
  const current = subject ? (edition.sectionOf(subject)?.id ?? "footnotes") : null;
  const counts = useMemo(() => {
    const tally = new Map<string, number>();
    for (const row of edition.marks.values()) for (const topic of row.topic_ids) tally.set(topic, (tally.get(topic) ?? 0) + 1);
    return tally;
  }, [edition]);
  const named = edition.sections.every((section) => section.title_by === "reader");
  const scroller = useRef<HTMLDivElement>(null);

  // The tick of the sentence in hand stays in view inside the column's own scroll.
  useEffect(() => {
    const tick = subject ? scroller.current?.querySelector<HTMLElement>(`[data-tick="${CSS.escape(subject)}"]`) : null;
    const box = scroller.current;
    if (!topics || !tick || !box) return;
    const a = tick.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.top < b.top + 8 || a.bottom > b.bottom - 8) box.scrollTop += a.top - b.top - b.height / 3;
  }, [subject, topics]);

  const ribbon = (ids: readonly string[]) => topics && (
    <div className="ribbon" aria-hidden="true">
      {ids.map((id) => {
        const row = edition.marks.get(id)!;
        return <i key={id} data-tick={id} data-tone={row.topic_ids[0]} data-on={id === subject ? "" : undefined} title={edition.text(id)} onClick={() => onSentence(id)} />;
      })}
    </div>
  );

  const lifted = [...new Set([...(spot ? [spot] : []), ...(lit ? (edition.marks.get(lit)?.topic_ids ?? []) : [])])].filter((id) => counts.get(id));
  // Which of a topic's sentences in this essay the one in hand is, counted from one.
  const nth = (id: string) => (subject && edition.marks.get(subject)?.topic_ids.includes(id) ? edition.order.filter((sid) => edition.marks.get(sid)!.topic_ids.includes(id)).indexOf(subject) + 1 : 0);
  const topicRow = (id: string, now: boolean) => (
    <button key={id} type="button" className="topics__row" data-tone={id} data-now={now ? "" : undefined} aria-pressed={spot === id} onClick={(event) => onTopic(id, event.shiftKey)} data-topic-tip={id} data-topic-does="Click to go through its sentences one at a time, in this essay and then the other.">
      <span className="topic__dot" />
      <span className="topics__label">{corpus.topic(id).label}</span>
      <span className="count">{spot === id && nth(id) ? `${nth(id)} of ${counts.get(id)}` : counts.get(id)}</span>
    </button>
  );

  return (
    <nav className="contents" data-topics-open={topics ? "" : undefined} aria-label="Contents and topics" data-open={open ? "" : undefined}>
      <div className="contents__scroll" ref={scroller}>
        <button type="button" className="control contents__close" onClick={onClose}>
          Close
        </button>
        <div className="contents__head">
          <h2 className="contents__h">Contents</h2>
          <button type="button" className="textlink contents__topics" aria-expanded={topics} onClick={() => {
            if (topics) onSpot(null);
            setTopics(!topics);
          }}>
            {topics ? READING.hideTopics : READING.topics}
          </button>
        </div>
        <ol className="toc">
          {edition.sections.map((section) => (
            <li key={section.id} className="toc__section" data-current={current === section.id ? "" : undefined}>
              <a
                className="toc__title"
                href={`#section-${section.id}`}
                onClick={(event) => {
                  event.preventDefault();
                  go(`section-${section.id}`);
                  onClose();
                }}
              >
                {section.title}
              </a>
              {section.blocks.some((block) => block.list_label) && (
                <ol className="toc__items">
                  {section.blocks
                    .filter((block) => block.list_label)
                    .map((block) => (
                      <li key={block.id} data-tone={edition.marks.get(block.sentence_ids[0])?.topic_ids[0]}>
                        <a
                          href={`#${block.id}`}
                          onClick={(event) => {
                            event.preventDefault();
                            go(block.id);
                            onClose();
                          }}
                        >
                          {topics && <span className="topic__dot" />}
                          {block.list_label!.replace(/\.\s*$/, "")}
                        </a>
                      </li>
                    ))}
                </ol>
              )}
              {ribbon(section.blocks.flatMap((block) => block.sentence_ids))}
            </li>
          ))}
          {edition.footnotes.length > 0 && (
            <li className="toc__section" data-current={current === "footnotes" ? "" : undefined}>
              <a
                className="toc__title"
                href="#section-footnotes"
                onClick={(event) => {
                  event.preventDefault();
                  go("section-footnotes");
                  onClose();
                }}
              >
                Footnotes
              </a>
              {ribbon(edition.footnotes.flatMap((block) => block.sentence_ids))}
            </li>
          )}
        </ol>
        {named && <p className="contents__note">{corpus.short(edition.info.id)}’s essay has no headings. The part names here were added for this site.</p>}

        {topics && <>
          <h2 className="contents__h">
            Topics
            {spot && (
              <button type="button" className="textlink topics__clear" onClick={() => onSpot(null)}>
                Show every topic
              </button>
            )}
          </h2>
          <div className="topics">
            {/* The list keeps its order while you read: the topics of the sentence under the pointer or in
                hand are marked where they stand, so nothing moves as the essay scrolls. */}
            {corpus.topicGroups.map((group) => {
              const shown = group.topics.filter((id) => counts.get(id));
              if (!shown.length) return null;
              return (
                <div key={group.id} className="topics__family">
                  <p className="topics__name">{group.name}</p>
                  {shown.map((id) => topicRow(id, lifted.includes(id)))}
                </div>
              );
            })}
          </div>
        </>}
      </div>
    </nav>
  );
}
