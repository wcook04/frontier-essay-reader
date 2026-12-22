import { expect, test } from "vitest";
import { askTop } from "./AskCard";

const at = { x: 0, top: 300, bottom: 330, end: 430 };

test("the card opens under the whole sentence where it fits", () => {
  expect(askTop(at, 200, 900)).toBe(438);
});

test("otherwise it opens under the line that was clicked, then over it", () => {
  expect(askTop(at, 200, 620)).toBe(338);
  expect(askTop(at, 200, 500)).toBe(92);
});

test("it never leaves the window", () => {
  expect(askTop({ x: 0, top: 40, bottom: 70 }, 300, 320)).toBe(12);
});
