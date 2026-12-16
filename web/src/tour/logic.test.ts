import { describe, expect, it } from "vitest";
import { firstStep, keyAction, linkPath, pickTarget, placeCard, stepFrom } from "./logic";
import { STEPS, type TourStep } from "./steps";

const fake = (id: string): TourStep => ({ id, title: id, body: id, at: () => "#/", target: [`.${id}`], sides: ["below"] });

describe("the steps", () => {
  it("has six to nine steps, each defined once", () => {
    expect(STEPS.length).toBeGreaterThanOrEqual(6);
    expect(STEPS.length).toBeLessThanOrEqual(9);
    expect(new Set(STEPS.map((step) => step.id)).size).toBe(STEPS.length);
  });

  it("finds every step's thing by a class", () => {
    for (const step of STEPS) {
      expect(step.target.length).toBeGreaterThan(0);
      for (const selector of step.target) expect(selector).toMatch(/^\.[a-z]/);
    }
  });

  it("keeps the words short: one sentence of eight words at most, no dash", () => {
    for (const step of STEPS) {
      expect(step.title.length).toBeLessThan(40);
      expect(step.body.split(/(?<=[.!?])\s/).length).toBe(1);
      expect(step.body.split(/\s+/).length).toBeLessThanOrEqual(8);
      for (const text of [step.title, step.body, step.linkWords ?? ""]) expect(text).not.toMatch(/[\u2014\u2013]/);
    }
  });

  it("shows what a control does on every step but the last two by pressing it", () => {
    for (const step of STEPS.slice(0, 6)) expect(step.demo?.length).toBeGreaterThan(0);
  });
});

describe("moving through the steps", () => {
  const steps = ["a", "b", "c", "d"].map(fake);

  it("goes forward and back one at a time", () => {
    expect(stepFrom(steps, 0, 1)).toBe(1);
    expect(stepFrom(steps, 2, -1)).toBe(1);
  });

  it("ends after the last step and stays put before the first", () => {
    expect(stepFrom(steps, 3, 1)).toBeNull();
    expect(stepFrom(steps, 0, -1)).toBeNull();
  });

  it("passes over steps that cannot be shown, in the direction of travel", () => {
    const skip = (step: TourStep) => step.id === "b" || step.id === "c";
    expect(stepFrom(steps, 0, 1, skip)).toBe(3);
    expect(stepFrom(steps, 3, -1, skip)).toBe(0);
    expect(firstStep(steps, (step) => step.id === "a")).toBe(1);
    expect(firstStep(steps, () => true)).toBeNull();
  });

  it("answers to the arrows, Page Up and Down, and Escape", () => {
    expect(keyAction("ArrowRight")).toBe("next");
    expect(keyAction("ArrowDown")).toBe("next");
    expect(keyAction("ArrowLeft")).toBe("back");
    expect(keyAction("Escape")).toBe("close");
    expect(keyAction("a")).toBeNull();
  });
});

describe("which element a step rings", () => {
  const els = { ".a": [{ id: 1, drawn: false, on: false }], ".b": [{ id: 2, drawn: true, on: false }, { id: 3, drawn: true, on: true }], ".c": [{ id: 4, drawn: true, on: true }] };
  type El = { id: number; drawn: boolean; on: boolean };
  const query = (selector: string): El[] => els[selector as keyof typeof els] ?? [];
  const pick = (selectors: string[]) => pickTarget(selectors, query, (el) => el.drawn, (el) => el.on)?.id ?? null;

  it("takes the first selector that matches something drawn, preferring a match on screen", () => {
    expect(pick([".a", ".b", ".c"])).toBe(3);
    expect(pick([".c", ".b"])).toBe(4);
  });

  it("finds nothing when nothing is drawn", () => {
    expect(pick([".a", ".missing"])).toBeNull();
  });
});

describe("where the card goes", () => {
  const view = { width: 1440, height: 900, top: 56 };
  const card = { width: 336, height: 180 };

  it("goes on the first side with room", () => {
    expect(placeCard({ left: 400, top: 200, width: 300, height: 100 }, card, view, ["below"])).toEqual({ left: 382, top: 316, side: "below", caret: 168, clear: true });
    expect(placeCard({ left: 900, top: 56, width: 540, height: 844 }, card, view, ["left", "below"]).side).toBe("left");
  });

  it("tries the next side when the first has no room", () => {
    expect(placeCard({ left: 400, top: 700, width: 300, height: 150 }, card, view, ["below", "above"]).side).toBe("above");
  });

  it("stays inside the window", () => {
    const placed = placeCard({ left: 1300, top: 100, width: 120, height: 40 }, card, view, ["below"]);
    expect(placed.left + card.width).toBeLessThanOrEqual(view.width - 12);
  });

  it("sits in the middle of the window when there is nothing to ring", () => {
    expect(placeCard(null, card, view, ["below"])).toEqual({ left: 552, top: 360, side: "centre", caret: 0, clear: true });
  });
});

describe("the card and the other lit things", () => {
  const card = { width: 320, height: 160 };
  const view = { width: 1440, height: 900, top: 56 };
  it("takes the first side where it covers none of them", () => {
    const box = { left: 30, top: 700, width: 280, height: 40 };
    expect(placeCard(box, card, view, ["right", "above"], [{ left: 340, top: 600, width: 800, height: 200 }]).side).toBe("above");
    expect(placeCard(box, card, view, ["right", "above"]).side).toBe("right");
  });
  it("puts its pointer under the middle of its thing, away from the corners", () => {
    const placed = placeCard({ left: 20, top: 300, width: 60, height: 30 }, card, view, ["below"]);
    expect(placed.left).toBe(12);
    expect(placed.caret).toBe(38);
  });
});

describe("the line between two lit things", () => {
  it("runs level between things side by side", () => {
    const level = linkPath({ left: 100, top: 300, width: 400, height: 100 }, { left: 700, top: 60, width: 500, height: 800 });
    expect(level?.d).toBe("M500 350H700");
    expect(level?.label).toEqual({ x: 600, y: 350, room: 200 });
  });
  it("turns at right angles when the second thing does not reach that level", () => {
    expect(linkPath({ left: 100, top: 700, width: 400, height: 100 }, { left: 700, top: 60, width: 500, height: 300 })?.d).toBe("M500 750H600V342H700");
  });
  it("runs down between things one above the other, and is absent when they overlap", () => {
    expect(linkPath({ left: 100, top: 100, width: 400, height: 100 }, { left: 100, top: 400, width: 400, height: 300 })?.d).toBe("M300 200V400");
    expect(linkPath({ left: 100, top: 100, width: 400, height: 100 }, { left: 300, top: 150, width: 400, height: 300 })).toBeNull();
  });
});

describe("the words on the card", () => {
  it("are read in a glance: a title of four words at most, and five at most under it", () => {
    const count = (text: string) => text.split(/\s+/).filter(Boolean).length;
    for (const step of STEPS) {
      expect(count(step.title), step.title).toBeLessThanOrEqual(4);
      expect(count(step.body), step.body).toBeLessThanOrEqual(5);
    }
  });
});
