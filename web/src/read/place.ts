// Where the reader is, shared with the top bar: the essay last read, the sentence in hand in each
// essay (so coming back to an essay returns to that place), and the matching sentence in the other
// essay when the sentence in hand has one, which is where the essay switch lands.

import { useSyncExternalStore } from "react";
import type { EditionId } from "../api";
import { cramped } from "../bar";

export const place: {
  edition: EditionId;
  last: Partial<Record<EditionId, string>>;
  peer: string | null;
  /** The essay switch, just pressed: the sentence left behind, and the one it landed on. Until the
   *  reader moves on from there, pressing the switch again goes back to the sentence left. */
  crossed: { from: EditionId; left: string; landed: string | null } | null;
  /** The pane is put away and the essay is read alone, for as long as this page is open. It starts
   *  so in a window too short to show the essay above the notes. */
  alone: boolean;
} = { edition: "amodei", last: {}, peer: null, crossed: null, alone: cramped() };

const listeners = new Set<() => void>();

export function setPeer(peer: string | null): void {
  if (place.peer === peer) return;
  place.peer = peer;
  for (const listener of listeners) listener();
}

export function usePeer(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => place.peer,
  );
}
