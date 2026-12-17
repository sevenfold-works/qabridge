import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { inspect } from "../src/folder.js";
import { guideStore, DraftError, reviewedScreens } from "../src/guide/store.js";
import { suggestScreens } from "../src/guide/suggest.js";
import { pbiPath } from "../src/paths.js";
import { record } from "../src/record.js";
import { readyTexts, tempFolder, write } from "../src/support.js";

function fixture(t) {
  const cwd = path.dirname(tempFolder("pbi"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const store = guideStore(cwd);
  const folder = pbiPath("42", cwd);
  return { folder, store, draft: { ...store.open("42"), text: "Open the Orders page.", screens: ["Orders"] } };
}

test("screen suggestions follow the visit order without guessing addresses or recording actions", () => {
  assert.deepEqual(suggestScreens(`Start at www.example.gov. Open Staff Portal and sign in.
    Go to Applications and check the first three links:
    1. Reservations — check the heading.
    2. Training — check the prompt.
    3. Reports — verify all four options.
    Return to Applications after each visit. Click the Back button. Sign out.`), [
    "www.example.gov", "Staff Portal", "Sign in", "Applications", "Reservations", "Training", "Reports", "Sign out",
  ]);
  assert.deepEqual(suggestScreens(`Visit https://portal.example.test/home?account=123#start.
    Open the Invoice page. Click Save. The confirmation page shows the total.
    Selecting the second link, Training (Staff), opens example.test/edit and shows a prompt.
    Clicking the browser's Back button returns to Applications.`), [
    "https://portal.example.test/home", "Invoice page", "confirmation page", "Training (Staff)",
  ]);
  assert.deepEqual(suggestScreens("The amount must be positive."), []);
});

test("a signed-in checkpoint follows sign-in even when described later in the PBI", () => {
  assert.deepEqual(suggestScreens(`Open the Staff portal. Sign in and open Applications. Sign out.
    After sign-in, the Staff portal navigation bar shows Applications and Account.`), [
    "Staff portal", "Sign in", "Staff portal navigation bar", "Applications", "Sign out",
  ]);
});

test("drafts preserve names and order, and only reviewed screens guide collection", async t => {
  const { folder, store, draft } = fixture(t);
  const screens = ["Order history", "Order details"];
  store.save({ ...draft, screens, manual: true });
  assert.deepEqual(store.list(), ["42"]);
  assert.equal(inspect(folder).action, "record");
  assert.equal(reviewedScreens(folder, draft.text), null);
  const saved = store.open("42");
  assert.equal(saved.manual, true);
  assert.deepEqual(saved.screens, screens);
  store.save({ ...saved, reviewed: true });
  assert.equal(store.open("42").reviewed, true);
  const output = [];
  await record(folder, { env: {}, log: line => output.push(line), collect: () => ({ pages: [] }) });
  assert.deepEqual(output.filter(line => line.startsWith("- ")), ["- Order history", "- Order details"]);
  assert.equal(fs.existsSync(path.join(folder, "screens.json")), false);
});

test("editing a work item outside the guide keeps the old plan but requires review", t => {
  const { folder, store, draft } = fixture(t);
  store.save({ ...draft, reviewed: true });
  write(folder, "pbi.txt", "Open a different page.");
  const changed = store.open("42");
  assert.equal(changed.reviewed, false);
  assert.equal(changed.stale, true);
  assert.equal(reviewedScreens(folder, changed.text), null);
  assert.deepEqual(changed.screens, draft.screens);
});

test("stale saves, blank screens and invalid numbers are rejected", t => {
  const { store, draft } = fixture(t);
  for (const id of ["", "../42", "1a", "42/2"]) assert.throws(() => store.open(id), DraftError);
  for (const screens of [[], [" "], ["one\ntwo"]]) {
    assert.throws(() => store.save({ ...draft, screens, reviewed: true }), DraftError);
  }
  store.save(draft);
  assert.throws(() => store.save({ ...draft, text: "Accidental replacement" }), DraftError);
  assert.equal(store.open("42").text, draft.text);
});

test("a plan can be saved for a legacy PBI without changing its original files or test", t => {
  const { folder, store } = fixture(t);
  fs.mkdirSync(folder);
  readyTexts(folder);
  write(folder, "42.spec.ts", "hand edited");
  const existing = store.open("42");
  assert.ok(existing.split && existing.generated);
  assert.throws(() => store.save({ ...existing, text: "New requirement" }), DraftError);
  store.save({ ...existing, screens: ["Orders"], reviewed: true });
  assert.equal(fs.readFileSync(path.join(folder, "42.spec.ts"), "utf8"), "hand edited");
  assert.equal(fs.existsSync(path.join(folder, "pbi.txt")), false);
  assert.equal(store.open("42").text, existing.text);
});
