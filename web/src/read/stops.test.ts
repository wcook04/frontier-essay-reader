import { describe, expect, it } from "vitest";
import { setStop } from "./stops";

/** A stand-in for a span: only what setStop uses. */
function span(...inside: HTMLElement[]): HTMLElement {
  const kept = new Map<string, string>([["tabindex", "-1"]]);
  return {
    getAttribute: (name: string) => kept.get(name) ?? null,
    setAttribute: (name: string, value: string) => void kept.set(name, value),
    removeAttribute: (name: string) => void kept.delete(name),
    querySelectorAll: () => inside,
  } as unknown as HTMLElement;
}
const tab = (el: HTMLElement) => el.getAttribute("tabindex");

describe("the essay's one stop for Tab", () => {
  const [link, term, other] = [span(), span(), span()];
  const [first, second] = [span(link, term), span(other)];
  it("is the sentence in hand, then the links and terms inside it", () => {
    const stops = setStop(first, true, []);
    expect(stops).toEqual([first, link, term]);
    expect(stops.map(tab)).toEqual(["0", "0", "0"]);
    expect([second, other].map(tab)).toEqual(["-1", "-1"]);
    expect(first.getAttribute("aria-current")).toBe("true");
  });
  it("moves with the sentence and leaves nothing of the last one behind", () => {
    const next = setStop(second, true, [first, link, term]);
    expect([first, link, term].map(tab)).toEqual(["-1", "-1", "-1"]);
    expect(first.getAttribute("aria-current")).toBeNull();
    expect(next.map(tab)).toEqual(["0", "0"]);
  });
  it("stays a stop without being called current when nothing is lit", () => {
    setStop(second, false, [second, other]);
    expect([tab(second), second.getAttribute("aria-current")]).toEqual(["0", null]);
  });
});
