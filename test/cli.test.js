import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { main } from "../src/cli.js";
import { childProcess, readyTexts, write } from "../src/support.js";

function finishedFolder(number = "789") {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-cli-"));
  const folder = path.join(cwd, "pbi", `pbi-${number}`);
  fs.mkdirSync(folder, { recursive: true });
  readyTexts(folder);
  write(folder, "clicks.spec.ts", "await page.goto('https://example.test');\n");
  write(folder, "handoff.md", "# handoff\n");
  write(folder, "copilot-reply.json", "{}\n");
  write(folder, "case.md", "# case\n");
  write(folder, `${number}.spec.ts`, "test('x', () => {});\n");
  write(folder, "result.txt", "Result: passed\n");
  write(folder, "session-note.txt", "pass\n");
  return { cwd, folder };
}

test("a PBI number creates pbi/pbi-<number>", async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-cli-"));
  const code = await main(["node", "qabridge", "123"], { cwd, log() {} });
  const folder = path.join(cwd, "pbi", "pbi-123");
  assert.equal(code, 1);
  assert.equal(fs.existsSync(folder), true);
  assert.equal(fs.statSync(folder).isDirectory(), true);
});

test("pull writes into pbi/pbi-<number> using that number", async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-cli-"));
  let seen = "";
  const code = await main(["node", "qabridge", "123", "--pull", "org", "proj"], {
    cwd,
    env: { AZURE_DEVOPS_READ_PAT: "read-pat-value" },
    log() {},
    fetch: async (url) => {
      seen = url;
      return {
        status: 200,
        ok: true,
        async text() {
          return JSON.stringify({
            id: 123,
            fields: {
              "System.Description": "<p>The user can save an order.</p>",
              "Microsoft.VSTS.Common.AcceptanceCriteria": "<p>The order total is 10.</p>",
            },
          });
        },
      };
    },
  });
  const folder = path.join(cwd, "pbi", "pbi-123");
  assert.equal(code, 0);
  assert.match(seen, /workitems\/123/);
  assert.match(fs.readFileSync(path.join(folder, "description.txt"), "utf8"), /save an order/i);
});

test("menu Enter on a handoff step writes the handoff", async () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-cli-"));
  const folder = path.join(cwd, "pbi", "pbi-789");
  fs.mkdirSync(folder, { recursive: true });
  readyTexts(folder);
  write(folder, "clicks.spec.ts", "await page.goto('https://example.test');\n");
  const lines = [];
  const code = await main(["node", "qabridge", "789", "--menu"], {
    cwd,
    log: (line) => lines.push(line),
    ask: async () => "",
  });
  assert.equal(code, 0);
  assert.match(lines[0], /Press Enter to do the next step/);
  assert.equal(fs.existsSync(path.join(folder, "handoff.md")), true);
});

test("menu can run the test again and leaves the earlier files", async () => {
  const { cwd, folder } = finishedFolder();
  let spawned = false;
  const code = await main(["node", "qabridge", "789", "--menu"], {
    cwd,
    log() {},
    ask: async () => "5",
    spawn() {
      spawned = true;
      return childProcess({ code: 0, stdout: "1 passed\n" });
    },
  });
  assert.equal(code, 0);
  assert.equal(spawned, true);
  assert.match(fs.readFileSync(path.join(folder, "result.txt"), "utf8"), /Result: passed/);
  assert.equal(fs.existsSync(path.join(folder, "clicks.spec.ts")), true);
  assert.equal(fs.readFileSync(path.join(folder, "session-note.txt"), "utf8"), "pass\n");
  assert.match(fs.readFileSync(path.join(folder, "description.txt"), "utf8"), /save an order/);
});

test("menu record-again removes the later files and records", async () => {
  const { cwd, folder } = finishedFolder();
  const code = await main(["node", "qabridge", "789", "--menu"], {
    cwd,
    log() {},
    ask: async () => "1",
    collect() {
      return { pages: [{ url: "https://example.test/again", controls: [{ role: "button", name: "Save" }] }] };
    },
  });
  assert.equal(code, 0);
  assert.match(fs.readFileSync(path.join(folder, "screens.json"), "utf8"), /again/);
  for (const name of ["clicks.spec.ts", "handoff.md", "copilot-reply.json", "case.md", "789.spec.ts", "result.txt"]) {
    assert.equal(fs.existsSync(path.join(folder, name)), false, name);
  }
  assert.equal(fs.readFileSync(path.join(folder, "session-note.txt"), "utf8"), "pass\n");
  assert.equal(fs.existsSync(path.join(folder, "description.txt")), true);
});

test("a menu answer that is not Enter or a listed number changes nothing", async () => {
  const { cwd, folder } = finishedFolder();
  const code = await main(["node", "qabridge", "789", "--menu"], {
    cwd,
    log() {},
    ask: async () => "9",
    spawn() {
      throw new Error("should not run");
    },
  });
  assert.equal(code, 1);
  assert.equal(fs.existsSync(path.join(folder, "result.txt")), true);
  assert.equal(fs.existsSync(path.join(folder, "handoff.md")), true);
});
