// Where the reader is, shared with the top bar: the essay last read, the sentence in hand in each
// essay (so coming back to an essay returns to that place), and the matching sentence in the other
// essay when the sentence in hand has one, which is where the essay switch lands.

import { useSyncExternalStore } from "react";
import type { EditionId } from "../api";

export const place: {
  edition: EditionId;
  last: Partial<Record<EditionId, string>>;
  peer: string | null;
} = { edition: "amodei", last: {}, peer: null };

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
