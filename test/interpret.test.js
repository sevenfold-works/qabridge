import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { tempFolder } from "../src/support.js";
import { example, origin, practiceTarget } from "../src/guide/portal.js";
import { guideStore } from "../src/guide/store.js";
import { importSuggestions, interpret, journeyFrom } from "../src/guide/interpret.js";

const draft = { id: "99", text: example };
function recording() {
  const events = [];
  const emit = event => events.push({ ...event, id: events.length + 1, tab: 1, frame: 1 });
  const visit = (label, name = label) => {
    if (events.length) emit(name ? { type: "click", name, role: "link" } : { type: "back" });
    const { heading, url } = practiceTarget(label);
    emit({ type: "state", heading, url, summary: label === "Reports" ? "Attendance · Enrollment · Administration" : "" });
  };
  visit("Staff portal");
  visit("Sign in");
  visit("Applications", "Continue as sample staff");
  for (const app of ["Reservations", "Training", "Reports"]) {
    visit(app);
    visit("Applications", null);
  }
  visit("Sign out");
  return events;
}
const journey = journeyFrom(recording());

test("four required options remain four even when the demonstration has three", () => {
  const { checks, preview, suggested } = interpret(draft, journey);
  assert.deepEqual(checks[5].events, [9, 13, 17]);
  assert.equal(checks[3].manual, true);
  assert.match(checks[4].notes.join(" "), /Missing “Corrections”.*observed 3/);
  assert.match(preview.code, /toHaveCount\(4\)/);
  assert.match(preview.markdown, /Report option: Corrections \[event 15\]/);
  assert.equal(preview.cases[0].rows.filter(r => r.kind === "Automated").every(r => r.event && r.check), true);
  const split = interpret(draft, journey, { groups: suggested });
  assert.equal(split.preview.cases.length, 5);
  assert.equal(split.preview.gaps, 0);
  assert.equal(split.preview.code.match(/page\.goBack/g).length, 3);
  assert.equal(split.preview.code.match(/Continue as sample staff/g).length, 5);
  assert.doesNotMatch(split.preview.cases[4].code, /Training|Reports|Reservations/);
  const changed = interpret({ ...draft, text: example.replace("Corrections", "Expenses") }, journey);
  assert.match(changed.preview.code, /Expenses/);
  assert.doesNotMatch(changed.preview.code, /Corrections/);
  const unclear = interpret({ ...draft, text: example.replace("all four", "all five") }, journey);
  assert.equal(unclear.checks[4].manual, true);
  assert.doesNotMatch(unclear.preview.code, /toHaveCount/);
});

test("missing or unsupported visits are not treated as automated coverage", () => {
  const early = interpret(draft, journeyFrom(recording().slice(0, 7)));
  assert.ok(early.checks[4].manual && early.checks[5].manual);
  assert.match(early.checks[4].notes.join(" "), /No matching visit/);
  const negative = interpret({ ...draft, text: "Reports must not show the heading “Reports”." }, journey);
  assert.equal(negative.preview.code, "");
  for (const event of [{ type: "gap", reason: "Ambiguous" }, { type: "state", tab: 2 }, { type: "fill" }, { type: "back" }]) {
    const result = interpret(draft, journeyFrom([...recording(), { tab: 1, id: 20, ...event }]));
    assert.ok(result.preview.gaps);
    assert.equal(result.preview.code, "");
  }
});

test("AI may group and link existing checks but cannot author actions, expectations or approval", () => {
  const model = interpret(draft, journey);
  const reply = { key: model.key, groups: model.suggested, links: [[5, 15]], questions: ["Which account details?"] };
  const apply = edits => importSuggestions(JSON.stringify({ ...reply, ...edits }), model);
  for (const invalid of [{ key: "other" }, { approved: true }, { code: "test()" }, { groups: [] },
    { groups: [{ name: "Incomplete", checks: [1] }] }, { links: [[6, 13]] }, { links: [[3, 4000]] },
    { links: [[2, 5], [2, 7]] }, { expected: ["Three options"] }, { questions: [{}] }]) {
    assert.throws(() => apply(invalid));
  }
  const proposal = apply({});
  assert.equal(proposal.links[5], 15);
  assert.match(interpret(draft, journey, proposal).preview.code, /Corrections/);
  assert.throws(() => importSuggestions("test()", model));
});

test("discard leaves no recording, approval binds the PBI, recorded steps and saved files", t => {
  const cwd = path.dirname(tempFolder());
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const store = guideStore(cwd);
  const revision = store.save({ ...draft, screens: [], revision: null });
  const input = { id: draft.id, revision };
  const review = (action, events) => store.recorded({ ...input, action }, events);
  const run = version => store.approvedRun({ ...input, version, recording: true });
  review("preview", recording());
  review("discard");
  assert.throws(() => review("approve"), /Start a new recording/);
  assert.equal(review("load"), null);
  review("preview", recording());
  assert.throws(() => run("unapproved"), /unchanged/);
  assert.throws(() => store.recorded({ ...input, action: "approve", edits: { manual: [5] } }), /Review these changes/);
  const approved = review("approve");
  assert.equal(approved.approved, true);
  assert.equal(run(approved.version).practice, true);
  assert.equal(review("load").version, approved.version);
  const dir = path.join(cwd, approved.path);
  fs.appendFileSync(path.join(dir, "practice.spec.ts"), "// edited\n");
  assert.throws(() => run(approved.version), /unchanged/);
  assert.equal(review("approve").edited, true);
  fs.writeFileSync(path.join(cwd, "pbi", "pbi-99", "pbi.txt"), `Different ${origin}`);
  assert.throws(() => review("approve"), /changed/);
});
