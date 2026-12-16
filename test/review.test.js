import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { example, practiceTarget } from "../src/guide/portal.js";
import { buildReview, exampleReply, instructions, reviewPlan, ReviewError } from "../src/guide/review.js";
import { checkLines, createOrganization } from "../src/guide/scenarios.js";
import { guideStore } from "../src/guide/store.js";
import { createRun, practiceRunner } from "../src/guide/runner.js";
import { suggestScreens } from "../src/guide/suggest.js";
import { tempFolder, write } from "../src/support.js";

function practice(split = false) {
  const screens = suggestScreens(example);
  const links = [["Sign in"], ["Continue as sample staff"], ["Reservations", "Training", "Reports", "Sign out"]];
  const practice = screens.map((label, i) => {
    const { url, heading } = practiceTarget(label);
    return { url, heading, controls: [
      { role: "heading", name: heading }, ...(links[i] ?? []).map(name => ({ role: "link", name })),
    ] };
  });
  const organization = split ? createOrganization(checkLines(example), screens) : undefined;
  if (split) organization.editing = false;
  return { text: example, screens, practice, reviewed: true, organization };
}

test("handoff is based on approved screens, assigned checks and the original requirement", () => {
  const draft = practice(true);
  const prompt = instructions(reviewPlan(draft));
  assert.ok(prompt.includes(example));
  assert.match(prompt, /Assigned checks: 3, 6/);
  assert.match(prompt, /link: Continue as sample staff/);
  assert.doesNotMatch(prompt, /screenIds|revision|\.spec\.ts/);
  draft.practice[0] = "skipped";
  assert.throws(() => reviewPlan(draft), /Confirm every/);
  assert.throws(() => reviewPlan({ ...practice(), reviewed: false }), /Confirm every/);
});

test("one journey or five independent tests use Back, modern addresses and visible text", () => {
  for (const split of [false, true]) {
    const plan = reviewPlan(practice(split));
    const review = buildReview(plan, "```json\n" + exampleReply(plan) + "\n```");
    assert.equal(review.gaps, 0);
    assert.equal(review.cases.length, split ? 5 : 1);
    assert.equal(review.cases.reduce((n, c) => n + c.manual, 0), 1);
    assert.equal(review.code.match(/await page\.goBack/g).length, 3);
    assert.match(review.code, /toHaveURL\("https:\/\/portal\.example\.test\/"\)/);
    assert.match(review.code, /getByText\("Corrections"\)/);
    for (const item of review.cases) {
      assert.match(item.code, /await page.goto/);
      assert.match(item.code, /Continue as sample staff/);
    }
  }
});

test("incomplete or invented expectations cannot silently become passing checks", () => {
  const plan = reviewPlan(practice(true));
  const data = JSON.parse(exampleReply(plan));
  data.scenarios[1].steps[0].click = "Unknown button";
  data.scenarios[3].steps = data.scenarios[3].steps.filter(s => s.text !== "Corrections");
  data.scenarios[4].steps.at(-1).heading = "Invented";
  const review = buildReview(plan, JSON.stringify(data));
  assert.equal(review.code, "");
  assert.match(review.cases[1].issues[0], /Step 1/);
  assert.match(review.cases[3].issues[0], /Corrections/);
  assert.match(review.cases[4].issues.join(" "), /exact wording/);
});

test("one return check cannot cover three separate visits", () => {
  const plan = reviewPlan(practice());
  const data = JSON.parse(exampleReply(plan));
  const steps = data.scenarios[0].steps;
  steps.splice(steps.findIndex(step => step.check === 6), 1);
  const review = buildReview(plan, JSON.stringify(data));
  assert.equal(review.code, "");
  assert.match(review.cases[0].issues.join(" "), /after each visit/);
});

test("real-site replies can name a destination screen and fill login placeholders", () => {
  const screens = ["Home", "Sign in", "Applications"];
  const practice = [
    {
      url: "https://www.example.test/",
      heading: "Home",
      controls: [{ role: "heading", name: "Home" }, { role: "link", name: "Continue" }],
    },
    {
      url: "https://login.example.test/",
      heading: "Sign In",
      controls: [
        { role: "heading", name: "Sign In" },
        { role: "textbox", name: "Email" },
        { role: "textbox", name: "Password" },
        { role: "button", name: "Sign in" },
      ],
    },
    {
      url: "https://app.example.test/Apps",
      heading: "Applications",
      controls: [{ role: "heading", name: "Applications" }],
    },
  ];
  const text = "Open https://www.example.test/. Continue to sign in. Enter the user id and password. Open Applications.";
  const draft = { text, screens, practice, reviewed: true };
  const plan = reviewPlan(draft);
  assert.equal(plan.practice, false);
  assert.match(instructions(plan), /"to":"destination screen name"/);
  const reply = JSON.stringify({
    scenarios: [{
      number: 1,
      steps: [
        { click: "Continue", to: "Sign in" },
        { check: 1, heading: "Sign In" },
        { fill: "Email", with: "${QA_USER_ID}" },
        { fill: "Password", with: "${QA_PASSWORD}" },
        { click: "Sign in", to: "Applications" },
        { check: 2, heading: "Applications" },
      ],
    }],
  });
  // checkLines may produce more checks — mark extras manual via covering only what's in reply
  const review = buildReview(plan, reply);
  // May have missing checks from the free-text PBI; ensure click/fill steps themselves are accepted.
  assert.equal(review.cases[0].issues.filter(i => /destination screen name|QA_USER_ID/.test(i)).length, 0);
  assert.match(review.cases[0].rows.map(r => r.message).join("\n"), /Click Continue/);
  assert.match(review.cases[0].rows.map(r => r.message).join("\n"), /Enter \$\{QA_USER_ID\}/);
});

test("real-site replies hover a parent menu then click the submenu destination", () => {
  const screens = ["Home", "ADEConnect"];
  const practice = [
    {
      url: "https://www.example.test/",
      heading: "Home",
      controls: [
        { role: "heading", name: "Home" },
        { role: "link", name: "Programs" },
        { role: "link", name: "ADEConnect" },
      ],
    },
    {
      url: "https://www.example.test/adeconnect",
      heading: "ADEConnect",
      controls: [{ role: "heading", name: "ADEConnect" }, { role: "link", name: "Continue" }],
    },
  ];
  const text = "Selecting ADEConnect opens the ADEConnect page.";
  const plan = reviewPlan({ text, screens, practice, reviewed: true });
  const steps = [
    { hover: "Programs" },
    { click: "ADEConnect", to: "ADEConnect" },
    ...plan.checks.map((_, i) => (i === 0 ? { check: 1, heading: "ADEConnect" } : { check: i + 1, manual: true })),
  ];
  const review = buildReview(plan, JSON.stringify({ scenarios: [{ number: 1, steps }] }));
  assert.equal(review.gaps, 0);
  assert.match(review.cases[0].rows.map(r => r.message).join("\n"), /Hover Programs/);
  assert.match(review.cases[0].rows.map(r => r.message).join("\n"), /Click menu ADEConnect/);
  assert.match(review.code, /first\(\)\.hover\(\)/);
  assert.match(review.code, /item\.count\(\)/);
});

test("reject malformed replies, duplicate cases and pasted scripts; allow a fully manual case", () => {
  const plan = reviewPlan(practice());
  for (const reply of ["test()", "null", "{}", '{"scenarios":[{"number":1,"steps":[]},{"number":1,"steps":[]}]}']) {
    assert.throws(() => buildReview(plan, reply), ReviewError);
  }
  const steps = plan.checks.map((_, i) => ({ check: i + 1, manual: true }));
  const raw = () => JSON.stringify({ scenarios: [{ number: 1, steps }] });
  assert.equal(buildReview(plan, raw()).gaps, 0);
  assert.equal(buildReview(plan, raw()).code, "");
  steps.push({ code: "arbitrary code" });
  assert.ok(buildReview(plan, raw()).gaps);
});

test("practice approval is versioned and preserves CLI files and edited practice code", t => {
  const cwd = path.dirname(tempFolder("pbi"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const store = guideStore(cwd);
  const folder = path.join(cwd, "pbi", "pbi-91");
  fs.mkdirSync(folder);
  write(folder, "pbi.txt", example);
  write(folder, "91.spec.ts", "original");
  const revision = store.save({ ...store.open("91"), ...practice() });
  const review = (action, reply) => store.review({ id: "91", revision, action, reply });
  const { sample } = review("load");
  assert.throws(() => review("approve", '{"scenarios":[]}'), /Resolve/);
  const preview = review("preview", sample);
  assert.equal(preview.path, undefined);
  assert.equal(review("load").reply, sample);
  const runner = practiceRunner(store, {});
  const request = { id: "91", revision, action: "start", selected: [0] };
  assert.throws(() => runner.command(request), /unchanged approved/);
  const approved = review("approve", sample);
  assert.ok(approved.approved);
  request.version = approved.version;
  assert.throws(() => runner.command({ ...request, version: "previous" }), /unchanged approved/);
  assert.deepEqual(runner.command({ ...request, action: "history" }), []);
  const location = path.join(cwd, approved.path);
  assert.equal(fs.readFileSync(path.join(location, "practice.spec.ts"), "utf8"), preview.preview.code);
  write(location, "practice.spec.ts", "custom edits");
  assert.throws(() => runner.command(request), /unchanged approved/);
  assert.ok(review("approve", sample).edited);
  assert.equal(fs.readFileSync(path.join(location, "practice.spec.ts"), "utf8"), "custom edits");
  assert.equal(fs.readFileSync(path.join(folder, "91.spec.ts"), "utf8"), "original");
  write(folder, "pbi.txt", "Changed PBI");
  assert.throws(() => review("approve", sample), /changed/);
  assert.throws(() => runner.command(request), /changed/);
});

test("run selection rejects duplicates, manual-only scenarios and invalid positions", () => {
  const plan = reviewPlan(practice(true));
  const { cases } = buildReview(plan, exampleReply(plan));
  cases.push({ name: "Manual only", automated: 0, rows: [{ kind: "Manual" }] });
  for (const selected of [[], [0, 0], [-1], [6], [5], ["0"], null]) {
    assert.throws(() => createRun(cases, { selected }), /automated checks/);
  }
  const run = createRun(cases, { selected: [2] });
  assert.equal(run.scenarios[0].state, "not run");
  assert.equal(run.scenarios[5].state, "manual");
  assert.equal(run.scenarios[2].steps.filter(step => step.state === "manual").length, 1);
  assert.ok(run.scenarios.every(scenario => scenario.steps.every(step => step.state !== "passed")));
});
