import assert from "node:assert/strict";
import test from "node:test";
import { backChoices, parseMenuAnswer } from "../src/menu.js";

test("a finished folder offers every earlier step", () => {
  const labels = backChoices("complete").map((choice) => choice.label);
  assert.deepEqual(labels, [
    "Collect controls again",
    "Write the handoff again",
    "Save a new Copilot reply",
    "Build the case and test again",
    "Run the test again",
  ]);
});

test("the record step has nothing earlier to open", () => {
  assert.deepEqual(backChoices("record"), []);
  assert.deepEqual(backChoices("stop"), []);
});

test("Enter means the next step and a bad number is refused", () => {
  assert.equal(parseMenuAnswer("  ", 3).kind, "next");
  assert.equal(parseMenuAnswer("2", 3).index, 1);
  assert.equal(parseMenuAnswer("0", 3).kind, "invalid");
  assert.equal(parseMenuAnswer("9", 3).kind, "invalid");
  assert.equal(parseMenuAnswer("back", 3).kind, "invalid");
});
