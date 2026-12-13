// A row that opens what is under it: a plus that turns to a minus, then its words. Drawn like the
// question rows in the Read pane, in place of the browser's own triangle. Compare, the Timeline,
// the Sources page, the map and the pane all use it, so an opener looks the same everywhere.

import { forwardRef, useState, type ReactNode } from "react";
import "./disclosure.css";

interface Props {
  label: ReactNode;
  /** Given with onToggle, the opener follows the address instead of its own state. */
  open?: boolean;
  onToggle?(): void;
  /** Open at first, when the opener keeps its own state. */
  initial?: boolean;
  className?: string;
  children: ReactNode;
}

export const Disclosure = forwardRef<HTMLElement, Props>(function Disclosure({ label, open, onToggle, initial = false, className, children }, ref) {
  const [own, setOwn] = useState(initial);
  const shown = open ?? own;
  return (
    <section ref={ref} className={"dis" + (className ? " " + className : "")} data-open={shown ? "" : undefined}>
      <button type="button" className="dis__head" aria-expanded={shown} onClick={() => (onToggle ? onToggle() : setOwn(!own))}>
        <span className="dis__mark" aria-hidden="true" />
        <span className="dis__text">{label}</span>
      </button>
      {shown && <div className="dis__body">{children}</div>}
    </section>
  );
});
