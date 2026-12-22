// An essay drawn as strokes, for a reader without a pointer. One stop for Tab stands over the
// strokes. The arrow keys go from sentence to sentence, a screen reader hears each one, and Enter
// opens the one in hand, as a press on its stroke does. The stop takes no pointer, so the drawing
// under it answers the mouse as before. It keeps its place: a reader who leaves and comes back goes
// on from the same sentence.

import { useRef, type CSSProperties, type KeyboardEvent } from "react";
import { nextAlong } from "./keys";

interface Props {
  /** The way back finds the stop by this. */
  id: string;
  label: string;
  /** What is heard while no sentence is in hand. */
  unchosen: string;
  sids: readonly string[];
  /** The sentence in hand, which may be the other essay's. */
  at?: string | null;
  say(sid: string): string;
  onAt(sid: string | null): void;
  onOpen(sid: string): void;
  style: CSSProperties;
}

const left = new Map<string, number>();

export function SentenceStop({ id, label, unchosen, sids, at, say, onAt, onOpen, style }: Props) {
  const place = at ? sids.indexOf(at) : -1;
  const byKey = useRef(false);
  const to = (next: number) => {
    left.set(id, next);
    byKey.current = true;
    onAt(sids[next]);
  };
  const keys = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = nextAlong(event.key, place < 0 ? null : place, left.get(id) ?? 0, sids.length);
    if (next !== undefined) to(next);
    else if (event.key === "Enter" && place >= 0) onOpen(sids[place]);
    else if (event.key === "Escape" && place >= 0) onAt(null);
    else return;
    event.preventDefault();
  };
  return (
    <div id={id} className="sentence-stop" style={style} role="slider" tabIndex={0} aria-label={label}
      aria-valuemin={1} aria-valuemax={sids.length} aria-valuenow={(place < 0 ? left.get(id) ?? 0 : place) + 1}
      aria-valuetext={place < 0 ? unchosen : say(sids[place])}
      onKeyDown={keys}
      onFocus={(event) => event.currentTarget.matches(":focus-visible") && to(left.get(id) ?? 0)}
      onBlur={() => {
        if (byKey.current) onAt(null);
        byKey.current = false;
      }} />
  );
}
