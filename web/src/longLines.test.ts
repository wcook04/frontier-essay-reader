import { describe, expect, it } from "vitest";
import { isLong } from "./longLines";

describe("lines under links", () => {
  it("are kept for a word or a short phrase", () => {
    expect(isLong("Read the original")).toBe(false);
    expect(isLong("Amodei ¶28.1")).toBe(false);
    expect(isLong("make a choice aligned with our mission")).toBe(true);
    expect(isLong("Measuring AI Uplift on a Fixed Research Task")).toBe(true);
  });
});
