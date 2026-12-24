import assert from "node:assert/strict";
import test from "node:test";
import { applyEdits, composeReply, draftSteps, draftText, mergeRecordings, planFrom, statedValues } from "../src/guide/steps.js";
import { actionsFromWalk } from "../src/script.js";

const app = "https://app.example.test";
const first = {
  screens: [
    { url: `${app}/index.htm`, controls: [{ role: "textbox", name: "Username", testId: "username" }, { role: "textbox", name: "Password", testId: "password" }, { role: "button", name: "Sign in", testId: "signin" }] },
    { url: `${app}/apps.htm`, controls: [{ role: "link", name: "Attendance" }, { role: "link", name: "Help" }] },
    { url: "https://help.example.test/", controls: [{ role: "link", name: "Private" }] },
  ],
  events: [
    { type: "screen", tab: 1, url: `${app}/index.htm`, heading: "Sign in" },
    { type: "fill", tab: 1, role: "textbox", name: "Username", testId: "username", url: `${app}/index.htm` },
    { type: "fill", tab: 1, role: "textbox", name: "Password", testId: "password", secret: true, url: `${app}/index.htm` },
    { type: "click", tab: 1, role: "button", name: "Sign in", testId: "signin", url: `${app}/index.htm` },
    { type: "screen", tab: 1, url: `${app}/apps.htm`, heading: "Apps" },
    { type: "click", tab: 1, role: "link", name: "Attendance", url: `${app}/apps.htm` },
    { type: "click", tab: 1, role: "link", name: "Attendance", url: `${app}/apps.htm` },
    { type: "back", tab: 1, url: `${app}/apps.htm` },
    { type: "tab", tab: 2 },
    { type: "screen", tab: 2, url: "https://help.example.test/", heading: "Help" },
    { type: "click", tab: 2, role: "link", name: "Private", url: "https://help.example.test/" },
  ],
};
const second = {
  screens: [{ url: `${app}/apps.htm`, controls: [{ role: "link", name: "Reports" }, { role: "searchbox", name: "Search" }] }],
  events: [
    { type: "screen", tab: 1, url: `${app}/apps.htm`, heading: "Apps" },
    { type: "fill", tab: 1, role: "searchbox", name: "Search", url: `${app}/apps.htm` },
    { type: "click", tab: 1, role: "link", name: "Reports", url: `${app}/apps.htm` },
    { type: "forward", tab: 1, url: `${app}/apps.htm` },
  ],
};
const keep = new Set([`${app}/index.htm`, `${app}/apps.htm`]);

test("recorded hover, press, double-click, drag and dialog become steps", () => {
  const steps = draftSteps([{
    screens: [{ url: `${app}/apps.htm`, controls: [] }],
    events: [
      { type: "screen", tab: 1, url: `${app}/apps.htm`, heading: "Apps" },
      { type: "hover", tab: 1, role: "button", name: "Help", url: `${app}/apps.htm` },
      { type: "click", tab: 1, role: "menuitem", name: "References", url: `${app}/apps.htm`, trail: [{ role: "button", name: "Help" }] },
      { type: "press", tab: 1, key: "Enter", url: `${app}/apps.htm` },
      { type: "dblclick", tab: 1, role: "link", name: "Attendance", url: `${app}/apps.htm` },
      { type: "drag", tab: 1, role: "button", name: "Card", toRole: "button", toName: "Done", url: `${app}/apps.htm` },
      { type: "click", tab: 1, role: "button", name: "Notify", url: `${app}/apps.htm` },
      { type: "dialog", tab: 1, kind: "alert", message: "Saved", url: `${app}/apps.htm` },
    ],
  }], new Set([`${app}/apps.htm`]));
  assert.deepEqual(steps.map(step => step.text), [
    `Open ${app}/apps.htm.`,
    "Hover the Help button.",
    "Click the References menuitem.",
    "Press Enter.",
    "Double-click the Attendance link.",
    "Drag the Card button to the Done button.",
    "Click the Notify button.",
    "Accept the alert dialog.",
  ]);
});

test("a wizard dropdown keeps the question name even when every question shares the id", () => {
  const steps = draftSteps([{
    screens: [{ url: `${app}/survey.htm`, controls: [] }],
    events: [
      { type: "screen", tab: 1, url: `${app}/survey.htm`, heading: "Staff survey" },
      { type: "select", tab: 1, role: "combobox", name: "How satisfied are you with the tools?", testId: "answer", testAttr: "id", url: `${app}/survey.htm` },
      { type: "click", tab: 1, role: "button", name: "Next", testId: "next", url: `${app}/survey.htm` },
      { type: "select", tab: 1, role: "combobox", name: "Would you recommend this to a colleague?", testId: "answer", testAttr: "id", url: `${app}/survey.htm` },
    ],
  }], new Set([`${app}/survey.htm`]));
  assert.deepEqual(steps.map(step => step.text), [
    `Open ${app}/survey.htm.`,
    "Choose <value> in How satisfied are you with the tools? [answer].",
    "Click the Next button [next].",
    "Choose <value> in Would you recommend this to a colleague? [answer].",
  ]);
});

test("a hover of the same control that is then clicked is not a separate step", () => {
  const steps = draftSteps([{
    screens: [{ url: `${app}/apps.htm`, controls: [] }],
    events: [
      { type: "screen", tab: 1, url: `${app}/apps.htm`, heading: "Apps" },
      { type: "hover", tab: 1, role: "link", name: "Attendance", url: `${app}/apps.htm` },
      { type: "click", tab: 1, role: "link", name: "Attendance", url: `${app}/apps.htm` },
    ],
  }], new Set([`${app}/apps.htm`]));
  assert.deepEqual(steps.map(step => step.text), [
    `Open ${app}/apps.htm.`,
    "Click the Attendance link.",
  ]);
});

test("a click that opened the menu does not invent a hover", () => {
  const steps = draftSteps([{
    screens: [{ url: `${app}/apps.htm`, controls: [] }],
    events: [
      { type: "screen", tab: 1, url: `${app}/apps.htm`, heading: "Apps" },
      { type: "click", tab: 1, role: "button", name: "Help", url: `${app}/apps.htm` },
      { type: "click", tab: 1, role: "menuitem", name: "References", url: `${app}/apps.htm`, trail: [{ role: "button", name: "Help" }] },
    ],
  }], new Set([`${app}/apps.htm`]));
  assert.deepEqual(steps.map(step => step.text), [
    `Open ${app}/apps.htm.`,
    "Click the Help button.",
    "Click the References menuitem.",
  ]);
});

test("a click inside closed menus keeps the hover path in front of the leaf", () => {
  const steps = draftSteps([{
    screens: [{ url: `${app}/apps.htm`, controls: [] }],
    events: [
      { type: "screen", tab: 1, url: `${app}/apps.htm`, heading: "Apps" },
      {
        type: "click", tab: 1, role: "menuitem", name: "Supporting Documents", url: `${app}/apps.htm`,
        trail: [{ role: "button", name: "Help" }, { role: "menuitem", name: "References" }],
      },
    ],
  }], new Set([`${app}/apps.htm`]));
  assert.deepEqual(steps.map(step => step.text), [
    `Open ${app}/apps.htm.`,
    "Hover the Help button.",
    "Hover the References menuitem.",
    "Click the Supporting Documents menuitem.",
  ]);
});

test("draft steps follow what the tester did, per recording, on kept screens only", () => {
  const steps = draftSteps([first, second], keep);
  assert.deepEqual(steps.map(s => s.text), [
    `Open ${app}/index.htm.`,
    "Enter ${QA_USER_ID} in Username [username].",
    "Enter ${QA_PASSWORD} in Password [password].",
    "Click the Sign in button [signin].",
    "Click the Attendance link.",
    "Go back.",
    `Open ${app}/apps.htm.`,
    "Enter <value> in Search.",
    "Click the Reports link.",
    "Go forward.",
  ]);
  assert.deepEqual(steps.map(s => s.id), steps.map((_, i) => `S${i + 1}`));
  const text = draftText(steps, ["rec-a", "rec-b"]);
  assert.match(text, /^Recording 1:\nOn https:\/\/app\.example\.test\/index\.htm \(heading "Sign in"\):\nS1\. Open/);
  assert.match(text, /Recording 2:\nOn https:\/\/app\.example\.test\/apps\.htm \(heading "Apps"\):\nS7\./);
  assert.doesNotMatch(text, /Private|help\.example/);
});

test("a click is kept when the page changed before its controls were saved", () => {
  const url = `${app}/Apps`;
  const merged = mergeRecordings([{
    screens: [{ url, controls: [] }],
    events: [
      { type: "click", role: "link", name: "Post School Outcomes Survey - 2.0 (Test)", url },
    ],
  }]);
  const built = actionsFromWalk({
    steps: [`Open ${url}.`, "Click the Post School Outcomes Survey - 2.0 (Test) link."],
    screens: { screens: merged.screens },
  });
  assert.deepEqual(built.issues, []);
  assert.match(built.lines.join("\n"), /getByRole\('link', \{ name: 'Post School Outcomes Survey - 2\.0 \(Test\)'/);
});

test("a numbered PBI gets its own sign-in placeholders in the draft", () => {
  const steps = draftSteps([first], keep, "7900").map(s => s.text);
  assert.ok(steps.includes("Enter ${QA_USER_ID_7900} in Username [username]."));
  assert.ok(steps.includes("Enter ${QA_PASSWORD_7900} in Password [password]."));
  const built = actionsFromWalk({
    steps,
    screens: { screens: first.screens.filter(s => keep.has(s.url)) },
  });
  assert.deepEqual(built.issues, []);
  assert.match(built.lines.join("\n"), /process\.env\.QA_USER_ID_7900/);
  assert.match(built.lines.join("\n"), /process\.env\.QA_PASSWORD_7900/);
  assert.equal(built.hasLogin, true);
});

test("merged screens keep each control once and every draft step resolves except <value>", () => {
  const merged = mergeRecordings([first, second]);
  const apps = merged.screens.find(s => s.url === `${app}/apps.htm`);
  assert.deepEqual(apps.controls.map(c => c.name), ["Attendance", "Help", "Reports", "Search"]);
  const steps = draftSteps([first, second], keep).map(s => s.text);
  const built = actionsFromWalk({ steps, screens: { screens: merged.screens.filter(s => keep.has(s.url)) }, expected: [], checks: [] });
  assert.deepEqual(built.issues.map(i => i.number), [8]);
  assert.match(built.issues[0].message, /<value>/);
  assert.ok(built.lines.includes(`await page.goto('${app}/apps.htm');`));
  assert.ok(built.lines.includes("await page.goForward();"));
  assert.equal(built.lines.filter(l => l.startsWith("await page.goto(")).length, 2);
});

test("a value the work item states replaces <value>; an unsafe value does not", () => {
  const drafts = draftSteps([second], keep);
  const search = drafts.find(step => step.text.includes("<value>"));
  const named = planFrom(drafts, { stepReview: [{ id: search.id, keep: true, value: "backpack" }] });
  assert.equal(named.find(step => step.id === search.id).text, "Enter backpack in Search.");
  const spoken = planFrom(drafts, {
    stepReview: [{ id: search.id, keep: true, reason: "Tester enters 12345, as given in the work item." }],
  });
  assert.equal(spoken.find(step => step.id === search.id).text, "Enter 12345 in Search.");
  const unsafe = planFrom(drafts, { stepReview: [{ id: search.id, keep: true, value: "${QA_PASSWORD}" }] });
  assert.match(unsafe.find(step => step.id === search.id).text, /<value>/);
  const edited = statedValues(
    [{ id: search.id, text: "Enter kept in Search.", keep: true }],
    { stepReview: [{ id: search.id, value: "backpack" }] },
  );
  assert.equal(edited[0].text, "Enter kept in Search.");
});

test("Copilot marks and additions are suggestions placed beside their anchor", () => {
  const drafts = draftSteps([first], keep);
  const plan = planFrom(drafts, {
    stepReview: [{ id: "S5", keep: false, reason: "Not in the work item" }, { id: "S99", keep: false }],
    addSteps: [{ after: "S4", text: "Click the Help link.", reason: "AC 2" }, { after: "start", text: "Go back." }, { text: "" }],
  });
  assert.deepEqual(plan.map(s => s.id), ["S1", "A2", "S2", "S3", "S4", "A1", "S5", "S6"]);
  assert.equal(plan.find(s => s.id === "S5").keep, false);
  assert.equal(plan.find(s => s.id === "S5").reason, "Not in the work item");
  assert.equal(plan.find(s => s.id === "A1").source, "copilot");
});

test("the tester's edits win; ids and reasons cannot be forged", () => {
  const plan = planFrom(draftSteps([first], keep), { stepReview: [{ id: "S2", keep: false, reason: "r" }] });
  const edited = applyEdits(plan, [
    { id: "S3", text: "Click the Sign in button [signin].", keep: true },
    { id: "S2", text: "Enter ${QA_USER_ID} in Username [username].", keep: true },
    { id: "S3", text: "Duplicate id", keep: true },
    { id: "X1", text: "Click the Help link.", keep: true },
    { text: "Go back.", keep: false, reason: "forged" },
  ]);
  assert.deepEqual(edited.map(s => s.id), ["S3", "S2", "T1", "T2", "T3"]);
  assert.equal(edited[1].reason, "r");
  assert.equal(edited[4].reason, "");
  assert.equal(edited[4].source, "tester");
  assert.throws(() => applyEdits(plan, "nope"));
});

test("expected results follow their step and move up when it is removed", () => {
  const plan = [
    { id: "S1", text: "Open x.", keep: true },
    { id: "S2", text: "Click A.", keep: true },
    { id: "S3", text: "Click B.", keep: false },
    { id: "A1", text: "Go back.", keep: true },
  ];
  const reply = {
    title: "t", expectedResults: [
      { text: "a", source: "pbi", after: "S2" },
      { text: "b", source: "pbi", after: "S3" },
      { text: "c", source: "pbi", after: "A1" },
      { text: "d", source: "pbi" },
    ],
  };
  const composed = composeReply(reply, plan);
  assert.deepEqual(composed.steps, ["Open x.", "Click A.", "Go back."]);
  assert.deepEqual(composed.expectedResults.map(e => e.step), [2, 2, 3, undefined]);
});

test("older replies with written steps still load as a plan", () => {
  const reply = { steps: ["Click the Register link.", "Go back."], expectedResults: [{ text: "x", source: "pbi", step: 2 }] };
  const plan = planFrom([], reply);
  assert.deepEqual(plan.map(s => [s.id, s.keep]), [["C1", true], ["C2", true]]);
  assert.equal(composeReply(reply, plan).expectedResults[0].step, 2);
});

test("each step remembers the page it led to; a new tab is flagged; Toggle-style clicks have none", () => {
  const rec = {
    screens: [],
    events: [
      { type: "screen", tab: 1, url: `${app}/apps.htm`, heading: "" },
      { type: "screen", tab: 1, url: `${app}/apps.htm`, heading: "Apps" },
      { type: "click", tab: 1, role: "button", name: "Menu", url: `${app}/apps.htm` },
      { type: "click", tab: 1, role: "link", name: "Reports", url: `${app}/apps.htm` },
      { type: "screen", tab: 1, url: `${app}/reports.htm`, heading: "Reports" },
      { type: "back", tab: 1, url: `${app}/reports.htm` },
      { type: "screen", tab: 1, url: `${app}/apps.htm`, heading: "Apps" },
      { type: "click", tab: 1, role: "link", name: "Help", url: `${app}/apps.htm` },
      { type: "tab", tab: 2 },
      { type: "screen", tab: 2, url: `${app}/help.htm`, heading: "Help" },
    ],
  };
  const steps = draftSteps([rec], new Set([`${app}/apps.htm`, `${app}/reports.htm`, `${app}/help.htm`]));
  assert.deepEqual(steps.map(s => [s.text, s.lands?.heading, s.lands?.newTab]), [
    [`Open ${app}/apps.htm.`, "Apps", false],
    ["Click the Menu button.", undefined, undefined],
    ["Click the Reports link.", "Reports", false],
    ["Go back.", "Apps", false],
    ["Click the Help link.", "Help", true],
  ]);
});

test("a tick counts only for a page that was seen and not in a new tab; the page comes from the saved plan", () => {
  const plan = [
    { id: "S1", text: "Click A.", keep: true, source: "recording", lands: { url: "u1", heading: "Page A", newTab: false } },
    { id: "S2", text: "Click B.", keep: true, source: "recording", lands: { url: "u2", heading: "Page B", newTab: true } },
    { id: "S3", text: "Click C.", keep: true, source: "recording" },
  ];
  const edited = applyEdits(plan, plan.map(s => ({ id: s.id, text: s.text, keep: true, check: true, lands: { heading: "Forged" } })));
  assert.deepEqual(edited.map(s => s.check), [true, false, false]);
  const composed = composeReply({ title: "t" }, edited);
  assert.deepEqual(composed.seen, [
    { step: 1, text: "Click A.", heading: "Page A", url: "u1", newTab: false, checked: true },
    { step: 2, text: "Click B.", heading: "Page B", url: "u2", newTab: true, checked: false },
  ]);
});

test("approved headings become checks right after their step", () => {
  const screens = { screens: [{ url: `${app}/apps.htm`, controls: [{ role: "link", name: "Reports" }] }] };
  const built = actionsFromWalk({ steps: ["Click the Reports link.", "Go back."], screens, expected: [], checks: [], seen: [{ step: 1, heading: "Reports" }, { step: 9, heading: "Past the end" }] });
  assert.equal(built.assertions, 1);
  const click = built.lines.indexOf("await page.getByRole('link', { name: 'Reports', exact: true }).click();");
  const check = built.lines.indexOf("await expect(page.getByRole('heading', { name: 'Reports', exact: true }).first()).toBeVisible();");
  const back = built.lines.indexOf("await page.goBack();");
  assert.ok(click >= 0 && check === click + 1 && back === check + 1, built.lines.join("\n"));
});
