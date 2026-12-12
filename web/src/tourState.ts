// Whether the guided tour is running, and whether this browser has been through it. The tour is
// started from the "?" in the top bar, from the invitation under an essay's title, and by the
// "?" key, so its state is held here and not in one component.

import { useSyncExternalStore } from "react";

const KEY = "fer-tour-1";

const seen = (): boolean => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

let state = { running: false, done: seen(), previewGraph: false };
const listeners = new Set<() => void>();
const set = (next: typeof state) => {
  state = next;
  for (const listener of listeners) listener();
};

export const tour = {
  start() {
    if (!state.running) set({ ...state, running: true });
  },
  previewGraph(show: boolean) {
    if (state.previewGraph !== show) set({ ...state, previewGraph: show });
  },
  /** Ended by Done, by Skip or by Escape: in each case the reader has seen what it is. */
  end() {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* storage unavailable: the invitation shows again on the next visit */
    }
    set({ running: false, done: true, previewGraph: false });
  },
};

export function useTour(): typeof state {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}
