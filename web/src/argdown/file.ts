// The file the reader has open. It is kept in this window's memory, so Back from an essay finds the
// map as it was, and in this tab's own storage until the tab closes, so a reload does too. It goes
// nowhere else.

import { useSyncExternalStore } from "react";
import type { ArgdownFile, Problem, Reading } from "./shape";

export type Failure = Problem | { kind: "slow" | "large" | "unread" | "parser" };
export type State =
  | { at: "none" }
  | { at: "reading"; name: string; again?: boolean }
  | { at: "failed"; name: string; problems: Failure[]; text: string }
  | { at: "open"; name: string; file: ArgdownFile };

/** Longer than any hand-written map, and short enough to read in a moment. */
const MOST_BYTES = 4_000_000;
const MOST_MS = 20_000;

const KEPT = "fer-argdown";
/** The text of the open file, for a reload. A browser that refuses the space only loses that. */
function keep(file: { name: string; text: string } | null): void {
  try {
    if (file) sessionStorage.setItem(KEPT, JSON.stringify(file));
    else sessionStorage.removeItem(KEPT);
  } catch { /* no storage, or none left */ }
}

let state: State = { at: "none" };
const listeners = new Set<() => void>();
const set = (next: State) => {
  state = next;
  for (const listener of listeners) listener();
};
let running: { stop(): void } | null = null;

export function closeFile(): void {
  running?.stop();
  keep(null);
  set({ at: "none" });
}

export function openText(text: string, name: string, again = false): void {
  running?.stop();
  keep(null);
  if (text.length > MOST_BYTES) return set({ at: "failed", name, text: "", problems: [{ kind: "large" }] });
  set({ at: "reading", name, again });
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const finish = (next: State) => {
    running?.stop();
    set(next);
  };
  const late = window.setTimeout(() => finish({ at: "failed", name, text, problems: [{ kind: "slow" }] }), MOST_MS);
  running = {
    stop() {
      window.clearTimeout(late);
      worker.terminate();
      running = null;
    },
  };
  worker.onerror = () => finish({ at: "failed", name, text, problems: [{ kind: "parser" }] });
  worker.onmessage = (event: MessageEvent<Reading>) => {
    if (event.data.ok) keep({ name, text });
    finish(event.data.ok
      ? { at: "open", name, file: event.data.file }
      : { at: "failed", name, text, problems: event.data.problems });
  };
  worker.postMessage(text);
}

let asked = 0;
export async function openFile(file: File): Promise<void> {
  const mine = ++asked;
  running?.stop();
  keep(null);
  if (file.size > MOST_BYTES) return set({ at: "failed", name: file.name, text: "", problems: [{ kind: "large" }] });
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    if (mine === asked) openText(text, file.name);
  } catch {
    if (mine === asked) set({ at: "failed", name: file.name, text: "", problems: [{ kind: "unread" }] });
  }
}

export const useFile = (): State =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, () => state);

// The page was loaded again with a file open.
try {
  const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as { name?: unknown; text?: unknown } | null;
  if (typeof kept?.name === "string" && typeof kept.text === "string") openText(kept.text, kept.name, true);
} catch { /* no storage, or not ours */ }
