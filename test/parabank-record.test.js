import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { chromium } from "playwright";
import { tempFolder } from "../src/support.js";
import { readPbi } from "../src/folder.js";
import { createRecorder } from "../src/guide/recorder.js";
import { bankRoot, bankStart, recordingTarget } from "../src/guide/record-target.js";
import { bankJourney, bankLabels, bankRequestAllowed, bankReview } from "../src/guide/parabank.js";
import { guideStore } from "../src/guide/store.js";

const sample = readPbi("pbi/pbi-12926");

test("only a supported PBI and explicit confirmation can start a live recording", async () => {
  assert.equal(recordingTarget(sample.text), "parabank");
  assert.equal(recordingTarget("https://portal.example.test."), "practice");
  for (const text of ["No site", "http://parabank.parasoft.com/parabank/index.htm",
    "https://parabank.parasoft.com.example.test/parabank/", `${bankStart}?private=1`,
    `${bankStart} https://portal.example.test`, "https://outside.example.test/"]) {
    assert.equal(recordingTarget(text), null);
  }
  assert.ok(bankRequestAllowed(`${bankRoot}styles/site.css`));
  assert.ok(!bankRequestAllowed("https://outside.example.test/parabank/index.htm"));
  assert.ok(!bankRequestAllowed(`${bankRoot}../other/`));
  const recorder = createRecorder({ newContext() { assert.fail("Browser must not launch"); } });
  await assert.rejects(recorder.start({ target: "parabank" }), /authorized/);
  await assert.rejects(recorder.start({ target: bankStart, authorized: true }), /authorized/);
});

test("offline ParaBank fixture captures approved headings and clicks without form values, paragraphs or URL parameters", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  // Fulfil the two pages inside Chromium. Network stays off even on test failure.
  const recorder = createRecorder({
    async newContext(options) {
      assert.equal(options.offline, false);
      const context = await browser.newContext({ ...options, offline: true });
      const newPage = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await newPage();
        await page.route(`${bankRoot}**`, route => route.fulfill({
          contentType: "text/html",
          body: route.request().url() === bankStart
            ? `<main><h2>Customer Login</h2><input name="username"><input type="password">
                <input type="submit" value="Log In" onclick="location.href='overview.htm;private=omit-path?user=omit-query#omit-fragment'"></main>`
            : `<div id="rightPanel"><h1>Accounts Overview</h1><p>omit-balance</p>
                <input type="button" value="Update Profile" onclick="document.querySelector('h1').innerText='Update Profile'"></div>`,
        }));
        return page;
      };
      return context;
    },
  });
  const page = await recorder.start({ target: "parabank", authorized: true });
  page.setDefaultTimeout(4000);
  await page.fill("[name=username]", "omit-user");
  await page.fill("[type=password]", "omit-password");
  await page.getByRole("button", { name: "Log In" }).click();
  await page.getByRole("button", { name: "Update Profile" }).click();
  await page.goBack();
  await recorder.pause();
  await page.evaluate(() => document.querySelector("h2").innerText = "omit-paused");
  await recorder.resume();
  await assert.rejects(page.goto("https://outside.example.test/omit-private"));
  const events = await recorder.stop();
  assert.doesNotMatch(JSON.stringify(events), /omit-|private=|username|password/);
  const journey = bankJourney(events);
  assert.deepEqual(journey.visits.slice(0, 4).map(v => v.heading),
    ["Customer Login", "Accounts Overview", "Update Profile", "Customer Login"]);
  assert.equal(journey.visits[1].url, `${bankRoot}overview.htm`);
  assert.equal(journey.visits[3].action.type, "back");
  assert.match(journey.gaps.join(), /Outside/);
  const review = bankReview({ ...sample, id: "12926" }, journey);
  assert.equal(review.checks.length, 10);
  assert.deepEqual(review.checks[0].notes, []);
  assert.match(review.checks[1].notes.join(), /No matching/);
  assert.match(review.checks[8].notes.join(), /expected “Profile Updated”/);
  assert.equal(review.prompt, "");
  assert.equal(review.preview.code, "");
});

test("a saved ParaBank case never includes private PBI details and cannot run", t => {
  const cwd = path.dirname(tempFolder());
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const store = guideStore(cwd);
  const id = "901";
  const text = `Application URL: ${bankStart}\nPrivate details: omit-description\nAcceptance criteria\n${sample.acceptance}\nOther: omit-note`;
  const revision = store.save({ id, revision: null, text, screens: [] });
  const input = { id, revision };
  const events = [{ type: "state", id: 1, tab: 1, url: bankStart, heading: "Customer Login" }];
  const preview = store.recorded({ ...input, action: "preview" }, events);
  assert.equal(preview.checks.length, 10);
  assert.doesNotMatch(JSON.stringify(preview), /omit-/);
  assert.throws(() => store.recorded({ ...input, action: "import", raw: "{}" }), /manual review/);
  for (const edits of [{ links: { 1: 99 } }, { links: { 55: 1 } }, { code: "ignored" }]) {
    assert.throws(() => store.recorded({ ...input, action: "preview", edits }), /recorded visits|Choose a check/);
  }
  const edits = { links: { 1: 1 } };
  assert.throws(() => store.recorded({ ...input, action: "approve", edits }), /Review these changes/);
  const changed = store.recorded({ ...input, action: "preview", edits });
  assert.equal(changed.checks[0].linked, 1);
  assert.deepEqual(changed.checks[0].events, []);
  assert.match(changed.preview.markdown, /reviewer reference: 1/);
  const result = store.recorded({ ...input, action: "approve", edits });
  assert.equal(result.approved, true);
  assert.deepEqual(fs.readdirSync(path.join(cwd, result.path)), ["case.md"]);
  assert.doesNotMatch(fs.readFileSync(path.join(cwd, result.path, "case.md"), "utf8"), /omit-/);
  assert.equal(store.recorded({ ...input, action: "load" }).version, result.version);
  assert.throws(() => store.approvedRun({ ...input, recording: true, version: result.version }), /approved/);
});

test("offline live capture supports approved new labels, delayed SPA headings and anonymous clicks", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const draft = { id: "902", text: `${bankStart}
    Click the omit-description link shows the heading omit-private.
    Acceptance criteria:
    When I click the “Show history” button, I should see the heading “Past orders”.
    Select the Archive menu item, then expect heading: Archived.
    Click the Password link shows the heading omit-secret.
    Other: omit-note` };
  assert.deepEqual(bankLabels(draft), { names: ["Show history", "Archive"], headings: ["Past orders", "Archived"] });
  const recorder = createRecorder({
    async newContext(options) {
      const context = await browser.newContext({ ...options, offline: true });
      const newPage = context.newPage.bind(context);
      context.newPage = async () => {
        const page = await newPage();
        await page.route(bankStart, route => route.fulfill({ contentType: "text/html", body: `
          <main><h1>Customer Login</h1>
          <span id="public">SHOW   HISTORY</span>
          <div role="button" aria-labelledby="public" onclick="history.pushState({}, '', 'activity.htm?omit-query');
            setTimeout(() => document.querySelector('h1').textContent='Past orders', 40)"><span>omit-text</span></div>
          <div role="menuitem" onclick="document.querySelector('h1').textContent='Archived'">Archive</div>
          <button onclick="document.querySelector('h1').textContent='omit-heading'">omit-customer</button></main>` }));
        return page;
      };
      return context;
    },
  });
  for (const useLabels of [false, true]) {
    const page = await recorder.start({ target: "parabank", authorized: true, draft, useLabels });
    await page.getByRole("button", { name: "SHOW HISTORY" }).click();
    await page.getByRole("heading", { name: "Past orders" }).waitFor();
    await page.getByRole("menuitem").click();
    await page.getByText("omit-customer").click();
    const events = await recorder.stop();
    const journey = bankJourney(events, useLabels);
    const review = bankReview(draft, journey);
    assert.doesNotMatch(JSON.stringify([events, review]), /omit-/);
    assert.equal(events.filter(e => e.type === "click").length, 3);
    assert.match(review.gaps.join(), /label withheld/);
    if (!useLabels) {
      assert.doesNotMatch(JSON.stringify([events, review]), /history|Past orders|Archive/i);
      continue;
    }
    assert.deepEqual(review.checks.map(c => c.notes), [[], []]);
    assert.equal(review.visits[1].action.value, "Show history");
    assert.equal(review.visits[1].heading, "Past orders");
    assert.equal(review.visits[1].url, `${bankRoot}activity.htm`);
    assert.ok(review.visits[1].initial < review.visits[1].id);
    assert.equal(review.visits[2].action.role, "menuitem");
    assert.equal(review.visits[3].unknown, true);
  }
});

test("unresolved, ambiguous and failed actions do not inherit another tab or later action's outcome", () => {
  const click = { tab: 1, type: "click", role: "button", name: "Update Profile" };
  const state = { tab: 1, type: "state", heading: "Profile Updated", url: bankStart };
  const journey = bankJourney([
    { ...click, id: 1 }, { ...state, id: 2, tab: 2 },
    { id: 3, tab: 1, type: "gap", reason: "Navigation failed." }, { ...state, id: 4 },
    { ...click, id: 5, ambiguous: true }, { ...state, id: 6, heading: "Error!" },
    { ...click, id: 7 }, { id: 8, tab: 1, type: "pause" }, { ...state, id: 9 },
    { ...click, id: 10 }, { ...state, id: 11, heading: "Heading not recorded", unknown: true },
    { ...click, id: 12 }, { ...state, id: 13, heading: "Error!" },
    { ...click, id: 14 },
  ]);
  const [check] = bankReview({ id: "903", text: "Clicking the Update Profile button shows the heading Profile Updated." }, journey).checks;
  assert.deepEqual(check.events, [1, 6, 7, 11, 13, 14]);
  assert.deepEqual(check.differences, ["Event 13: expected “Profile Updated”, observed “Error!”."]);
  assert.match(check.notes.join(), /ambiguous/);
  assert.equal(journey.visits.find(v => v.id === 4).action.type, "visit");
  assert.equal(journey.visits.find(v => v.id === 9).action.type, "visit");
});

test("existing manual cases keep their exact prior approval text", () => {
  const draft = { id: "904", text: "Clicking the Log Out link returns to /index.htm and shows the heading Customer Login." };
  const old = { target: "parabank", gaps: [], visits: [{ id: 39, tab: 1, url: bankStart,
    summary: "/parabank/index.htm", heading: "Customer Login", action: { type: "click", role: "link", id: 38, value: "Log Out" } }] };
  assert.equal(bankReview(draft, old).preview.markdown, [
    "# PBI 904 — ParaBank · manual review", "", `Start: ${bankStart}`,
    "Use authorized test data. Enter any required values manually.", "", "## Observed visits",
    "- Event 39, tab 1: Log Out → Customer Login (/parabank/index.htm)", "", "## Required checks (not test results)",
    `- ${draft.text} [events: 39] `, "",
  ].join("\n"));
});
