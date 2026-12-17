import assert from "node:assert/strict";
import test from "node:test";
import { stepMarks } from "../src/progress.js";

const steps = ["Open the cart.", "Click Checkout.", "Enter the postal code."];

test("a live run marks finished steps green and the next one as running", () => {
  const marks = stepMarks(steps, [1], { live: true });
  assert.deepEqual(marks.map((step) => step.state), ["pass", "now", "wait"]);
});

test("a failure marks the first unfinished step red and leaves later steps alone", () => {
  const marks = stepMarks(steps, [1], { done: true, outcome: "failed", live: true });
  assert.deepEqual(marks.map((step) => step.state), ["pass", "fail", "wait"]);
});

test("a pass with no step numbers marks every step green at the end", () => {
  const marks = stepMarks(steps, [], { done: true, outcome: "passed" });
  assert.deepEqual(marks.map((step) => step.state), ["pass", "pass", "pass"]);
});

test("a failure with no step numbers does not guess the first step", () => {
  const marks = stepMarks(steps, [], { done: true, outcome: "failed" });
  assert.deepEqual(marks.map((step) => step.state), ["wait", "wait", "wait"]);
});
