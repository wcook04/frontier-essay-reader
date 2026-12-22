import { describe, expect, it } from "vitest";
import { lead } from "./BackgroundPage";

describe("a background row's opening", () => {
  it("adds the next sentence when the first says too little", () => {
    const [first, rest] = lead("Start with the work that stopped. OpenAI says it interrupted training and evaluation of its models. Amodei says more.");
    expect(first).toBe("Start with the work that stopped. OpenAI says it interrupted training and evaluation of its models.");
    expect(rest).toBe("Amodei says more.");
  });
  it("stops at a first sentence that is long enough", () => {
    const long = "Training makes a model, inference runs it to get an answer, and deployment puts it to use.";
    expect(lead(`${long} Pretraining is first.`)).toEqual([long, "Pretraining is first."]);
    expect(lead("One line.")).toEqual(["One line.", ""]);
  });
});
