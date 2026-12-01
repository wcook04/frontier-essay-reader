// The left column: the essay's parts, a ribbon of its sentences coloured by topic, and the topics
// as a key that also filters. After the Library reader's
// outline (reader/page/Outline.tsx): contents coloured by topic, sticky, with its own scroll.

import { useEffect, useMemo, useRef } from "react";
import type { Edition } from "../api";
import { useCorpus } from "../corpus";
import { reducedMotion } from "../theme";

interface Props {
  edition: Edition;
  subject: string | null;
  /** The sentence under the pointer, or else the one in hand: its topics head the key. */
  lit: string | null;
  spot: string | null;
  onSpot(topic: string | null): void;
  onSentence(sentence: string): void;
  open: boolean;
  onClose(): void;
}

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });

export function Contents({ edition, subject, lit, spot, onSpot, onSentence, open, onClose }: Props) {
  const corpus = useCorpus();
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
    if (!tick || !box) return;
    const a = tick.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (a.top < b.top + 8 || a.bottom > b.bottom - 8) box.scrollTop += a.top - b.top - b.height / 3;
  }, [subject]);

  const ribbon = (ids: readonly string[]) => (
    <div className="ribbon" aria-hidden="true">
      {ids.map((id) => {
        const row = edition.marks.get(id)!;
        return <i key={id} data-tick={id} data-tone={row.topic_ids[0]} data-on={id === subject ? "" : undefined} title={edition.text(id)} onClick={() => onSentence(id)} />;
      })}
    </div>
  );

  const lifted = [...new Set([...(spot ? [spot] : []), ...(lit ? (edition.marks.get(lit)?.topic_ids ?? []) : [])])].filter((id) => counts.get(id));
  const topicRow = (id: string, now: boolean) => (
    <button key={id} type="button" className="topics__row" data-tone={id} data-now={now ? "" : undefined} aria-pressed={spot === id} onClick={() => onSpot(spot === id ? null : id)} title={spot === id ? "Show every topic again" : "Fade the sentences on other topics"}>
      <span className="topic__dot" />
      <span className="topics__label">{corpus.topic(id).label}</span>
      <span className="count">{counts.get(id)}</span>
    </button>
  );

  return (
    <nav className="contents" aria-label="Contents and topics" data-open={open ? "" : undefined}>
      <div className="contents__scroll" ref={scroller}>
        <button type="button" className="control contents__close" onClick={onClose}>
          Close
        </button>
        <h2 className="contents__h">Contents</h2>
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
                          <span className="topic__dot" />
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
        <p className="contents__note">
          Each tick is one sentence, in its topic’s colour.
          {named && ` ${corpus.short(edition.info.id)}’s essay has no headings. The part names here were added for this site.`}
        </p>

        <h2 className="contents__h">Topics</h2>
        <div className="topics">
          {/* The topics of the sentence under the pointer or in hand come first, so the key reads from what you are looking at. */}
          {lifted.length > 0 && <div className="topics__family topics__family--now">{lifted.map((id) => topicRow(id, true))}</div>}
          {corpus.topicGroups.map((group) => {
            const shown = group.topics.filter((id) => counts.get(id) && !lifted.includes(id));
            if (!shown.length) return null;
            return (
              <div key={group.id} className="topics__family">
                <p className="topics__name">{group.name}</p>
                {shown.map((id) => topicRow(id, false))}
              </div>
            );
          })}
        </div>

        <h2 className="contents__h">Keys</h2>
        <dl className="contents__keys">
          <div>
            <dt>
              <kbd className="kbd">←</kbd> <kbd className="kbd">→</kbd>
            </dt>
            <dd>One sentence back or on</dd>
          </div>
          <div>
            <dt>
              <kbd className="kbd">1</kbd>–<kbd className="kbd">4</kbd>
            </dt>
            <dd>Change the panel’s tab</dd>
          </div>
          <div>
            <dt>
              <kbd className="kbd">e</kbd>
            </dt>
            <dd>The other essay, at the matching passage</dd>
          </div>
          <div>
            <dt>
              <kbd className="kbd">Esc</kbd>
            </dt>
            <dd>Follow the scroll again</dd>
          </div>
          <div>
            <dt>
              <kbd className="kbd">?</kbd>
            </dt>
            <dd>All the keys</dd>
          </div>
        </dl>
      </div>
    </nav>
  );
}
