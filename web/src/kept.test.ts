import { describe, expect, it } from "vitest";
import { headLeft } from "./kept";

/** A stand-in for an element: whether it is still on the page, the head inside it, and whether it holds a whole page. */
const box = (here: boolean, head: string | null, page = false) =>
  ({ isConnected: here, querySelector: () => head, matches: () => page }) as unknown as Element;

describe("where the keyboard goes when an opened row closes", () => {
  it("is the head of the nearest row still here", () => {
    expect(headLeft([box(false, null), box(false, "inner"), box(true, "row"), box(true, "group"), box(true, "page", true)])).toBe("row");
  });
  it("passes over a container without a head", () => {
    expect(headLeft([box(true, null), box(true, "group"), box(true, "page", true)])).toBe("group");
  });
  it("is nowhere in particular when the element stood in no row, or the page itself went", () => {
    expect(headLeft([box(true, null), box(true, "first row of the page", true)])).toBeNull();
    expect(headLeft([box(false, null), box(false, "row"), box(false, "page", true), box(true, "bar")])).toBeNull();
  });
});
