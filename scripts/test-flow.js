import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchGuide } from "../src/guide.js";
import { childEnv } from "../src/record.js";

// Two recordings → PBI → handoff → reply → tester review → approve → run, against a local synthetic app.
// The reply is written here the way Copilot would answer handoff.md. No AI, no outside site.
const root = fileURLToPath(new URL("../", import.meta.url));
const cwd = fs.mkdtempSync(path.join(root, "qa flow "));
const errors = [];
let defect = false;

const page = (title, body) => `<!doctype html><title>${title}</title><main><h1>${title}</h1>${body}</main>`;
function serve(handler) {
  const server = http.createServer((req, res) => {
    const body = handler(req.url.split("?")[0]);
    res.writeHead(body ? 200 : 404, { "content-type": "text/html; charset=utf-8" });
    res.end(body ?? "missing");
  });
  return new Promise(done => server.listen(0, "127.0.0.1", () => done(server)));
}
const help = await serve(url => url === "/help.htm" ? page("Help center", "<p>Other site</p>") : null);
const helpUrl = `http://localhost:${help.address().port}/help.htm`;
const app = await serve(url => ({
  "/index.htm": page("Staff sign in", `<label for="username">Username</label><input id="username">
    <label for="password">Password</label><input id="password" type="password">
    <button id="signin" onclick="location.href='/apps.htm?session=omit-token'">Sign in</button>`),
  "/apps.htm": page("My applications", `<nav><a href="/apps/attendance.htm">Attendance</a>
    <a href="/apps/enrollment.htm">Enrollment</a><a href="/apps/reports.htm">Reports</a>
    <a href="${helpUrl}" target="_blank">Help center</a><a href="/signed-out.htm">Sign out</a></nav>`),
  "/apps/attendance.htm": page("Attendance", "<p>Today</p>"),
  "/apps/enrollment.htm": defect ? page("Registration", "<p>Broken</p>") : page("Enrollment", "<p>Students</p>"),
  "/apps/reports.htm": page("Reports", "<p>Daily</p>"),
  "/signed-out.htm": page("Signed out", "<p>Bye</p>"),
})[url]);
const base = `http://127.0.0.1:${app.address().port}`;
const pbi = `Application URL: ${base}/index.htm
Staff can open their applications from one listing.
Acceptance criteria:
After signing in, the heading My applications is shown.
Clicking the Attendance link opens /apps/attendance.htm and shows the heading Attendance.
Clicking the Enrollment link opens /apps/enrollment.htm and shows the heading Enrollment.
Clicking the Reports link opens /apps/reports.htm and shows the heading Reports.
Clicking the Sign out link opens /signed-out.htm and shows the heading Signed out.`;

// Placeholder sign-in values: the synthetic app accepts anything.
const login = { QA_USER_ID: "qa-user-7731", QA_PASSWORD: "qa-pass-7731" };
const guide = await launchGuide({ cwd, headless: true, env: childEnv({ ...process.env, ...login }, true) });
const browser = guide.context().browser();
guide.on("pageerror", e => errors.push(e.message));
guide.setDefaultTimeout(15000);
const see = (id, text) => guide.locator(`#${id}`).filter({ hasText: text }).waitFor({ timeout: 60000 });
const human = () => new Promise(done => setTimeout(done, 1200));

try {
  assert.ok(await guide.isVisible("#rec-start"));
  assert.ok(await guide.isHidden("#planner"));

  // An address without http(s):// works, and a reloaded guide picks the open recording back up.
  await guide.fill("#start-url", `${base.replace("http://", "")}/index.htm`);
  await guide.click("#rec-start");
  await see("rec-state", "Recording");
  await guide.reload();
  await guide.locator("#rec-live").waitFor({ state: "visible" });
  await guide.click("#rec-start").catch(() => {});
  assert.equal((await guide.innerText("#flow-error")).trim(), "");
  assert.ok(await guide.isDisabled("#rec-start"));
  await guide.click("#rec-discard");
  await guide.locator("#rec-live").waitFor({ state: "hidden" });
  await guide.fill("#start-url", "ftp://nope");
  await guide.click("#rec-start");
  await see("flow-error", "http or https");
  await guide.fill("#start-url", "");

  // Recording 1: sign in and two applications. Closing the window ends it.
  await guide.fill("#start-url", `${base}/index.htm`);
  await guide.fill("#rec-note", "Sign in and two apps");
  const begin = performance.now();
  await guide.click("#rec-start");
  await see("rec-state", "Recording");
  let context = browser.contexts().find(c => c !== guide.context());
  let tab = context.pages()[0];
  tab.setDefaultTimeout(5000);
  await tab.getByRole("heading", { name: "Staff sign in" }).waitFor();
  await human();
  await tab.fill("#username", "omit-user");
  await tab.fill("#password", "omit-secret");
  await tab.click("#signin");
  await tab.getByRole("heading", { name: "My applications" }).waitFor();
  await human();
  const popup = tab.waitForEvent("popup");
  await tab.getByRole("link", { name: "Help center" }).click();
  const other = await popup;
  await other.waitForLoadState();
  await human();
  await other.close();
  // Pause and visit something that must not be recorded.
  await guide.click("#rec-pause");
  await see("rec-state", "Paused");
  await tab.getByRole("link", { name: "Reports" }).click();
  await tab.goBack();
  await guide.click("#rec-pause");
  await see("rec-state", "Recording");
  await human();
  await tab.getByRole("link", { name: "Attendance", exact: true }).click();
  await tab.getByRole("heading", { name: "Attendance" }).waitFor();
  await human();
  await tab.goBack();
  await tab.getByRole("heading", { name: "My applications" }).waitFor();
  await human();
  await tab.getByRole("link", { name: "Enrollment", exact: true }).click();
  await tab.getByRole("heading", { name: "Enrollment" }).waitFor();
  await human();
  await tab.close();
  await guide.locator("#rec-live").waitFor({ state: "hidden" });
  await guide.locator("#rec-list input").first().waitFor({ state: "attached" });

  // Recording 2, made later to cover the rest: Reports and Sign out. Stop ends it.
  await guide.fill("#start-url", `${base}/apps.htm`);
  await guide.fill("#rec-note", "Reports and sign out");
  await guide.click("#rec-start");
  await see("rec-state", "Recording");
  context = browser.contexts().find(c => c !== guide.context());
  tab = context.pages()[0];
  tab.setDefaultTimeout(5000);
  await tab.getByRole("heading", { name: "My applications" }).waitFor();
  await human();
  await tab.getByRole("link", { name: "Reports", exact: true }).click();
  await tab.getByRole("heading", { name: "Reports" }).waitFor();
  await human();
  await tab.goBack();
  await tab.getByRole("heading", { name: "My applications" }).waitFor();
  await human();
  await tab.getByRole("link", { name: "Sign out" }).click();
  await tab.getByRole("heading", { name: "Signed out" }).waitFor();
  await human();
  await guide.click("#rec-stop");
  await guide.locator("#rec-live").waitFor({ state: "hidden" });
  await guide.locator("#rec-list label").nth(1).waitFor();
  const exploreMs = Math.round(performance.now() - begin);

  const names = fs.readdirSync(path.join(cwd, "recordings")).sort();
  assert.equal(names.length, 2);
  const recording = JSON.parse(fs.readFileSync(path.join(cwd, "recordings", names[0], "recording.json"), "utf8"));
  assert.equal(recording.note, "Sign in and two apps");
  assert.doesNotMatch(JSON.stringify(recording), /omit-|session=/);
  const visited = recording.events.filter(e => e.type === "screen").map(e => e.heading);
  for (const h of ["Staff sign in", "My applications", "Help center", "Attendance", "Enrollment"]) {
    assert.ok(visited.includes(h), `missing screen ${h}: ${visited}`);
  }
  assert.equal(recording.events.filter(e => e.type === "back").length, 1, "one Back step");
  assert.ok(recording.events.some(e => e.type === "fill" && e.secret), "password field marked, value not kept");
  const pausedIndex = recording.events.findIndex(e => e.type === "pause");
  assert.equal(recording.events[pausedIndex + 1].type, "resume", "nothing recorded while paused");
  assert.match(await guide.innerText("#rec-list"), /Reports and sign out/);

  // A new recording is added to the ones already ticked in this session.
  assert.equal(await guide.locator("#rec-list input:checked").count(), 2);

  await guide.fill("#flow-number", "9100");
  await guide.locator("#flow-number").dispatchEvent("change");
  await guide.locator("#flow:not([inert])").waitFor();
  await guide.fill("#flow-text", pbi);
  await guide.click("#flow-continue");
  await guide.locator("#flow-screens label").first().waitFor().catch(async error => {
    throw new Error(`${error.message}\n${await guide.innerText("#flow-error")}`);
  });
  const choices = await guide.locator("#flow-screens label").allInnerTexts();
  const helpChoice = guide.locator("#flow-screens label").filter({ hasText: "Help center" }).locator("input");
  assert.equal(await helpChoice.isChecked(), false, "other site left out by default");
  assert.equal(await guide.locator("#flow-screens input:checked").count(), choices.length - 1);
  await guide.click("#flow-handoff");
  await see("handoff-path", "handoff.md");
  const folder = path.join(cwd, "pbi", "pbi-9100");
  const handoff = fs.readFileSync(path.join(folder, "handoff.md"), "utf8");
  assert.match(handoff, /## Draft steps/);
  assert.match(handoff, /## Suggested PBI/);
  assert.match(handoff, /## Shared blocks/);
  assert.match(handoff, /Recording 2:/);
  assert.match(handoff, /S\d+\. Enter \$\{QA_PASSWORD_9100\} in Password \[password\]\./);
  assert.match(handoff, /"stepReview"/);
  assert.match(handoff, /"blocks"/);
  assert.doesNotMatch(handoff, /help\.htm|heading "Help center"|omit-|session=|localhost/);
  assert.equal(fs.readFileSync(path.join(folder, "pbi.txt"), "utf8").trim(), pbi.trim());
  assert.match(fs.readFileSync(path.join(folder, "suggested-pbi.txt"), "utf8"), /Enter \$\{QA_PASSWORD_9100\} in Password \[password\]\./);
  await guide.click("#tab-handoff-suggested");
  assert.match(await guide.innerText("#suggested-pbi"), /Enter \$\{QA_PASSWORD_9100\} in Password \[password\]\./);
  assert.ok(await guide.isDisabled("#handoff-copy"));

  // The reply Copilot would give: drop the help click, add the missing Back, place expected results.
  const { draft, sources } = JSON.parse(fs.readFileSync(path.join(folder, "recording.json"), "utf8"));
  assert.deepEqual(sources, names);
  const idOf = text => draft.find(step => step.text === text)?.id ?? assert.fail(`no draft step ${text}: ${draft.map(s => s.text)}`);
  const ac = pbi.split("\n").slice(3);
  const reply = {
    title: "Open each application from the listing",
    preconditions: "Staff sign-in page is open.",
    stepReview: draft.map(step => step.text.includes("Help center")
      ? { id: step.id, keep: false, reason: "Help is not part of the work item." }
      : { id: step.id, keep: true, reason: "" }),
    addSteps: [{ after: idOf("Click the Enrollment link."), text: "Go back.", reason: "Return to the listing." }],
    expectedResults: [
      { text: ac[0], source: "pbi", after: idOf("Click the Sign in button [signin].") },
      { text: ac[1], source: "pbi", after: idOf("Click the Attendance link.") },
      { text: ac[2], source: "pbi", after: idOf("Click the Enrollment link.") },
      { text: ac[3], source: "pbi", after: idOf("Click the Reports link.") },
      { text: ac[4], source: "pbi", after: idOf("Click the Sign out link.") },
      { text: "The listing shows four applications.", source: "pbi" },
    ],
    checks: [],
    blocks: [
      {
        name: "SignIn",
        action: "define",
        from: draft.find(step => /^Open /.test(step.text))?.id ?? idOf("Click the Sign in button [signin]."),
        to: draft.find(step => /Sign in button/.test(step.text))?.id ?? assert.fail(`no sign-in click: ${draft.map(s => s.text)}`),
      },
      {
        name: "SignOut",
        action: "define",
        from: draft.find(step => /Sign out/.test(step.text))?.id ?? assert.fail(`no sign-out: ${draft.map(s => s.text)}`),
        to: draft.find(step => /Sign out/.test(step.text))?.id ?? assert.fail(`no sign-out: ${draft.map(s => s.text)}`),
      },
    ],
    gaps: ["The PBI does not say which user account to use."],
  };
  await guide.fill("#flow-reply", `Here is the JSON:\n\`\`\`json\n${JSON.stringify(reply)}\n\`\`\``);
  await guide.click("#flow-read");
  await guide.locator("#flow-steps li").first().waitFor();
  assert.match(fs.readFileSync(path.join(folder, "suggested-pbi.txt"), "utf8"), /\[\[QABridge:Define SignIn\]\]/);
  assert.equal(fs.readFileSync(path.join(folder, "pbi.txt"), "utf8").trim(), pbi.trim());
  assert.ok(await guide.isHidden("#review-output"), "nothing built before the tester reviews");
  const help = guide.locator("#flow-steps li").filter({ hasText: "Help is not part of the work item." });
  assert.equal(await help.locator(".row input[type=checkbox]").isChecked(), false, "Copilot's removal is shown unticked");
  const added = guide.locator("#flow-steps li").filter({ hasText: "Added by Copilot" });
  assert.equal(await added.locator("input[type=text]").inputValue(), "Go back.");
  // The tester moves the added step down and back, adds a step and removes it again.
  const order = async () => guide.locator("#flow-steps li").evaluateAll(items => items.map(li => li.dataset.id).join());
  const before = await order();
  await added.getByRole("button", { name: "Move down" }).click();
  assert.notEqual(await order(), before);
  await added.getByRole("button", { name: "Move up" }).click();
  assert.equal(await order(), before);
  await guide.click("#step-add");
  await guide.locator("#flow-steps li").last().locator("input[type=text]").fill("Click the Reports link.");
  await guide.locator("#flow-steps li").last().getByRole("button", { name: "Remove this step" }).click();
  assert.equal(await order(), before);

  // Approve one page seen when recording as an expected result.
  const seenRow = guide.locator("#flow-steps li").filter({ hasText: 'heading "Reports"' }).locator("label.seen");
  assert.match(await seenRow.innerText(), /Seen when recorded: heading "Reports"/);
  await seenRow.locator("input").check();
  await guide.click("#flow-build");
  await see("build-summary", "automated checks");
  const summary = await guide.innerText("#build-summary");
  assert.match(summary, /0 unresolved/, `${summary}\n${await guide.innerText("#flow-steps")}`);
  const caseText = await guide.innerText("#flow-case");
  assert.match(caseText, /Dropped an expected result that did not come from the PBI/);
  assert.doesNotMatch(caseText, /Help center/);
  assert.match(caseText, /the page shows the heading Reports\. \(Seen when recorded and approved by the tester\.\)/);
  assert.match(caseText, /## Seen when recorded \(not checked\)/);
  assert.doesNotMatch(caseText.split("## Seen when recorded")[1] ?? "", /heading Reports/);
  const csv = fs.readFileSync(path.join(folder, "9100-test-case.csv"), "utf8");
  assert.match(csv, /Click the Enrollment link\.,Clicking the Enrollment link opens/);
  assert.match(await guide.innerText("#flow-steps"), /click link Attendance/);
  assert.ok(await guide.isHidden("#step-run"), "no run before approval");
  const spec = fs.readFileSync(path.join(folder, "9100.spec.ts"), "utf8");
  const steps = fs.readFileSync(path.join(folder, "steps.json"), "utf8");
  assert.match(spec, /steps\.json/);
  assert.match(steps, /"name": "Enrollment"/);
  assert.match(steps, /"op": "see"/);
  assert.match(steps, /"name": "Reports"/);
  assert.match(steps, /"op": "open"/);
  assert.doesNotMatch(spec + steps, /waitForTimeout|omit-|help\.htm|qa-user|qa-pass/);
  assert.match(steps, /"env": "QA_PASSWORD/);

  // Editing after a build hides the old result until it is built again.
  await guide.locator("#flow-steps li").first().locator(".row input[type=checkbox]").uncheck();
  assert.ok(await guide.isHidden("#review-output"));
  await see("build-summary", "Build the test case again");
  await guide.locator("#flow-steps li").first().locator(".row input[type=checkbox]").check();
  await guide.click("#flow-build");
  await see("build-summary", "0 unresolved");

  if (process.env.FLOW_SHOT) await guide.locator("#step-review").screenshot({ path: process.env.FLOW_SHOT });
  await guide.click("#flow-approve");
  await guide.locator("#step-run").waitFor();
  await guide.locator("#step-pad").waitFor();
  const pad = await guide.textContent("#flow-pad");
  assert.match(pad, /CALL SignIn/);
  assert.match(pad, /LOOP LoopIndex FROM 0 TO TestData\.RowsCount - 1 STEP 1/);
  assert.match(pad, /SET UserID TO/);
  assert.doesNotMatch(pad, /qa-user|qa-pass/);
  assert.ok(fs.existsSync(path.join(folder, "9100.robin")));
  assert.ok(fs.existsSync(path.join(cwd, "common", "SignIn.robin")));
  assert.match(fs.readFileSync(path.join(cwd, "common", "SignIn.robin"), "utf8"), /WebAutomation\.LaunchChrome\.LaunchChrome/);
  await guide.click("#flow-run");
  await see("run-verdict", "passed");
  assert.doesNotMatch(await guide.textContent("#run-log"), /qa-user|qa-pass/);
  if (await guide.locator("#step-progress").evaluate(dialog => dialog.open)) await guide.locator("#step-progress button").click();
  defect = true;
  await guide.click("#flow-run");
  await see("run-verdict", "failed");
  // Sign-in tests print no step text, so only the verdict is checked.
  assert.match(await guide.textContent("#run-log"), /credentials stay hidden/);
  if (await guide.locator("#step-progress").evaluate(dialog => dialog.open)) await guide.locator("#step-progress button").click();
  defect = false;
  await guide.click("#flow-run");
  await see("run-verdict", "passed");
  if (await guide.locator("#step-progress").evaluate(dialog => dialog.open)) await guide.locator("#step-progress button").click();

  // Archiving a recording that a PBI used: warned first, moved aside, the PBI keeps working.
  const row = guide.locator("#rec-list .rec-row").filter({ hasText: "Sign in and two apps" });
  assert.match(await row.innerText(), /Used by PBI 9100/);
  await row.getByRole("button", { name: "Archive" }).click();
  assert.match(await row.innerText(), /Sure\? Moves it aside/);
  await row.getByRole("button", { name: /Sure/ }).click();
  await guide.locator("#rec-list .rec-row").filter({ hasText: "Sign in and two apps" }).waitFor({ state: "detached" });
  assert.equal(await guide.locator("#rec-list .rec-row").count(), 1);
  assert.ok(fs.existsSync(path.join(cwd, "recordings", "archive", names[0], "recording.json")), "moved, not deleted");
  assert.ok(!fs.existsSync(path.join(cwd, "recordings", names[0])));
  assert.equal(await guide.locator("#rec-list input:checked").count(), 1, "the remaining recording stays ticked");
  await guide.locator("#flow-number").dispatchEvent("change");
  assert.ok(await guide.locator("#flow-steps li").count() > 0, "the PBI still opens with its steps");

  // Editing the saved PBI text: the box is locked until Edit is chosen; old text and outputs are archived.
  assert.ok(await guide.locator("#flow-text").evaluate(t => t.readOnly), "locked once saved");
  await guide.click("#flow-edit");
  assert.ok(!(await guide.locator("#flow-text").evaluate(t => t.readOnly)));
  const edited = `${pbi}\nClicking the Reports link shows the heading Reports.`;
  await guide.fill("#flow-text", edited);
  await guide.click("#flow-continue");
  await guide.locator("#flow-screens label").first().waitFor();
  assert.equal(fs.readFileSync(path.join(folder, "pbi.txt"), "utf8").trim(), pbi.trim(), "nothing saved until the handoff is created");
  await guide.click("#flow-handoff");
  await see("handoff-path", "Earlier files were moved to previous-");
  assert.equal(fs.readFileSync(path.join(folder, "pbi.txt"), "utf8").trim(), edited.trim());
  const earlier = fs.readdirSync(folder).find(name => name.startsWith("previous-") && fs.existsSync(path.join(folder, name, "pbi.txt")));
  assert.ok(earlier, "the old text is kept in a previous- folder");
  assert.equal(fs.readFileSync(path.join(folder, earlier, "pbi.txt"), "utf8").trim(), pbi.trim());
  assert.ok(!fs.existsSync(path.join(folder, "case.md")) && !fs.existsSync(path.join(folder, "9100.spec.ts")), "old outputs moved aside");
  assert.ok(await guide.locator("#flow-text").evaluate(t => t.readOnly), "locked again");

  // Deleting erases it, and only after a second, clearly worded click.
  const last = guide.locator("#rec-list .rec-row").first();
  await last.getByRole("button", { name: "Delete" }).click();
  assert.ok(fs.existsSync(path.join(cwd, "recordings", names[1])), "one click does nothing");
  assert.match(await last.innerText(), /Delete forever\?/);
  await last.getByRole("button", { name: "Delete forever?" }).click();
  await guide.locator("#rec-list .rec-row").waitFor({ state: "detached" });
  assert.ok(!fs.existsSync(path.join(cwd, "recordings", names[1])), "deleted");
  assert.match(await guide.innerText("#rec-list"), /No recordings yet/);

  await guide.setViewportSize({ width: 380, height: 800 });
  assert.ok(await guide.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  const checks = (steps.match(/"op": "see"|"op": "url"/g) ?? []).length;
  console.log(`Two recordings, ${draft.length} draft steps, in ${exploreMs} ms of scripted exploration.`);
  console.log(`Handoff ${Buffer.byteLength(handoff)} bytes. Steps: ${checks} checks. Clean pass, planted defect failed, pass again. No AI at run time.`);
} finally {
  await browser.close();
  help.close();
  app.close();
  fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
}
