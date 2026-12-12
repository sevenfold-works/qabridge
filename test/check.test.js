import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { main } from "../src/cli.js";
import { inspect } from "../src/folder.js";
import { readyTexts, tempFolder, write } from "../src/support.js";

function fixture(t) {
  const cwd = path.dirname(tempFolder("pbi"));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const folder = path.join(cwd, "pbi", "pbi-42");
  fs.mkdirSync(folder);
  readyTexts(folder);
  const expected = "Clicking the Save button shows the heading Saved.";
  write(folder, "acceptance-criteria.txt", expected + "\r\n");
  write(folder, "handoff.md", "test handoff");
  write(folder, "screens.json", "\uFEFF" + JSON.stringify({
    screens: [{ url: "https://private.example/", controls: [
      { role: "button", name: "Save", testId: "save" },
      { role: "heading", name: "Saved", hidden: true },
    ] }],
  }));
  function reply(steps, text = expected) {
    write(folder, "copilot-reply.json", "\uFEFF" + JSON.stringify({
      steps, expectedResults: [{ text, source: "pbi" }],
    }, null, 2).replace(/\n/g, "\r\n"));
  }
  async function run(...args) {
    const logs = [];
    const unexpected = () => assert.fail("No browser, network, or prompt expected");
    const code = await main(["node", "qabridge", "42", ...args], {
      cwd, env: {}, log: (line) => logs.push(line), spawn: unexpected,
      fetch: unexpected, collect: unexpected, ask: unexpected,
    });
    return { code, output: logs.join("\n") };
  }
  return { folder, reply, run };
}

test("free-text steps and a missing field block even a partly matched test and give numbered reasons", async (t) => {
  const { folder, reply, run } = fixture(t);
  reply(["Add a scenario and save it.", "Enter private-value in Region [private-id].", "Click Save [save]."]);
  const check = await run("--check");
  assert.equal(check.code, 1);
  assert.match(check.output, /2 unresolved steps/);
  assert.match(check.output, /Step 1: Use Click/);
  assert.match(check.output, /Step 2: Control id not collected/);
  assert.doesNotMatch(check.output, /private|scenario/i);
  assert.equal(fs.existsSync(path.join(folder, "case.md")), false);
  assert.equal((await run()).code, 1);
  assert.equal(fs.existsSync(path.join(folder, "42.spec.ts")), false);
  const manual = fs.readFileSync(path.join(folder, "case.md"), "utf8");
  assert.match(manual, /## Gaps[\s\S]+Step 1:[\s\S]+Step 2:/);
  assert.equal(inspect(folder).action, "save-reply");
  reply(["Click Save [save]."]);
  fs.utimesSync(path.join(folder, "case.md"), new Date(0), new Date(0));
  assert.equal((await run()).code, 0);
  assert.equal(inspect(folder).action, "run");
});

test("a page open or a click without an automated check never becomes a screen-based test", async (t) => {
  const { folder, reply, run } = fixture(t);
  for (const steps of [[], ["Click Save [save]."]]) {
    write(folder, "acceptance-criteria.txt", "The order total is 10.");
    reply(steps, "The order total is 10.");
    const result = await run("--check");
    assert.equal(result.code, 1);
    assert.match(result.output, /No automated check/);
  }
  assert.equal((await run()).code, 1);
  assert.equal(fs.existsSync(path.join(folder, "42.spec.ts")), false);
});

test("--check compares even completed folders without running or rewriting anything", async (t) => {
  const { folder, reply, run } = fixture(t);
  reply(["Click Save [save]."]);
  assert.equal((await run()).code, 0);
  const spec = path.join(folder, "42.spec.ts");
  write(folder, "42.spec.ts", fs.readFileSync(spec, "utf8").replace(/\n/g, "\r\n"));
  write(folder, "result.txt", "previous result");
  const good = await run("--check");
  assert.equal(good.code, 0);
  assert.match(good.output, /matches a fresh build/);
  assert.match(good.output, /result.txt/);
  write(folder, "42.spec.ts", "old test");
  const before = fs.readdirSync(folder).map((file) => fs.readFileSync(path.join(folder, file), "utf8"));
  const stale = await run("--check");
  assert.equal(stale.code, 1);
  assert.match(stale.output, /differs/);
  assert.deepEqual(fs.readdirSync(folder).map((file) => fs.readFileSync(path.join(folder, file), "utf8")), before);
});

test("--check never creates a folder or accepts options that do work", async (t) => {
  const { folder, run } = fixture(t);
  fs.renameSync(folder, folder + "-aside");
  for (const args of [[], ["--menu"], ["--screenshot"], ["--push", "org", "project", "1", "2"], ["--pull", "org", "project"]]) {
    assert.equal((await run("--check", ...args)).code, 1);
  }
  assert.equal(fs.existsSync(folder), false);
});

test("incorrect formats identify the input without printing its contents", async (t) => {
  const { folder, reply, run } = fixture(t);
  reply([{ action: "private-click" }]);
  assert.match((await run("--check")).output, /steps must be a list/);
  write(folder, "copilot-reply.json", "private malformed JSON");
  assert.match((await run("--check")).output, /copilot-reply.json/);
  reply([]);
  write(folder, "screens.json", "private malformed JSON");
  const result = await run("--check");
  assert.equal(result.code, 1);
  assert.match(result.output, /screens.json/);
  assert.doesNotMatch(result.output, /private/);
});
