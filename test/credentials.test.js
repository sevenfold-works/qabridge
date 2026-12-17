import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { buildCase } from "../src/case.js";
import { loginClickLine } from "../src/credentials.js";
import { writeHandoff } from "../src/handoff.js";
import { record } from "../src/record.js";
import { saveRun } from "../src/run.js";
import { childProcess, tempFolder, write } from "../src/support.js";

const env = { QA_USER_ID: "synthetic@example.test", QA_PASSWORD: "dummy-'$-password" };
const login = ["Enter ${QA_USER_ID} in Email [email].", "Enter ${QA_PASSWORD} in Password [pw]."];
const page = {
  url: "https://example.test/login",
  controls: [
    { role: "textbox", name: "Email", testId: "email", testAttr: "id" },
    { role: "textbox", name: "Password", testId: "pw", testAttr: "id" },
    { role: "button", name: "Sign in" },
    { role: "heading", name: "Welcome" },
  ],
};
const read = (folder, file) => fs.readFileSync(path.join(folder, file), "utf8");

function setup(steps = login, screens = [page]) {
  const folder = tempFolder("pbi-777");
  const expected = "Clicking the Sign in button shows the heading Welcome.";
  write(folder, "description.txt", "Use ${QA_USER_ID} and ${QA_PASSWORD}.");
  write(folder, "acceptance-criteria.txt", expected);
  write(folder, "screens.json", JSON.stringify({ screens }));
  write(folder, "copilot-reply.json", JSON.stringify({
    steps: [...steps, "Click the Sign in button."],
    expectedResults: [{ text: expected, source: "pbi" }],
  }));
  return folder;
}

test("handoff and case keep placeholders, and only the running test resolves them", () => {
  const folder = setup();
  writeHandoff(folder);
  assert.equal(buildCase(folder).wroteTest, true);
  for (const file of ["handoff.md", "case.md"]) {
    const text = read(folder, file);
    assert.ok(text.includes("${QA_USER_ID}"));
    assert.ok(text.includes("${QA_PASSWORD}"));
  }
  const spec = read(folder, "777.spec.ts");
  assert.match(spec, /function noteStep/);
  assert.match(spec, /noteStep\(1\)/);
  assert.match(spec, /noteStep\(3\)/);
  assert.match(spec, /String\(n\) \+ '\\n'/);
  assert.match(spec, /process\.env\.QA_USER_ID/);
  assert.match(spec, /process\.env\.QA_PASSWORD/);
  assert.match(spec, /process\.env\.PLAYWRIGHT_NO_COPY_PROMPT = '1'/);
  assert.match(spec, /clickAndFollow/);
  assert.match(spec, /backOrClose/);
  assert.match(spec, /setTimeout\(120000\)/);
  assert.ok(spec.indexOf("throw new Error") < spec.indexOf("page.goto"));
  assert.match(spec, /url\.origin === 'https:\/\/example\.test'/);
  assert.match(spec, /\.fill\(userId\)/);
  assert.match(spec, /input\[type="password"\].*\.fill\(password\)/);
  assert.doesNotMatch(spec, /\.fill\(['"]/);
  assert.match(spec, /trace: 'off', screenshot: 'off', video: 'off'/);
});

test("missing, unsupported or embedded login references cannot produce a runnable test", () => {
  for (const steps of [
    [], [login[0]], [login[1]], [...login, "Enter ${HOME} in Email [email]."],
    [...login, "Enter prefix-${QA_USER_ID} in Email [email]."],
  ]) {
    const folder = setup(steps);
    assert.equal(buildCase(folder).wroteTest, false);
    assert.equal(fs.existsSync(path.join(folder, "777.spec.ts")), false);
  }
});

test("sign-in fields must resolve to one HTTPS site or loopback", () => {
  for (const screens of [
    [{ ...page, url: "http://example.test/" }],
    [page, { ...page, url: "https://second.test/" }],
  ]) {
    assert.equal(buildCase(setup(login, screens)).wroteTest, false);
  }
});

test("missing credentials and screenshot requests stop before starting Playwright", async () => {
  const folder = setup();
  buildCase(folder);
  for (const options of [{ env: {} }, { env: { ...env, QA_PASSWORD: "" } }, { env: { ...env, QA_USER_ID: " " } }, { env, screenshot: true }]) {
    const result = await saveRun(folder, { ...options, log() {}, spawn: () => assert.fail("must not start") });
    assert.equal(result.reason, options.screenshot ? "login-screenshot" : "missing-login");
  }
  assert.equal(fs.existsSync(path.join(folder, "result.txt")), false);
  assert.equal(fs.existsSync(path.join(folder, "runs")), false);
});

test("a failed login run does not forward runner output or put credentials in the result", async () => {
  const folder = setup();
  buildCase(folder);
  const messages = [];
  const result = await saveRun(folder, {
    env, log: (line) => messages.push(line), stdout: { write: (chunk) => messages.push(chunk) },
    spawn(_, args, options) {
      assert.equal(options.env.QA_USER_ID, env.QA_USER_ID);
      assert.equal(options.env.QA_PASSWORD, env.QA_PASSWORD);
      assert.ok(args.includes("--trace=off"));
      messages.push(...args);
      return childProcess({ code: 1, stdout: env.QA_USER_ID, stderr: env.QA_PASSWORD });
    },
  });
  assert.equal(result.outcome, "failed");
  messages.push(read(folder, "result.txt"));
  for (const value of Object.values(env)) assert.ok(!messages.join("\n").includes(value));
});

test("collection and non-login runs do not inherit the sign-in variables", async () => {
  const folder = setup();
  const check = (child) => {
    assert.equal(child.QA_USER_ID, undefined);
    assert.equal(child.QA_PASSWORD, undefined);
  };
  await record(folder, {
    env, log() {},
    collect(options) {
      check(options.env);
      return { pages: [{
        url: `${page.url}?user=${encodeURIComponent(env.QA_USER_ID)}`,
        controls: [{ role: "heading", name: env.QA_USER_ID }],
      }] };
    },
  });
  const saved = read(folder, "screens.json");
  assert.ok(!saved.includes(env.QA_USER_ID));
  assert.ok(!saved.includes(encodeURIComponent(env.QA_USER_ID)));
  write(folder, "777.spec.ts", "test('normal', async () => {});");
  await saveRun(folder, {
    env, log() {},
    spawn(_, args, options) {
      check(options.env);
      return childProcess();
    },
  });
});

test("login specs restore a saved page instead of browser Back or last-tab close", () => {
  assert.match(loginClickLine("  await page.goBack();"), /backOrClose/);
  assert.match(loginClickLine("  await page.getByRole('link', { name: 'ADEConnect', exact: true }).click();"), /clickAndFollow/);
  assert.doesNotMatch(loginClickLine("  await page.getByRole('link', { name: 'ADEConnect', exact: true }).click();"), /sameTab/);
  const folder = setup([...login, "Click the Sign in button.", "Click the browser's Back button."]);
  write(folder, "screens.json", JSON.stringify({
    screens: [page, {
      url: "https://example.test/Apps",
      controls: [
        { role: "link", name: "ADE Motor Pool Reservation System" },
        { role: "button", name: "Back" },
      ],
    }],
  }));
  write(folder, "copilot-reply.json", JSON.stringify({
    steps: [...login, "Click the Sign in button.", "Click the browser's Back button."],
    expectedResults: [{ text: "Clicking the Sign in button shows the heading Welcome.", source: "pbi" }],
  }));
  assert.equal(buildCase(folder).wroteTest, true);
  const spec = read(folder, "777.spec.ts");
  assert.match(spec, /const returns = \[\]/);
  assert.match(spec, /lastHubUrl/);
  assert.match(spec, /backOrClose/);
  assert.match(spec, /noteLeave/);
  assert.doesNotMatch(spec, /await page\.goBack\(/);
  assert.doesNotMatch(spec, /isApps|appsUrl|sameTab|Motor Pool Reservation System.*waitFor/);
  assert.doesNotMatch(spec, /page\.waitForTimeout/);
});
