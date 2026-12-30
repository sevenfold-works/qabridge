import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { writePadFlow } from "../src/pad.js";
import { cleanBlocks, markedPbiText, suggestedPbiText, writeSuggestedPbi } from "../src/suggested-pbi.js";
import { write } from "../src/support.js";

const draft = [
  { id: "S1", text: "Open https://example.test/login.", keep: true },
  { id: "S2", text: "Enter ${QA_USER_ID_9} in Username.", keep: true },
  { id: "S3", text: "Enter ${QA_PASSWORD_9} in Password.", keep: true },
  { id: "S4", text: "Click the Sign in button.", keep: true },
  { id: "S5", text: "Click the Reports link.", keep: true },
];

test("a suggested PBI follows the writing standard and leaves the original work item alone", () => {
  const text = suggestedPbiText(draft, "Staff can open reports.\nhttps://example.test/login");
  assert.match(text, /^Application URL: https:\/\/example\.test\/login$/m);
  assert.match(text, /1\. Open https:\/\/example\.test\/login\./);
  assert.match(text, /2\. Enter \$\{QA_USER_ID_9\} in Username\./);
  assert.doesNotMatch(text, /Staff can open reports/);
});

test("Copilot block marks become QABridge markers on the suggested PBI", () => {
  const blocks = cleanBlocks([
    { name: "login", action: "define", from: "S1", to: "S4" },
    { name: "SignIn", action: "reuse", from: "S1", to: "S4" },
  ], draft);
  assert.deepEqual(blocks, [{ name: "SignIn", action: "define", from: "S1", to: "S4" }]);
  const marked = markedPbiText(draft, blocks, {
    expectedResults: [{ text: "The heading Reports is shown.", source: "pbi", after: "S5" }],
  });
  assert.match(marked, /\[\[QABridge:Define SignIn\]\]/);
  assert.match(marked, /\[\[QABridge:End\]\]/);
  assert.match(marked, /The heading Reports is shown\./);
});

test("PAD reads reusable marks from the suggested PBI", () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-"));
  const folder = path.join(parent, "pbi", "pbi-9");
  fs.mkdirSync(folder, { recursive: true });
  write(folder, "pbi.txt", "Staff can open reports after sign-in.\n");
  writeSuggestedPbi(folder, markedPbiText(draft, [{ name: "SignIn", action: "define", from: "S1", to: "S4" }]));
  write(folder, "steps.json", `${JSON.stringify({
    clickDelayMs: 0,
    steps: [
      { id: "S1", text: draft[0].text, keep: true, do: [{ op: "open", url: "https://example.test/login" }] },
      { id: "S2", text: draft[1].text, keep: true, do: [{ op: "fill", testId: "username", testAttr: "id", env: "QA_USER_ID_9" }] },
      { id: "S3", text: draft[2].text, keep: true, do: [{ op: "fill", testId: "password", testAttr: "id", env: "QA_PASSWORD_9" }] },
      { id: "S4", text: draft[3].text, keep: true, do: [{ op: "click", testId: "signin", testAttr: "id" }] },
      { id: "S5", text: draft[4].text, keep: true, do: [{ op: "click", testId: "reports", testAttr: "id" }] },
    ],
  }, null, 2)}\n`);
  const written = writePadFlow(folder);
  assert.match(written.text, /CALL SignIn/);
  assert.match(fs.readFileSync(path.join(parent, "common", "SignIn.robin"), "utf8"), /Sign in/);
  assert.equal(fs.readFileSync(path.join(folder, "pbi.txt"), "utf8").trim(), "Staff can open reports after sign-in.");
});
