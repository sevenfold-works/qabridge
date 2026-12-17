import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { matches, origin, practiceTarget, validPractice } from "../src/guide/portal.js";
import { DraftError, guideStore } from "../src/guide/store.js";
import { tempFolder, write } from "../src/support.js";

const training = {
  url: `${origin}/training`,
  heading: "Training",
  controls: [{ role: "heading", name: "Training" }, { role: "button", name: "View account details" }],
};

test("a practice match requires both the expected address and the visible heading", () => {
  const target = practiceTarget("Training");
  assert.ok(matches(target, training));
  assert.equal(matches(target, { ...training, url: `${origin}/reports` }), false);
  assert.equal(matches(target, { ...training, heading: "Account details" }), false);
  assert.equal(matches(practiceTarget("Account details"), training), false);
  assert.equal(matches(practiceTarget("Unknown"), training), false);
  assert.equal(matches(target, null), false);
});

test("only confirmations for the right screen with a captured heading count", () => {
  assert.ok(validPractice([null, training, "skipped"], ["Sign in", "Training", "Reports"]));
  assert.equal(validPractice([training], ["Reports"]), false);
  assert.equal(validPractice([{ ...training, controls: [] }], ["Training"]), false);
  assert.equal(validPractice([training], ["Training", "Sign out"]), false);
});

test("real-site confirmations can reuse labels that exist on the sample portal", () => {
  const signIn = {
    url: "https://fs.azed.gov/adfs/ls/?wtrealm=https%3A%2F%2Fadeconnect.azed.gov%2F",
    heading: "Sign In",
    controls: [{ role: "heading", name: "Sign In" }, { role: "button", name: "Sign in" }],
  };
  const apps = {
    url: "https://adeconnect.azed.gov/Apps",
    heading: "Applications",
    controls: [{ role: "heading", name: "Applications" }, { role: "link", name: "Assessments" }],
  };
  assert.ok(validPractice([signIn, apps, null], ["Sign in", "Applications", "Assessments"]));
  assert.equal(validPractice([{ ...signIn, url: `${origin}/sign-in`, heading: "Wrong" }], ["Sign in"]), false);
});

test("practice progress survives restart but not a change to the source PBI", t => {
  const cwd = path.dirname(tempFolder("pbi"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const store = guideStore(cwd);
  const folder = path.join(cwd, "pbi", "pbi-41");
  const draft = {
    ...store.open("41"), text: `Visit ${origin}. Open Training. Sign out.`,
    screens: ["Training", "Sign out"], practice: [training, "skipped"], reviewed: true,
  };
  assert.throws(() => store.save({ ...draft, practice: [null, training] }), DraftError);
  store.save(draft);
  assert.deepEqual(guideStore(cwd).open("41").practice, draft.practice);
  assert.deepEqual(fs.readdirSync(folder).sort(), ["pbi.txt", "screen-plan.json"]);
  write(folder, "pbi.txt", "Use another portal.");
  assert.equal(store.open("41").practice, undefined);
  assert.equal(store.open("41").reviewed, false);
});
