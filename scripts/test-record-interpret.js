import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchGuide } from "../src/guide.js";
import { childEnv } from "../src/record.js";

// Exercise the UI and the actual exported file separately. No AI or external site.
const root = fileURLToPath(new URL("../", import.meta.url));
const cwd = fs.mkdtempSync(path.join(root, "qa record "));
const folder = path.join(cwd, "pbi", "pbi-9021", "practice-reviews");
const cli = createRequire(import.meta.url).resolve("@playwright/test/cli");
const errors = [];
let guide, browser;
async function start() {
  guide = await launchGuide({ cwd, headless: true, env: childEnv(process.env) });
  browser = guide.context().browser();
  guide.on("pageerror", e => errors.push(e.message));
  guide.setDefaultTimeout(8000);
  await guide.click("#open-planner");
}
const click = id => guide.click(`#${id}`);
const see = (id, text) => guide.locator(`#${id}`).filter({ hasText: text }).waitFor({ timeout: 30000 });
async function explore(guided) {
  const portal = browser.contexts().find(c => c !== guide.context()).pages()[0];
  portal.setDefaultTimeout(5000);
  const begin = performance.now();
  let confirmations = 0;
  async function confirm(heading) {
    if (!guided) return;
    await see("observed", heading);
    if (heading === "Account details") await guide.locator("#targets button").filter({ hasText: heading }).click();
    await click("confirm");
    await see("visit-progress", `${++confirmations} of 8 confirmed`);
  }
  const choose = (name, role = "link") => portal.getByRole(role, { name, exact: true }).click();
  await confirm("Staff portal");
  await choose("Sign in");
  await confirm("Sign in");
  await choose("Continue as sample staff");
  await confirm("Applications");
  for (const app of ["Reservations", "Training", "Reports"]) {
    await choose(app);
    await confirm(app === "Reservations" ? "New reservation request" : app);
    if (app === "Training") {
      await choose("View account details", "button");
      await confirm("Account details");
      await choose("Close details", "button");
    }
    await portal.goBack();
  }
  await choose("Sign out");
  await portal.getByRole("heading", { name: "Signed out" }).waitFor();
  await confirm("Signed out");
  return { elapsedMs: Math.round(performance.now() - begin), confirmations };
}

async function baseline() {
  await guide.fill("#number", "9020");
  await click("sample");
  await click("toggle-checklist");
  await click("add");
  await guide.fill('[aria-label="Screen 8"]', "Account details");
  await click("finish");
  await click("practice");
  await see("observed", "Staff portal");
  const { elapsedMs, confirmations } = await explore(true);
  await click("visit-review");
  await see("prompt", "Assigned checks");
  const bytes = Buffer.byteLength(await guide.textContent("#prompt"));
  console.log(`Guided portal: ${confirmations} confirmations, ${elapsedMs} ms scripted exploration, ${bytes} handoff bytes.`);
  await click("leave-review");
  await click("new");
  await guide.waitForSelector("#sample");
}

async function demonstrate(broken) {
  await guide.locator("#broken-portal").setChecked(broken);
  await click("start-record");
  await see("record-state", "Recording");
  const { elapsedMs, confirmations } = await explore(false);
  await click("stop-record");
  await see("record-summary", "12 visits");
  assert.equal(browser.contexts().length, 1);
  const visits = await guide.locator("#record-visits li").allInnerTexts();
  assert.deepEqual(visits.map(v => v.split("\n")[1]), [
    "Staff portal", "Sign in", "Applications", "New reservation request", "Applications",
    "Training", "Account details", "Training", "Applications", "Reports", "Applications", "Signed out",
  ]);
  const coverage = await guide.innerText("#record-checks");
  assert.equal(coverage.includes("Missing “Corrections”"), broken);
  assert.equal(coverage.includes("Required 4 options; observed 3"), broken);
  assert.match(coverage, /Clarify the expected result/);
  const code = await guide.textContent("#record-code");
  assert.match(code, /"Corrections", \{ exact: true \}/);
  assert.match(code, /toHaveCount\(4\)/);
  assert.equal(code.match(/page\.goBack\(\)/g).length, 3);
  assert.doesNotMatch(code, /waitForTimeout|\.nth\(|\.first\(/);
  assert.equal(await guide.isVisible("#run-record"), false);
  const bytes = Buffer.byteLength(await guide.textContent("#record-prompt"));
  console.log(`Recorded ${broken ? "defective" : "clean"} portal: 12/12 visits, ${confirmations} confirmations, ${elapsedMs} ms scripted exploration, ${bytes} handoff bytes.`);
  return code;
}

function exported(spec, repeats, broken) {
  const result = spawnSync(process.execPath, [
    cli, "test", "--reporter=list", "--workers=1", `--repeat-each=${repeats}`, "--output", path.join(cwd, "test-results"),
  ], {
    cwd: path.dirname(spec), encoding: "utf8", timeout: 120000, env: childEnv(process.env),
  });
  const log = result.stdout + result.stderr;
  assert.equal(result.status, broken ? 1 : 0, log);
  assert.ok(log.includes(`${repeats} ${broken ? "failed" : "passed"}`), log);
  if (broken) assert.match(log, /Locator: .*getByText\(['"]Corrections['"]/);
  console.log(`Exported spec: ${repeats} ${broken ? "expected failure(s) on Corrections" : "clean pass(es)"}.`);
}

try {
  await start();
  if (process.argv.includes("--compare")) await baseline();
  await guide.fill("#number", "9021");
  await click("sample");
  await click("start-record");
  await see("record-state", "Recording");
  await click("pause-record");
  await see("record-state", "Paused");
  await click("pause-record");
  await see("record-state", "Recording");
  await click("discard-record");
  await guide.waitForSelector("#start-record");
  assert.equal(browser.contexts().length, 1);
  const clean = await demonstrate(false);
  await click("record-split");
  await see("record-names", "Reservations");
  await click("record-edit");
  await click("rename");
  await guide.fill("#name", "Access the portal");
  await click("apply-edit");
  await click("use-plan");
  await see("record-names", "Access the portal");
  await guide.click("#record-share summary");
  assert.ok(await guide.isDisabled("#record-copy"));
  await guide.fill("#record-reply", '{"approved":true}');
  await click("record-import");
  await see("record-error", "current handoff");
  const key = (await guide.textContent("#record-prompt")).match(/"key":"(\w+)"/)[1];
  await guide.fill("#record-reply", JSON.stringify({
    key, groups: [{ name: "Suggested visit", checks: [1, 2, 3, 4, 5, 6, 7] }],
    links: [[5, 19]], questions: ["Which account details?"],
  }));
  await click("record-import");
  await see("record-names", "Suggested visit");
  await see("record-issues", "Which account details?");
  assert.equal(await guide.isVisible("#run-record"), false);
  await click("leave-record");
  assert.ok(!fs.existsSync(folder));
  assert.equal(await demonstrate(true), clean, "The requirement must survive the defect.");
  await guide.setViewportSize({ width: 375, height: 810 });
  assert.ok(await guide.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await guide.setViewportSize({ width: 1280, height: 900 });
  await click("approve-record");
  await see("record-decision", "Approved");
  const version = fs.readdirSync(folder).find(name => /^[a-f0-9]{16}$/.test(name));
  const spec = path.join(folder, version, "practice.spec.ts");
  assert.equal(fs.readFileSync(spec, "utf8"), clean);
  assert.match(fs.readFileSync(path.join(folder, version, "case.md"), "utf8"), /Check 5: .*Corrections/);
  await browser.close();
  await start();
  await guide.selectOption("#open", "9021");
  await click("saved-record");
  await click("run-record");
  await guide.check("#omit");
  await click("start-run");
  await see("verdict", "1 scenario failed");
  await see("actual", "Corrections");
  await click("rerun-failed");
  await see("verdict", "Selected automated checks passed");
  await see("run-summary", "1 manual");
  assert.deepEqual(errors, []);
  await browser.close();
  fs.cpSync(path.join(root, "src"), path.join(cwd, "src"), { recursive: true });
  exported(spec, process.argv.includes("--repeat") ? 10 : 1, false);
  // Change the temporary application fixture only, never the approved script.
  const fixture = path.join(cwd, "src", "guide", "practice.js");
  fs.writeFileSync(fixture, fs.readFileSync(fixture, "utf8").replace("Attendance · Enrollment · Corrections · Administration", "Attendance · Enrollment · Administration"));
  exported(spec, 1, true);
  console.log("Approval, restart, induced defect and AI-free rerun passed.");
} finally {
  await browser?.close();
  fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
}
