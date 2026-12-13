// The left column: the essay's parts and the topics as a key that also filters. After the Library
// reader's outline (reader/page/Outline.tsx): contents coloured by topic, sticky, with its own scroll.
//
// Topics are shown unless you turned them off with the Topics switch; only "off" is stored. While
// they are on, each part of the list carries its topic's dot, the essay's margin carries each
// sentence's colour, and the key below lists the topics, with the ones of the sentence in hand tinted.

import { useMemo, useRef, useState } from "react";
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
  open: boolean;
  onClose(): void;
}

const TOPICS_KEY = "fer-topics-off";
const topicsOff = (): boolean => {
  try {
    return localStorage.getItem(TOPICS_KEY) === "1";
  } catch {
    return false;
  }
};

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });

export function Contents({ edition, subject, lit, spot, onSpot, onTopic, open, onClose }: Props) {
  const corpus = useCorpus();
  const [topics, setTopics] = useState(() => !topicsOff());
  const current = subject ? (edition.sectionOf(subject)?.id ?? "footnotes") : null;
  const counts = useMemo(() => {
    const tally = new Map<string, number>();
    for (const row of edition.marks.values()) for (const topic of row.topic_ids) tally.set(topic, (tally.get(topic) ?? 0) + 1);
    return tally;
  }, [edition]);
  const named = edition.sections.every((section) => section.title_by === "reader");
  const scroller = useRef<HTMLDivElement>(null);

  const lifted = [...new Set([...(spot ? [spot] : []), ...(lit ? (edition.marks.get(lit)?.topic_ids ?? []) : [])])].filter((id) => counts.get(id));
  // Which of a topic's sentences in this essay the one in hand is, counted from one.
  const nth = (id: string) => (subject && edition.marks.get(subject)?.topic_ids.includes(id) ? edition.order.filter((sid) => edition.marks.get(sid)!.topic_ids.includes(id)).indexOf(subject) + 1 : 0);
  const topicRow = (id: string, now: boolean) => (
    <button key={id} type="button" className="topics__row" data-tone={id} data-now={now ? "" : undefined} aria-pressed={spot === id} onClick={(event) => onTopic(id, event.shiftKey)} data-topic-tip={id} data-topic-does="Click to go through its sentences one at a time, in this essay and then the other.">
      <span className="topic__dot" />
      <span className="topics__label">{corpus.topic(id).label}</span>
      {spot === id && <span className="count">{nth(id) ? `${nth(id)} of ${counts.get(id)}` : counts.get(id)}</span>}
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
          <button type="button" role="switch" className="pane-switch contents__topics" aria-checked={topics} title={READING.topicsTip} onClick={() => {
            if (topics) onSpot(null);
            setTopics(!topics);
            try {
              if (topics) localStorage.setItem(TOPICS_KEY, "1");
              else localStorage.removeItem(TOPICS_KEY);
            } catch {
              // Keep the choice for this visit when storage is disabled.
            }
          }}>
            {READING.topics}
            <span className="pane-switch__track" aria-hidden="true" />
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
                <div key={group.id} className="topics__family" role="group" aria-label={group.name}>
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
