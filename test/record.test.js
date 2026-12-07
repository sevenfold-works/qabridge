import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { inspect } from "../src/folder.js";
import { record } from "../src/record.js";
import { readyTexts, tempFolder, write } from "../src/support.js";

test("the visit receives no tokens and saves control names", async () => {
  const folder = tempFolder("rec");
  readyTexts(folder);
  write(folder, "acceptance-criteria.txt", "The cart page is at /cart.html.\n");
  let seenEnv;
  const logs = [];
  const result = await record(folder, {
    env: { AZURE_DEVOPS_READ_PAT: "read-pat-value", AZURE_DEVOPS_WRITE_PAT: "write-pat-value", PATH: "/usr/bin" },
    log: (line) => logs.push(line),
    collect({ env }) {
      seenEnv = env;
      return {
        pages: [{
          url: "https://example.test/cart.html",
          controls: [
            { role: "button", name: "Checkout" },
            { role: "textbox", name: "Password" },
          ],
        }],
      };
    },
  });
  const saved = fs.readFileSync(path.join(folder, "screens.json"), "utf8");
  assert.equal(result.ok, true);
  assert.match(logs.join("\n"), /does not save a test/);
  assert.match(logs.join("\n"), /screenshot is not needed/i);
  assert.match(logs.join("\n"), /\/cart\.html/);
  assert.match(saved, /Checkout/);
  assert.doesNotMatch(saved, /secret/);
  assert.equal(seenEnv.AZURE_DEVOPS_READ_PAT, undefined);
  assert.equal(seenEnv.AZURE_DEVOPS_WRITE_PAT, undefined);
  assert.equal(seenEnv.PATH, "/usr/bin");
});

test("a visit with no screens leaves the folder on collect", async () => {
  const folder = tempFolder("none");
  readyTexts(folder);
  const logs = [];
  const result = await record(folder, {
    env: {},
    log: (line) => logs.push(line),
    collect() {
      return { pages: [] };
    },
  });
  assert.equal(result.ok, false);
  assert.match(logs.join("\n"), /No screen was collected/);
  assert.equal(fs.existsSync(path.join(folder, "screens.json")), false);
  assert.equal(inspect(folder).action, "record");
  assert.equal(fs.existsSync(path.join(folder, "handoff.md")), false);
});

test("an interrupted visit deletes a partial screen file", async () => {
  const folder = tempFolder("stop");
  readyTexts(folder);
  write(folder, "screens.json", "{\"screens\":[]}\n");
  await record(folder, {
    env: {},
    log() {},
    collect() {
      return { interrupted: true, pages: [{ url: "https://example.test", controls: [{ role: "button", name: "Save" }] }] };
    },
  });
  assert.equal(fs.existsSync(path.join(folder, "screens.json")), false);
  assert.equal(inspect(folder).action, "record");
});

test("a missing browser prints the install step", async () => {
  const folder = tempFolder("browser");
  readyTexts(folder);
  const logs = [];
  const result = await record(folder, {
    env: {},
    log: (line) => logs.push(line),
    collect() {
      throw new Error("browserType.launch: Executable doesn't exist");
    },
  });
  assert.equal(result.ok, false);
  assert.match(logs.join("\n"), /npx playwright install chromium/);
});
