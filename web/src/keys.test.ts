import { afterEach, describe, expect, it, vi } from "vitest";
import { keyActs, nextAlong, nextTab, singleKeys } from "./keys";

describe("whether a key acts on the page", () => {
  it("lets every key act on the essay itself", () => {
    for (const key of ["e", "3", "/", "?", "ArrowRight", "Escape"]) expect(keyActs(key, { on: true, held: false })).toBe(true);
  });
  it("leaves all but Escape to a button, link or field the keyboard is on", () => {
    for (const key of ["e", "3", "/", "?", "ArrowRight"]) expect(keyActs(key, { on: true, held: true })).toBe(false);
    expect(keyActs("Escape", { on: true, held: true })).toBe(true);
  });
  it("turns off the single keys and keeps the arrows and Escape", () => {
    for (const key of ["e", "j", "3", "/", "?"]) expect(keyActs(key, { on: false, held: false })).toBe(false);
    for (const key of ["ArrowRight", "ArrowLeft", "Escape"]) expect(keyActs(key, { on: false, held: false })).toBe(true);
  });
});

describe("the switch in the list of keys", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("is remembered in this browser, and leaves nothing behind when the keys are on", () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    expect(singleKeys.on()).toBe(true);
    singleKeys.set(false);
    expect(singleKeys.on()).toBe(false);
    expect(kept.get("fer-keys")).toBe("off");
    singleKeys.set(true);
    expect(singleKeys.on()).toBe(true);
    expect(kept.size).toBe(0);
  });
  it("still works where the browser stores nothing", () => {
    vi.stubGlobal("localStorage", { setItem() { throw new Error("no storage"); }, removeItem() { throw new Error("no storage"); } });
    singleKeys.set(false);
    expect(singleKeys.on()).toBe(false);
    singleKeys.set(true);
  });
});

describe("a row of tabs", () => {
  it("goes round with the arrows, and to either end with Home and End", () => {
    expect(nextTab("ArrowRight", 0, 5)).toBe(1);
    expect(nextTab("ArrowRight", 4, 5)).toBe(0);
    expect(nextTab("ArrowLeft", 0, 5)).toBe(4);
    expect(nextTab("Home", 3, 5)).toBe(0);
    expect(nextTab("End", 1, 5)).toBe(4);
  });
  it("leaves other keys alone", () => {
    expect(nextTab("ArrowDown", 0, 5)).toBeUndefined();
    expect(nextTab("e", 0, 5)).toBeUndefined();
    expect(nextTab("ArrowRight", -1, 0)).toBeUndefined();
  });
});

describe("the arrow keys along an essay's strokes", () => {
  it("go one or ten at a time and stop at the ends", () => {
    expect(nextAlong("ArrowDown", 4, 0, 94)).toBe(5);
    expect(nextAlong("ArrowLeft", 4, 0, 94)).toBe(3);
    expect(nextAlong("PageDown", 4, 0, 94)).toBe(14);
    expect(nextAlong("PageDown", 90, 0, 94)).toBe(93);
    expect(nextAlong("ArrowUp", 0, 0, 94)).toBe(0);
    expect(nextAlong("Home", 40, 0, 94)).toBe(0);
    expect(nextAlong("End", null, 0, 94)).toBe(93);
  });
  it("start from the place the reader left", () => {
    expect(nextAlong("ArrowDown", null, 12, 94)).toBe(12);
    expect(nextAlong("ArrowUp", null, 0, 94)).toBe(0);
  });
  it("leave every other key alone", () => {
    for (const key of ["Tab", "a", "Enter", "constructor"]) expect(nextAlong(key, 3, 0, 94)).toBeUndefined();
    expect(nextAlong("ArrowDown", null, 0, 0)).toBeUndefined();
  });
});
