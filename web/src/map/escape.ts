// Whether the map still says what the Esc key does. The line shows until the reader has closed
// something with the key twice; after that they know it, and the line would only be in the way.

const KEY = "fer-map-esc";
const ENOUGH = 2;

const count = (): number => {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
};

export const escapeLearnt = (): boolean => count() >= ENOUGH;

/** Count one use of the key; returns whether the reader has now used it enough. */
export function noteEscape(): boolean {
  const next = count() + 1;
  try {
    localStorage.setItem(KEY, String(Math.min(next, ENOUGH)));
  } catch {
    // Without storage the line stays: it is small and true.
  }
  return next >= ENOUGH;
}
