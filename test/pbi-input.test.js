import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { main } from "../src/cli.js";
import { inspect } from "../src/folder.js";
import { tempFolder, write } from "../src/support.js";

function fixture(t) {
  const cwd = path.dirname(tempFolder("pbi"));
  const folder = path.join(cwd, "pbi", "pbi-42");
  fs.mkdirSync(folder);
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const logs = [];
  const unexpected = () => assert.fail("Unexpected network, browser or test run");
  const run = (args = [], overrides = {}) => main(["node", "qabridge", "42", ...args], {
    cwd, env: {}, log: (line) => logs.push(line), collect: unexpected, fetch: unexpected, spawn: unexpected,
    ...overrides,
  });
  return { folder, run, logs };
}

test("one unstructured work item feeds the visit, handoff, manual case, script and offline check", async (t) => {
  const { folder, run, logs } = fixture(t);
  const url = "https://example.test/order";
  const expected = "Clicking the Save button shows the heading Saved.";
  const text = `Open ${url}\r\nUse a quantity > 0 and < 5.\r\n${expected}`;
  write(folder, "pbi.txt", `\uFEFF${text}\r\n`);
  write(folder, "extra.txt", "Only an extra note.");
  const controls = [{ role: "button", name: "Save" }, { role: "heading", name: "Saved" }];
  assert.equal(await run([], { collect: () => ({ pages: [{ url, controls }] }) }), 0);
  assert.ok(logs.includes(`- ${url}`));
  assert.equal(await run(), 0);
  const read = (name) => fs.readFileSync(path.join(folder, name), "utf8");
  const handoff = read("handoff.md");
  assert.equal(handoff.split(text).length, 2);
  assert.ok(handoff.includes("## Extra notes\n\nOnly an extra note."));
  assert.doesNotMatch(handoff, /## Acceptance criteria/);
  write(folder, "copilot-reply.json", JSON.stringify({
    steps: ["Click the Save button."],
    expectedResults: [
      { text: expected, source: "pbi" },
      { text: "Only an extra note.", source: "pbi" },
    ],
  }));
  assert.equal(await run(), 0);
  assert.ok(read("case.md").includes(expected));
  assert.doesNotMatch(read("case.md"), /Only an extra note/);
  assert.match(read("steps.json"), /"name": "Saved"/);
  assert.match(read("steps.json"), /"op": "see"/);
  assert.equal(await run(["--check"]), 0);
  assert.equal(read("pbi.txt"), `\uFEFF${text}\r\n`);
  assert.equal(fs.existsSync(path.join(folder, "description.txt")), false);
});

test("a blank or mixed work item stops without choosing a source or overwriting local files", async (t) => {
  const { folder, run, logs } = fixture(t);
  write(folder, "pbi.txt", " \r\n");
  assert.equal(await run(), 1);
  assert.match(logs.at(-1), /pbi\.txt/);
  assert.equal(await run(["--pull", "org", "project"], { env: { AZURE_DEVOPS_READ_PAT: "unused" } }), 1);
  write(folder, "pbi.txt", "Combined work item.");
  write(folder, "acceptance-criteria.html", "<p>Other version.</p>");
  assert.equal(await run(), 1);
  assert.match(logs.at(-1), /two PBI formats/);
  assert.deepEqual(fs.readdirSync(folder).sort(), ["acceptance-criteria.html", "pbi.txt"]);
});

test("correcting the combined work item lets a blocked case rebuild", (t) => {
  const { folder } = fixture(t);
  write(folder, "pbi.txt", "Save an order.");
  write(folder, "screens.json", '{"screens":[]}');
  write(folder, "handoff.md", "Instructions");
  write(folder, "copilot-reply.json", "{}");
  write(folder, "case.md", "Gap: no expected result survived");
  const later = new Date(Date.now() + 10000);
  fs.utimesSync(path.join(folder, "case.md"), later, later);
  assert.equal(inspect(folder).action, "save-reply");
  const corrected = new Date(later.getTime() + 10000);
  fs.utimesSync(path.join(folder, "pbi.txt"), corrected, corrected);
  assert.equal(inspect(folder).action, "build");
});
