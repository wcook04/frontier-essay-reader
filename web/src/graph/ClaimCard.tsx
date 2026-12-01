// One claim of an essay's argument as a card: its topic's colour as a bar, the kind of claim in
// small capitals, and a short title shown whole. Both graphs (the small one under the notes and
// the whole map) draw this card, so a claim looks the same wherever it appears.

import type { CSSProperties, ReactNode } from "react";
import type { ClaimNode } from "../api";
import { plain } from "../words";

interface Props {
  claim: Pick<ClaimNode, "id" | "title" | "kind" | "topic_ids">;
  /** A line above the title in place of the kind: how this claim relates to the one in the middle. */
  lead?: ReactNode;
  /** The claim's full sentence under its title. */
  text?: string;
  selected?: boolean;
  lit?: boolean;
  dimmed?: boolean;
  style?: CSSProperties;
  onClick?(): void;
  onHover?(on: boolean): void;
  children?: ReactNode;
}

export function ClaimCard({ claim, lead, text, selected, lit, dimmed, style, onClick, onHover, children }: Props) {
  return (
    <button
      type="button"
      className="claim"
      data-claim={claim.id}
      data-tone={claim.topic_ids[0]}
      data-selected={selected ? "" : undefined}
      data-lit={lit ? "" : undefined}
      data-dimmed={dimmed ? "" : undefined}
      style={style}
      onClick={onClick}
      onPointerEnter={onHover && (() => onHover(true))}
      onPointerLeave={onHover && (() => onHover(false))}
      onFocus={onHover && (() => onHover(true))}
      onBlur={onHover && (() => onHover(false))}
    >
      <span className="claim__lead">{lead ?? <span className="caps">{plain(claim.kind)}</span>}</span>
      <span className="claim__title">{claim.title}</span>
      {text && <span className="claim__text">{text}</span>}
      {children}
    </button>
  );
}
