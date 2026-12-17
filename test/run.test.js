import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { saveRun, specFilter } from "../src/run.js";
import { childProcess, readyTexts, tempFolder, write } from "../src/support.js";

function withSpec(name = "run-pbi") {
  const folder = tempFolder(name);
  readyTexts(folder);
  write(folder, `${name}.spec.ts`, "test('x', async () => {});\n");
  return folder;
}

test("AE2 a fail note and a green run keep both, and the result does not claim the business rule was proved", async () => {
  const folder = withSpec("ae2");
  write(folder, "session-note.txt", "fail\n");
  const logs = [];
  await saveRun(folder, {
    env: {},
    log: (line) => logs.push(line),
    spawn() {
      return childProcess({ code: 0, stdout: "passed ok\n" });
    },
    stdout: { write() {} },
  });
  const result = fs.readFileSync(path.join(folder, "result.txt"), "utf8");
  assert.match(result, /Result: passed/);
  assert.doesNotMatch(result, /business rule was proved/);
  assert.equal(fs.readFileSync(path.join(folder, "session-note.txt"), "utf8"), "fail\n");
});

test("showing the browser passes --headed and a normal run does not", async () => {
  const calls = [];
  const spawn = (_cmd, args) => {
    calls.push(args);
    return childProcess({ code: 0 });
  };
  await saveRun(withSpec("plain"), { env: {}, log() {}, spawn });
  await saveRun(withSpec("headed"), { env: {}, headed: true, log() {}, spawn });
  assert.equal(calls[0].includes("--headed"), false);
  assert.equal(calls[1].includes("--headed"), true);
});

test("a red run is failed and is not called a broken business rule", async () => {
  const folder = withSpec("red");
  await saveRun(folder, {
    env: {},
    log() {},
    spawn() {
      return childProcess({ code: 1 });
    },
  });
  const result = fs.readFileSync(path.join(folder, "result.txt"), "utf8");
  assert.match(result, /Result: failed/);
  assert.doesNotMatch(result, /business rule is broken/);
  assert.doesNotMatch(result, /business defect/);
});

test("a runner that does not finish pass or fail writes no result", async () => {
  const folder = withSpec("crash");
  await saveRun(folder, {
    env: {},
    log() {},
    spawn() {
      return childProcess({ code: 2 });
    },
  });
  assert.equal(fs.existsSync(path.join(folder, "result.txt")), false);
});

test("an existing green result is not run again", async () => {
  const folder = withSpec("kept");
  write(folder, "session-note.txt", "fail\n");
  write(folder, "result.txt", "PBI: kept\nResult: passed\nA test was run for this PBI. This does not prove the business rule.\n");
  let started = false;
  await saveRun(folder, {
    env: {},
    log() {},
    spawn() {
      started = true;
      return childProcess({ code: 1 });
    },
  });
  assert.equal(started, false);
  assert.match(fs.readFileSync(path.join(folder, "result.txt"), "utf8"), /Result: passed/);
  assert.equal(fs.readFileSync(path.join(folder, "session-note.txt"), "utf8"), "fail\n");
});

test("a missing generated test does not invent a result", async () => {
  const folder = tempFolder("no-spec");
  readyTexts(folder);
  let started = false;
  await saveRun(folder, {
    env: {},
    log() {},
    spawn() {
      started = true;
      return childProcess({ code: 0 });
    },
  });
  assert.equal(started, false);
  assert.equal(fs.existsSync(path.join(folder, "result.txt")), false);
});

test("screenshot writes one picture call per assertion in a new run folder", async () => {
  const folder = withSpec("shot");
  write(
    folder,
    "shot.spec.ts",
    [
      "import { test, expect } from '@playwright/test';",
      "test('x', async ({ page }) => {",
      "  await expect(page).toHaveURL(/\\/inventory\\.html/);",
      "  await expect(page.locator('[data-test=\"back-to-products\"]')).toBeVisible();",
      "});",
      "",
    ].join("\n"),
  );
  write(folder, "result.txt", "PBI: shot\nResult: passed\nold\n");
  let specArg = "";
  await saveRun(folder, {
    screenshot: true,
    env: {},
    log() {},
    spawn(_command, args) {
      specArg = args.at(-1);
      return childProcess({ code: 0 });
    },
  });
  const runs = path.join(folder, "runs");
  const snapshot = path.join(runs, fs.readdirSync(runs)[0], "run.spec.ts");
  assert.match(snapshot, new RegExp(specArg));
  const text = fs.readFileSync(snapshot, "utf8");
  assert.match(text, /01-toHaveURL\.png/);
  assert.match(text, /02-toBeVisible\.png/);
  assert.match(text, /try \{/);
  assert.match(fs.readFileSync(path.join(folder, "result.txt"), "utf8"), /Result: passed/);
  assert.doesNotMatch(fs.readFileSync(path.join(folder, "shot.spec.ts"), "utf8"), /screenshot/);
});

test("the runner starts Playwright with node so Windows can find it", async () => {
  const folder = withSpec("win");
  let command = "";
  let args = [];
  await saveRun(folder, {
    env: {},
    log() {},
    spawn(cmd, argv) {
      command = cmd;
      args = argv;
      return childProcess({ code: 0 });
    },
  });
  assert.equal(command, process.execPath);
  assert.equal(args[1], "test");
  assert.equal(path.basename(args[0]), "cli.js");
  assert.match(path.join(folder, "win.spec.ts"), new RegExp(args.at(-1)));
  assert.equal(args.includes("npx"), false);
});

test("Playwright matches only the requested Windows path, including spaces and punctuation", () => {
  const file = String.raw`C:\Users\QA (Team)\OneDrive [test]\pbi-12926\12926.spec.ts`;
  const pattern = new RegExp(specFilter(file));
  assert.match(file, pattern);
  assert.doesNotMatch(file + ".bak", pattern);
  assert.doesNotMatch(file.replace(".spec", "-spec"), pattern);
});

test("a saved page-open-only spec cannot produce a pass, even in screenshot mode", async () => {
  const folder = withSpec("old");
  write(folder, "old.spec.ts", "// Expected: Something happens\r\n  await page.goto('https://example.test');\r\n");
  for (const screenshot of [false, true]) {
    const result = await saveRun(folder, { screenshot, log() {}, spawn: () => assert.fail("must not run") });
    assert.equal(result.reason, "navigation-only");
  }
  assert.equal(fs.existsSync(path.join(folder, "result.txt")), false);
  assert.equal(fs.existsSync(path.join(folder, "runs")), false);
});

test("runner output is passed through", async () => {
  const folder = withSpec("out");
  let seen = "";
  await saveRun(folder, {
    env: {},
    log() {},
    spawn() {
      return childProcess({ code: 0, stdout: "locator failed visibly\n" });
    },
    stdout: {
      write(chunk) {
        seen += chunk;
      },
    },
  });
  assert.match(seen, /locator failed visibly/);
});
