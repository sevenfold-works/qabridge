import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { guideStore, reviewedScreens } from "../src/guide/store.js";
import {
  changeScreen, checkLines, coverage, createOrganization, mergeGroups, newGroup,
  refreshChecks, splitGroup, suggestSplit, validOrganization,
} from "../src/guide/scenarios.js";
import { tempFolder, write } from "../src/support.js";

const screens = ["Staff", "Sign in", "Applications", "Invoices", "Reports", "Settings", "Sign out"];
const text = `Try the portal.
Acceptance criteria:
Sign in and open Applications.
Visit these applications:
1. Invoices — check the total.
2. Reports — check the filters.
3. Settings — check the options.
Return to Applications after each visit.
Sign out.`;
const create = () => createOrganization(checkLines(text), screens);

test("the portal plan shares one return check but gives each application its own setup", () => {
  assert.equal(suggestSplit(text), true);
  assert.equal(suggestSplit("Open the invoice."), false);
  const plan = create();
  assert.equal(plan.checks.length, 6);
  assert.deepEqual(plan.groups.map(g => g.name), ["Sign in", "Invoices", "Reports", "Settings", "Sign out"]);
  assert.deepEqual(plan.groups[0].screens, plan.screenIds.slice(0, 3));
  for (const [i, group] of plan.groups.slice(1, 4).entries()) {
    assert.deepEqual(group.checks, [plan.checks[i + 1].id, plan.checks[4].id]);
    assert.deepEqual(group.screens, [...plan.screenIds.slice(0, 3), plan.screenIds[3 + i]]);
    assert.match(group.setup, /Sign in separately. Open Applications/);
    assert.ok(group.setup.includes(group.name));
  }
  assert.match(plan.groups.at(-1).setup, /^Sign in/);
  assert.deepEqual(coverage(plan), []);
  assert.ok(validOrganization(plan, screens, false));
});

test("Back checks belong to the application they leave, even after a split or reorder", () => {
  const acceptance = `Sign in. Selecting the first link, Invoices, opens a page.
    Clicking Back returns to Applications with Reports visible.
    Selecting the second link, Reports, opens the report. Sign out.`;
  const plan = createOrganization(checkLines("Description", acceptance), screens);
  const invoice = plan.groups[1];
  const back = plan.checks[2].id;
  assert.deepEqual(invoice.checks, [plan.checks[1].id, back]);
  assert.equal(splitGroup(plan, invoice, "Invalid", invoice.checks), false);
  assert.equal(splitGroup(plan, invoice, "Return", [back]), true);
  const separate = plan.groups[2];
  assert.deepEqual(separate.checks, [back]);
  assert.match(separate.setup, /choose Invoices/);
  assert.deepEqual(separate.screens, invoice.screens);
  plan.groups.reverse();
  assert.deepEqual(separate.checks, [back]);
  assert.deepEqual(coverage(plan), []);
});

test("merge keeps shared checks and screens once and preserves the selected scenario ID", () => {
  const plan = create();
  const [, invoices, reports] = plan.groups;
  mergeGroups(plan, reports, invoices, "Finance");
  assert.equal(plan.selected, reports.id);
  assert.equal(plan.groups.length, 4);
  assert.equal(reports.checks.length, 3);
  assert.equal(reports.screens.length, 5);
  assert.deepEqual(coverage(plan), []);
  assert.ok(validOrganization(plan, screens, false));
});

test("gaps and missing setup block separate scenarios but never discard a paused split", () => {
  const plan = create();
  plan.editing = false;
  plan.groups[1].checks = [];
  plan.groups.push(newGroup("Extra", []));
  assert.deepEqual(coverage(plan), ["Unassigned checks: 2", "Scenario 2 needs checks", "Scenario 6 needs checks and screens and a starting point"]);
  assert.ok(validOrganization(plan, screens, false));
  assert.equal(validOrganization(plan, screens, true), false);
  plan.mode = "one";
  assert.ok(validOrganization(plan, screens, true));
  assert.deepEqual(coverage(plan), []);
  plan.mode = "many";
  assert.equal(plan.groups.length, 6);
  assert.equal(coverage(plan).length, 3);
});

test("screen references follow a move or rename, never a new screen at the same position", () => {
  const plan = create();
  const invoice = plan.screenIds[3];
  const route = plan.groups[1].screens;
  changeScreen(plan, 3, 4);
  assert.equal(plan.screenIds[4], invoice);
  assert.ok(route.includes(invoice));
  assert.equal(plan.needsReview, true);
  changeScreen(plan, 4, null);
  changeScreen(plan);
  assert.ok(!plan.groups[1].screens.includes(invoice));
  assert.ok(!plan.groups[1].screens.includes(plan.screenIds.at(-1)));
  assert.ok(validOrganization(plan, screens, false));
  plan.groups[1].screens.push(invoice);
  assert.equal(validOrganization(plan, screens, false), false);
});

test("edits keep unchanged checks by identity and leave new requirements unassigned", () => {
  const plan = create();
  const [first, removed, keep] = plan.checks;
  refreshChecks(plan, [keep.text, first.text, "New requirement", ...plan.checks.slice(3).map(c => c.text)]);
  assert.equal(plan.checks[0].id, keep.id);
  assert.ok(plan.groups[2].checks.includes(keep.id));
  assert.ok(!plan.groups[1].checks.includes(removed.id));
  assert.deepEqual(coverage(plan), ["Unassigned checks: 3"]);
});

test("the file store preserves incomplete plans, refuses a false review and invalidates external changes", t => {
  const cwd = path.dirname(tempFolder("pbi"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const folder = path.join(cwd, "pbi", "pbi-42");
  const store = guideStore(cwd);
  const organization = create();
  organization.selected = organization.groups[2].id;
  const setup = organization.groups[2].setup;
  organization.groups[2].setup = "";
  store.save({ ...store.open("42"), screens, text, organization });
  const draft = store.open("42");
  assert.deepEqual(draft.organization, organization);
  assert.equal(reviewedScreens(folder, text), null);
  draft.organization.editing = false;
  assert.throws(() => store.save({ ...draft, reviewed: true }), /starting points/);
  draft.organization.groups[2].setup = setup;
  store.save({ ...draft, reviewed: true });
  assert.deepEqual(reviewedScreens(folder, text), screens);
  write(folder, "pbi.txt", text + "\nNew check.");
  const reopened = store.open("42");
  assert.equal(reopened.reviewed, false);
  assert.equal(reopened.organization.needsReview, true);
  assert.equal(reopened.organization.selected, organization.selected);
});
