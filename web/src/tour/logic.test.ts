import { describe, expect, it } from "vitest";
import { firstStep, keyAction, lineCrosses, linkPath, pickTarget, placeCard, stepFrom } from "./logic";
import { PHONE_STEPS, STEPS, TOUCH_STEPS, type TourStep } from "./steps";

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

  it("shows what its thing does on every step: each act presses one control, asks about one thing or rests on one", () => {
    for (const step of STEPS) {
      expect(step.demo?.length, step.id).toBeGreaterThan(0);
      for (const act of step.demo ?? []) expect([act.press, act.ask, act.point].filter(Boolean).length, step.id).toBe(1);
    }
  });

  it("marks a step that needs a pointer or the Control key, so a touch screen passes over it", () => {
    for (const step of STEPS) expect(!!step.hover, step.id).toBe((step.demo ?? []).some((act) => act.point || act.ask));
    expect(STEPS.filter((step) => step.hover).map((step) => step.id)).toEqual(["ask", "link"]);
  });

  it("goes through the map in three steps: open a claim, read one of its links, fold the map back", () => {
    const ids = STEPS.map((step) => step.id);
    expect(ids.slice(ids.indexOf("map"), ids.indexOf("map") + 3)).toEqual(["map", "link", "fold"]);
    // Each names its address in full: a claim is selected, or none is.
    for (const id of ["map", "link", "fold"]) expect(STEPS.find((step) => step.id === id)?.exact, id).toBe(true);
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

describe("the card when no side beside its thing is free", () => {
  const card = { width: 320, height: 160 };
  const view = { width: 1440, height: 900, top: 56 };

  it("stands further below, past the lit thing in its way", () => {
    const claim = { left: 40, top: 200, width: 300, height: 40 };
    const under = { left: 70, top: 260, width: 300, height: 40 };
    const placed = placeCard(claim, card, view, ["below", "right"], [under]);
    expect(placed).toMatchObject({ side: "below", top: 316, clear: true });
  });

  it("stands further to the left with no pointer, past the lit thing a control at its foot changes", () => {
    const control = { left: 1280, top: 850, width: 150, height: 40 };
    const notes = { left: 960, top: 110, width: 470, height: 730 };
    const placed = placeCard(control, card, view, ["left", "above"], [notes]);
    expect(placed).toMatchObject({ side: "over", left: 624, top: 728, clear: true });
  });

  it("takes the corner of the window that covers nothing drawn in a thing that fills it", () => {
    const map = { left: 0, top: 110, width: 1440, height: 790 };
    const atFootLeft = { left: 20, top: 760, width: 300, height: 60 };
    expect(placeCard(map, card, view, [], [], [])).toMatchObject({ side: "over", left: 560, top: 724 });
    expect(placeCard(map, card, view, [], [], [{ left: 600, top: 300, width: 200, height: 60 }])).toMatchObject({ side: "over", left: 12, top: 728, clear: true });
    expect(placeCard(map, card, view, [], [], [atFootLeft])).toMatchObject({ side: "over", left: 1108, top: 728, clear: true });
  });

  it("counts a few pixels of an edge as none of a thing, takes a clear place between things when no corner is clear, and else the least covered corner", () => {
    const map = { left: 0, top: 110, width: 1440, height: 790 };
    const grazing = { left: 20, top: 700, width: 300, height: 31 };
    expect(placeCard(map, card, view, [], [], [grazing])).toMatchObject({ left: 12, clear: true });
    const apart = [{ left: 0, top: 600, width: 1440, height: 300 }, { left: 0, top: 56, width: 1440, height: 300 }];
    expect(placeCard(map, card, view, [], [], apart)).toMatchObject({ top: 434, side: "over", clear: true });
    const all = [{ left: 0, top: 400, width: 1440, height: 500 }, { left: 0, top: 56, width: 1200, height: 344 }];
    expect(placeCard(map, card, view, [], [], all)).toMatchObject({ left: 1108, top: 68, clear: false });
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
  it("is left out where it would run across another lit thing", () => {
    const down = linkPath({ left: 100, top: 100, width: 400, height: 100 }, { left: 100, top: 400, width: 400, height: 300 });
    expect(lineCrosses(down?.d ?? "", [{ left: 200, top: 250, width: 300, height: 60 }])).toBe(true);
    expect(lineCrosses(down?.d ?? "", [{ left: 320, top: 250, width: 300, height: 60 }])).toBe(false);
    const bent = linkPath({ left: 100, top: 700, width: 400, height: 100 }, { left: 700, top: 60, width: 500, height: 300 });
    expect(lineCrosses(bent?.d ?? "", [{ left: 520, top: 400, width: 160, height: 40 }])).toBe(true);
    expect(lineCrosses(bent?.d ?? "", [{ left: 620, top: 400, width: 60, height: 40 }])).toBe(false);
    // The things at its two ends are touched, never crossed.
    expect(lineCrosses(down?.d ?? "", [{ left: 100, top: 100, width: 400, height: 100 }, { left: 100, top: 400, width: 400, height: 300 }])).toBe(false);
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

describe("the tour for a finger", () => {
  const words = [...PHONE_STEPS, ...TOUCH_STEPS].map((step) => `${step.title} ${step.body}`).join(" ");
  it("never speaks of a mouse or a key", () => expect(words).not.toMatch(/click|hover|press|control-|\besc\b/i));
  it("has no step that needs a pointer", () => expect([...PHONE_STEPS, ...TOUCH_STEPS].some((step) => step.hover)).toBe(false));
  it("is five steps on a phone", () => expect(PHONE_STEPS.map((step) => step.id)).toEqual(["sentence", "ask", "compare", "map", "more"]));
});
