import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildCase, ReplyError } from "../src/case.js";
import { readyTexts, tempFolder, write } from "../src/support.js";

const clicks = fs.readFileSync(new URL("./fixtures/click-script.txt", import.meta.url), "utf8");

function setup(reply) {
  const folder = tempFolder("217369");
  readyTexts(folder);
  write(folder, "clicks.spec.ts", clicks);
  write(folder, "copilot-reply.json", JSON.stringify(reply));
  return folder;
}

test("a screen expected result becomes a gap and is not copied", () => {
  const folder = setup({
    title: "Screen",
    expectedResults: [{ text: "Saved", source: "screen" }],
    checks: [],
  });
  const result = buildCase(folder);
  const caseText = fs.readFileSync(path.join(folder, "case.md"), "utf8");
  assert.equal(result.wroteTest, false);
  assert.doesNotMatch(caseText, /Saved/);
  assert.match(caseText, /Gap: no expected result survived/);
  assert.equal(fs.existsSync(path.join(folder, "217369.spec.ts")), false);
});

test("a pbi sentence that is not in the PBI text is a gap", () => {
  const folder = setup({
    title: "Wrong",
    expectedResults: [{ text: "The banner is blue.", source: "pbi" }],
  });
  buildCase(folder);
  const caseText = fs.readFileSync(path.join(folder, "case.md"), "utf8");
  assert.doesNotMatch(caseText, /The banner is blue/);
  assert.match(caseText, /Dropped an expected result/);
  assert.equal(fs.existsSync(path.join(folder, "217369.spec.ts")), false);
});

test("a pbi sentence from the acceptance criteria is copied into the case and the test", () => {
  const folder = setup(JSON.parse(fs.readFileSync(new URL("./fixtures/copilot-reply.json", import.meta.url), "utf8")));
  buildCase(folder, ["read-pat-value-xyz"]);
  const caseText = fs.readFileSync(path.join(folder, "case.md"), "utf8");
  const spec = fs.readFileSync(path.join(folder, "217369.spec.ts"), "utf8");
  assert.match(caseText, /The order total is 10\./);
  assert.match(spec, /The order total is 10\./);
  assert.match(spec, /PBI 217369/);
  assert.doesNotMatch(spec, /s3cret/);
  assert.doesNotMatch(spec, /toHaveText/);
});

test("when every expected result is dropped, the case records the gap and no test is written", () => {
  const folder = setup({
    title: "Empty",
    expectedResults: [{ text: "Saved", source: "screen" }],
  });
  buildCase(folder);
  assert.match(fs.readFileSync(path.join(folder, "case.md"), "utf8"), /Gap: no expected result survived/);
  assert.equal(fs.existsSync(path.join(folder, "217369.spec.ts")), false);
});

test("a reply that is not JSON does not write a test", () => {
  const folder = tempFolder("bad");
  readyTexts(folder);
  write(folder, "clicks.spec.ts", clicks);
  write(folder, "copilot-reply.json", "Sure, here is the reply:\n{ not json");
  assert.throws(() => buildCase(folder), ReplyError);
  assert.equal(fs.existsSync(path.join(folder, "bad.spec.ts")), false);
  assert.equal(fs.existsSync(path.join(folder, "case.md")), false);
});
