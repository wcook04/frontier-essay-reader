import { expect, test } from "vitest";
import type { Reading } from "../api";
import { leadQuestions } from "./leads";

const reading = (count: number, leads?: number[]) =>
  ({ questions: Array.from({ length: count }, (_, i) => ({ q: `Q${i + 1}`, a: "" })), leads }) as unknown as Reading;

test("the chosen questions lead, in the order chosen", () => {
  expect(leadQuestions(reading(9, [4, 1, 7]))).toEqual([4, 1, 7]);
});

test("without a choice the first three lead", () => {
  expect(leadQuestions(reading(9))).toEqual([1, 2, 3]);
  expect(leadQuestions(reading(2))).toEqual([1, 2]);
  expect(leadQuestions(undefined)).toEqual([]);
});

test("a number with no question, or given twice, is passed over", () => {
  expect(leadQuestions(reading(3, [9, 2, 2, 0]))).toEqual([2]);
});
