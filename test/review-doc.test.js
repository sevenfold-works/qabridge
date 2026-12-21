import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { flowService } from "../src/guide/flow.js";
import { applyReview, parseReview, reviewDocx, reviewText, textFromUpload } from "../src/review-doc.js";
import { tempFolder } from "../src/support.js";

const plan = [
  { id: "S1", text: "Hover the Help button.", keep: true },
  { id: "S2", text: "Click the References menuitem.", keep: true },
];

test("the review document keeps STEP ids and round-trips through Word", () => {
  const text = reviewText("123", plan);
  assert.match(text, /STEP-001 \| keep \| Hover the Help button\./);
  assert.match(text, /Unverified/);
  const parsed = parseReview(textFromUpload("review.docx", reviewDocx(text)));
  assert.deepEqual(parsed.map(item => item.code), ["STEP-001", "STEP-002"]);
  const edited = parseReview("STEP-001 | skip | Hover the Help button.\nSTEP-002 | keep | Click the Docs link.");
  const next = applyReview(plan, edited);
  assert.equal(next[0].keep, false);
  assert.equal(next[1].text, "Click the Docs link.");
});

test("a document with no STEP lines is refused", () => {
  assert.throws(() => parseReview("Click Save."), /STEP/);
});

test("uploading an edited review document clears approval until the case is built again", async t => {
  const cwd = path.dirname(tempFolder("pbi"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const folder = path.join(cwd, "pbi", "pbi-55");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, "pbi.txt"), "Open the app.\n");
  fs.writeFileSync(path.join(folder, "recording.json"), `${JSON.stringify({ draft: plan }, null, 2)}\n`);
  fs.writeFileSync(path.join(folder, "steps.json"), `${JSON.stringify({ steps: plan }, null, 2)}\n`);
  fs.writeFileSync(path.join(folder, "case.md"), "case\n");
  fs.writeFileSync(path.join(folder, "55.spec.ts"), "spec\n");
  fs.writeFileSync(path.join(folder, "approved.json"), `${JSON.stringify({ hash: "old" })}\n`);
  const flow = flowService({ browser: {}, cwd });
  t.after(() => flow.close());
  const state = await flow.command({
    action: "importDoc",
    id: "55",
    name: "review.txt",
    raw: "STEP-001 | keep | Hover the Help button.\nSTEP-002 | skip | Click the References menuitem.\n",
  });
  assert.equal(state.approved, false);
  assert.equal(state.case, null);
  const steps = JSON.parse(fs.readFileSync(path.join(folder, "steps.json"), "utf8")).steps;
  assert.equal(steps[1].keep, false);
  await assert.rejects(flow.command({ action: "approve", id: "55", hash: "old" }), /no test script|Review them again/);
});
