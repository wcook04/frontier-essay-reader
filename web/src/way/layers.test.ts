import { describe, expect, it } from "vitest";
import { further, plan } from "./layers";

describe("the history on a phone", () => {
  it("does nothing while the entry matches what is open", () => {
    expect(plan("", "")).toBeNull();
    expect(plan("sm", "sm")).toBeNull();
  });
  it("adds one entry for each thing opened, the first one first", () => {
    expect(plan("s", "")).toEqual({ push: ["s"] });
    expect(plan("ssm", "s")).toEqual({ push: ["ss", "ssm"] });
  });
  it("takes away one entry for each thing the reader closed", () => {
    expect(plan("", "sm")).toEqual({ back: 2 });
  });
  it("keeps the entry when a menu gives way to what was chosen in it", () => {
    expect(plan("s", "m")).toEqual({ rename: "s" });
  });
  it("counts the way back from where the reader now is", () => {
    expect(further({ label: "Compare", steps: 1 }, 1)).toEqual({ label: "Compare", steps: 2 });
    expect(further({ label: "", steps: 0, was: { label: "Compare", steps: 2 } }, -1)?.was).toEqual({ label: "Compare", steps: 1 });
    expect(further(null, 1)).toBeNull();
  });
});
