// A group of rows on a page, folded to one line: a plus, the group's name and, in grey, a few of the
// things in it. The Timeline's months, the Sources page's kinds of source and the Questions page's
// paragraphs all fold this way.

import type { ReactNode } from "react";
import "./disclosure.css";
import "./lists.css";

interface Props {
  id: string;
  title: ReactNode;
  /** A few of the things inside, shown beside the name. */
  sample?: ReactNode;
  open: boolean;
  onToggle(): void;
  /** Given for a group inside a group. */
  inner?: boolean;
  className?: string;
  children: ReactNode;
}

export function Fold({ id, title, sample, open, onToggle, inner, className, children }: Props) {
  const Heading = inner ? "h3" : "h2";
  return (
    <section id={id} className={"fold" + (className ? " " + className : "")} data-open={open ? "" : undefined}>
      <Heading className="fold__h">
        <button type="button" className="fold__head" data-plain={sample ? undefined : ""} aria-expanded={open} onClick={onToggle}>
          <span className="dis__mark" aria-hidden="true" />
          <span className="fold__title">{title}</span>
          {sample && <span className="fold__sample">{sample}</span>}
        </button>
      </Heading>
      {open && <div className="fold__body">{children}</div>}
    </section>
  );
}
