import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { inspect } from "../src/folder.js";
import { readyTexts, tempFolder, write } from "../src/support.js";

test("AE4 folder with text and no token tells you to record", () => {
  const folder = tempFolder("local-only");
  readyTexts(folder);
  const step = inspect(folder);
  assert.match(step.message, /collect controls/i);
  assert.doesNotMatch(step.message, /Azure/i);
});

test("AE1 empty acceptance criteria stops before recording", () => {
  const folder = tempFolder("missing-ac");
  write(folder, "description.txt", "The user can save an order.\n");
  write(folder, "acceptance-criteria.txt", "   \n");
  const step = inspect(folder);
  assert.match(step.message, /acceptance criteria/i);
  assert.equal(step.action, "stop");
  assert.doesNotMatch(step.message, /record/i);
});

test("HTML description that is only tags is missing", () => {
  const folder = tempFolder("tags");
  write(folder, "description.html", fs.readFileSync(new URL("./fixtures/pbi-html.txt", import.meta.url), "utf8"));
  write(folder, "acceptance-criteria.txt", "The order total is 10.\n");
  const step = inspect(folder);
  assert.match(step.message, /description/i);
  assert.equal(step.action, "stop");
});

test("click script and no handoff says to write the handoff", () => {
  const folder = tempFolder("clicks");
  readyTexts(folder);
  write(folder, "clicks.spec.ts", "await page.click('Save');\n");
  const step = inspect(folder);
  assert.equal(step.action, "write-handoff");
  assert.match(step.message, /write the handoff/i);
});

test("handoff and no reply says to save the Copilot reply and does not write a case", () => {
  const folder = tempFolder("handoff");
  readyTexts(folder);
  write(folder, "clicks.spec.ts", "await page.click('Save');\n");
  write(folder, "handoff.md", "# handoff\n");
  const step = inspect(folder);
  assert.equal(step.action, "save-reply");
  assert.match(step.message, /save the Copilot reply/i);
  assert.equal(fs.existsSync(path.join(folder, "case.md")), false);
});

test("reply and no case says to build the case and does not run", () => {
  const folder = tempFolder("reply");
  readyTexts(folder);
  write(folder, "clicks.spec.ts", "await page.click('Save');\n");
  write(folder, "handoff.md", "# handoff\n");
  write(folder, "copilot-reply.json", "{}\n");
  const step = inspect(folder);
  assert.equal(step.action, "build");
  assert.match(step.message, /build the case/i);
  assert.notEqual(step.action, "run");
});

test("an empty click script still says record", () => {
  const folder = tempFolder("empty-clicks");
  readyTexts(folder);
  write(folder, "clicks.spec.ts", " \n");
  assert.equal(inspect(folder).action, "record");
  assert.match(inspect(folder).message, /collect controls/i);
});

test("a saved run result says the folder is complete and does not mention Azure DevOps", () => {
  const folder = tempFolder("done");
  readyTexts(folder);
  write(folder, "result.txt", "Result: passed\n");
  const step = inspect(folder);
  assert.equal(step.action, "complete");
  assert.match(step.message, /folder is complete/i);
  assert.doesNotMatch(step.message, /Azure/i);
});

test("a screenshot does not change the next step", () => {
  const folder = tempFolder("shot");
  readyTexts(folder);
  const before = inspect(folder).action;
  write(folder, "screenshot.png", "not-a-real-image");
  assert.equal(inspect(folder).action, before);
});
