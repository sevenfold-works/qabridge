import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { launchGuide } from "../src/guide.js";
import { guideStore } from "../src/guide/store.js";
import { bankStart } from "../src/guide/record-target.js";

const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-guide-"));
const errors = [];
let page;
async function start() {
  page = await launchGuide({ cwd, headless: true });
  page.setDefaultTimeout(4000);
  page.on("pageerror", error => errors.push(error.message));
  await page.setViewportSize({ width: 1200, height: 820 });
  await page.click("#open-planner");
}
const click = name => page.getByRole("button", { name, exact: true }).click();
const names = () => page.locator("#screens input").evaluateAll(inputs => inputs.map(input => input.value));
const saved = () => page.locator("#status.saved").filter({ hasText: "Saved locally" }).waitFor();
const close = async () => {
  if (page) await page.context().browser().close();
};

try {
  await start();
  await click("Try an example");
  await page.locator("#number").fill("9000");
  await page.getByText("Press Enter to use this number").waitFor();
  await page.locator("#number").press("Enter");
  await saved();
  assert.ok(await page.isVisible("#start-record"));
  assert.ok(await page.isHidden("#checklist"));
  await page.click("#toggle-checklist");
  assert.deepEqual(await names(), [
    "https://portal.example.test", "Sign in", "Applications", "Reservations", "Training", "Reports", "Sign out",
  ]);
  await click("Add screen");
  await page.getByLabel("Screen 8", { exact: true }).fill("Portal home");
  for (let n = 8; n > 3; n--) await click(`Move screen ${n} up`);
  await page.getByLabel("Screen 1", { exact: true }).fill("Staff portal");
  await saved();
  const edited = await names();
  assert.deepEqual(edited.slice(0, 4), ["Staff portal", "Sign in", "Portal home", "Applications"]);
  if (process.argv[2]) {
    await page.getByRole("heading", { name: "Screen planner" }).click();
    await page.screenshot({ path: process.argv[2], fullPage: true });
  }
  await close();

  await start();
  await page.selectOption("#open", "9000");
  await page.click("#toggle-checklist");
  await page.getByLabel("Screen 8", { exact: true }).waitFor();
  assert.deepEqual(await names(), edited);
  const pbi = page.locator("#text");
  await pbi.fill(`${await pbi.inputValue()}\nOpen Payroll.`);
  assert.deepEqual(await names(), edited);
  await click("Review new suggestions");
  await page.getByLabel("https://portal.example.test").uncheck();
  await click("Add selected");
  await page.getByLabel("Screen 9", { exact: true }).waitFor();
  assert.deepEqual(await names(), [...edited, "Payroll"]);
  await click("Remove screen 9");
  await page.locator("#finish").click();
  await saved();
  await page.getByText("Ready to confirm screens").waitFor();
  const folder = path.join(cwd, "pbi", "pbi-9000");
  assert.equal(fs.readFileSync(path.join(folder, "pbi.txt"), "utf8"), await pbi.inputValue());
  const plan = JSON.parse(fs.readFileSync(path.join(folder, "screen-plan.json"), "utf8"));
  assert.equal(plan.reviewed, true);
  assert.deepEqual(plan.screens, edited);
  assert.equal(fs.existsSync(path.join(folder, "screens.json")), false);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.emulateMedia({ colorScheme: "dark" });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator("#new").click();
  await page.locator("#number").fill("9000");
  await click("Open saved PBI");
  await page.click("#toggle-checklist");
  await page.getByText("Ready to confirm screens").waitFor();
  assert.deepEqual(await names(), edited);
  await click("Edit checklist");
  await page.locator("#add").waitFor();
  await saved();
  await click("New PBI");
  await page.locator("#number").fill("9001");
  await page.locator("#text").fill("Open the Invoices page.");
  await page.locator("#finish").click();
  await saved();
  assert.ok(await page.isHidden("#command"));
  assert.ok(await page.isVisible("#practice"));
  assert.equal(await page.locator("#practice").textContent(), "Confirm screens");

  await click("New PBI");
  await page.setViewportSize({ width: 1230, height: 890 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.fill("#number", "9002");
  await click("Try an example");
  const original = await page.inputValue("#text");
  await page.click("#toggle-checklist");
  await click("Organize scenarios");
  const choose = name => page.locator("#groups button").filter({ hasText: name }).click();
  await choose("Reservations");
  await saved();
  assert.equal(await page.locator("#groups button").count(), 5);
  assert.match(await page.inputValue("#setup"), /choose Reservations/);
  if (process.argv[3]) await page.screenshot({ path: process.argv[3], fullPage: true });
  await click("Rename");
  await page.fill("#name", "Request access");
  await click("Save name");
  await click("Split");
  await page.fill("#name", "Return from Reservations");
  await page.locator("#choices input").last().check();
  await click("Split scenario");
  assert.equal(await page.locator("#groups button").count(), 6);
  assert.match(await page.inputValue("#setup"), /choose Reservations/);
  await page.click("#up");
  await click("Merge");
  await page.selectOption("#target", { label: "3. Request access" });
  await page.fill("#name", "Reservations and return");
  await click("Merge scenarios");
  assert.equal(await page.locator("#assigned > div").count(), 2);
  await click("Add scenario");
  await page.fill("#name", "Independent check");
  await page.click("#apply-edit");
  await click("Cancel");
  assert.ok(await page.isDisabled("#use-plan"));
  await page.fill("#setup", "Start from the staff portal.");
  await click("Change checks");
  await page.locator("#choices input").first().check();
  await click("Apply changes");
  await click("Change screens");
  await page.locator("#choices input").last().uncheck();
  await click("Apply changes");
  assert.doesNotMatch(await page.innerText("#path"), /Sign out/);
  await choose("Reports");
  await click("Change checks");
  await page.locator("#choices input:checked").first().uncheck();
  await click("Apply changes");
  assert.match(await page.innerText("#coverage"), /Unassigned checks/);
  assert.ok(await page.isDisabled("#use-plan"));
  await click("Keep one test");
  assert.ok(await page.isEnabled("#use-plan"));
  await saved();
  await close();
  await start();
  await page.selectOption("#open", "9002");
  await page.locator("#one[aria-pressed=true]").waitFor();
  await click("Organize scenarios");
  assert.equal(await page.innerText("#group-name"), "Reports");
  assert.ok(await page.isDisabled("#use-plan"));
  await click("Change checks");
  await page.locator("#choices label").filter({ hasText: "Unassigned" }).locator("input").check();
  await click("Apply changes");
  await choose("Independent check");
  assert.equal(await page.inputValue("#setup"), "Start from the staff portal.");
  await page.setViewportSize({ width: 375, height: 800 });
  await page.emulateMedia({ colorScheme: "dark" });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await click("Save checklist");
  await saved();
  await page.locator("#ready").waitFor();
  assert.equal(await page.inputValue("#text"), original);
  assert.match(await page.innerText("#offer-hint"), /6 scenarios/);
  await click("Edit checklist");
  await page.fill("#text", `${original}\nVerify the confirmation.`);
  await page.click("#finish");
  await page.locator("#review-hint").waitFor();
  assert.match(await page.innerText("#coverage"), /Unassigned checks/);
  assert.ok(await page.isDisabled("#use-plan"));
  await close();
  // Reopen a local manual case without contacting the demo, even when its
  // original checklist was already saved.
  const store = guideStore(cwd);
  const id = "9003";
  const text = `${bankStart}\nAcceptance criteria:\nClick the Log In button shows the heading Accounts Overview.
    Click the Update Profile button shows the heading Profile Updated.
    Click the Archive button shows the heading Archived.`;
  const revision = store.save({ id, revision: null, text, screens: ["Home"], reviewed: true });
  store.recorded({ id, revision, action: "preview" }, [
    { id: 1, type: "state", tab: 1, heading: "Customer Login", url: bankStart },
    { id: 2, type: "click", tab: 1, name: "Log In", role: "button" },
    { id: 3, type: "state", tab: 1, heading: "Error!", url: bankStart },
    { id: 4, type: "gap", tab: 1, reason: "Navigation failed." },
  ]);
  const originalCase = store.recorded({ id, revision, action: "approve" });
  await start();
  await page.setViewportSize({ width: 756, height: 870 });
  await page.selectOption("#open", id);
  await page.waitForSelector("#saved-record");
  assert.ok(await page.isHidden("#practice"));
  assert.ok(await page.isDisabled("#start-record"));
  assert.match(await page.innerText("#extra-labels"), /Archive · Archived/);
  assert.ok(!await page.isChecked("#allow-labels"));
  await page.click("#saved-record");
  await page.waitForSelector("#coverage-summary");
  assert.match(await page.innerText("#coverage-summary"), /1 missing or unclear · 1 with differences/);
  assert.match(await page.innerText("#capture-count"), /limitations \(1\)/);
  assert.ok(await page.isHidden("#run-record"));
  await page.click("#revise-record");
  await page.getByLabel("Reviewer reference for check 2").selectOption("1");
  await page.click("#approve-record");
  await page.waitForSelector("#revise-record");
  assert.match(await page.innerText("#record-checks"), /Reviewer reference: event 1/);
  assert.match(await page.innerText("#coverage-summary"), /1 missing or unclear · 1 with differences/);
  assert.equal(fs.readFileSync(path.join(cwd, originalCase.path, "case.md"), "utf8"), originalCase.preview.markdown);
  assert.notEqual(store.recorded({ id, revision, action: "load" }).version, originalCase.version);
  await page.click("#leave-record");
  await page.waitForSelector("#saved-record");
  assert.ok(await page.isHidden("#practice"));
  await page.click("#toggle-checklist");
  assert.ok(await page.isVisible("#practice"));
  await page.click("#toggle-checklist");
  assert.ok(await page.isVisible("#saved-record"));
  assert.deepEqual(errors, []);
  console.log("Guide passed: screens, scenario editing, gaps, restart, checklist review and narrow layout.");
} finally {
  await close();
  fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
}
