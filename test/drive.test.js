import assert from "node:assert/strict";
import test from "node:test";
import { loadPlay } from "../src/drive.js";
import { actionsFromWalk } from "../src/script.js";

test("a hidden menu item is hovered open, then clicked", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/apps", controls: [
      { role: "button", name: "Help" },
      { role: "menuitem", name: "References" },
      { role: "menuitem", name: "Supporting Documents" },
    ] }] },
    steps: [
      "Hover the Help button.",
      "Hover the References menuitem.",
      "Click the Supporting Documents menuitem.",
    ],
  });
  assert.deepEqual(result.plays.map(op => [op.n, op.op, op.role, op.name]), [
    [1, "open", undefined, undefined],
    [1, "hover", "button", "Help"],
    [2, "hover", "menuitem", "References"],
    [3, "click", "menuitem", "Supporting Documents"],
  ]);
});

test("press, double-click, drag and dialog steps become runnable actions", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/apps", controls: [
      { role: "button", name: "Open" },
      { role: "button", name: "Card" },
      { role: "button", name: "Done" },
      { role: "button", name: "Notify" },
    ] }] },
    steps: [
      "Press Enter.",
      "Double-click the Open button.",
      "Drag the Card button to the Done button.",
      "Click the Notify button.",
      "Accept the alert dialog.",
    ],
  });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.plays.filter(op => op.op !== "open").map(op => op.op), [
    "press", "dblclick", "drag", "dialog", "click",
  ]);
  assert.equal(result.plays.find(op => op.op === "drag")?.toName, "Done");
});

test("a heading check is kept with the step that reached it", () => {
  const result = actionsFromWalk({
    screens: { screens: [{ url: "https://example.test/order", controls: [
      { role: "button", name: "Save" },
      { role: "heading", name: "Saved" },
    ] }] },
    steps: ["Click the Save button."],
    expected: ["Clicking the Save button shows the heading Saved."],
  });
  assert.ok(result.plays.some(op => op.op === "see" && op.name === "Saved" && op.n === 1));
});

test("two steps with the same sentence keep their own actions", () => {
  const result = actionsFromWalk({
    screens: { screens: [
      { url: "https://example.test/apps", controls: [{ role: "link", name: "Reports" }] },
      { url: "https://example.test/reports", controls: [{ role: "heading", name: "Reports" }] },
    ] },
    steps: ["Click the Reports link.", "Go back.", "Click the Reports link.", "Go back."],
  });
  assert.deepEqual(result.plays.filter(op => op.op === "back").map(op => op.n), [2, 4]);
});

test("unticked steps are not run", () => {
  const play = loadPlay({
    steps: [
      { n: 1, text: "Click Save.", keep: true, do: [{ op: "click", role: "button", name: "Save" }] },
      { n: 2, text: "Click Cancel.", keep: false, do: [{ op: "click", role: "button", name: "Cancel" }] },
    ],
    after: [{ op: "see", role: "heading", name: "Saved" }],
  });
  assert.deepEqual(play.map(step => step.n), [1, 0]);
  assert.equal(play[0].do[0].name, "Save");
});
