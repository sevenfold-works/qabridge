import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { inspect } from "../src/folder.js";
import { domLooksBusy, record, settleDomId, waitUntilQuiet } from "../src/record.js";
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

test("a Fiori generated id is dropped and a view suffix is kept", () => {
  assert.equal(settleDomId("__button0"), null);
  assert.equal(settleDomId("__xmlview1"), null);
  assert.deepEqual(settleDomId("__xmlview1--saveBtn"), { testId: "saveBtn", testAttr: "id-suffix" });
  assert.deepEqual(settleDomId("myComp---main--saveBtn"), { testId: "myComp---main--saveBtn", testAttr: "id" });
  const prefix = "sales---" + "ListReport".repeat(12);
  assert.deepEqual(settleDomId(`${prefix}--addEntry`), { testId: `${prefix}--addEntry`, testAttr: "id" });
  assert.equal(settleDomId(`${prefix}--item-__clone39-imgNav`), null);
});

test("a visible Fiori busy spinner counts as busy and a hidden one does not", () => {
  const shown = { style: { display: "block", visibility: "visible" }, getClientRects: () => [{}] };
  const hidden = { style: { display: "none", visibility: "visible" }, getClientRects: () => [{}] };
  const look = (nodes) => ({ querySelectorAll: () => nodes });
  assert.equal(domLooksBusy(look([shown]), (node) => node.style), true);
  assert.equal(domLooksBusy(look([hidden]), (node) => node.style), false);
  assert.equal(domLooksBusy(look([]), () => ({})), false);
});

test("the visit waits until the busy spinner has been gone for a moment", async () => {
  let time = 0;
  let checks = 0;
  const quiet = await waitUntilQuiet(async () => checks++ < 2, {
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
    timeout: 5000,
    quiet: 500,
    poll: 200,
  });
  assert.equal(quiet, true);
  let stuck = 0;
  const gaveUp = await waitUntilQuiet(async () => true, {
    now: () => stuck,
    sleep: async (ms) => {
      stuck += ms;
    },
    timeout: 1000,
    quiet: 500,
    poll: 200,
  });
  assert.equal(gaveUp, false);
});

test("a visit follows a tab the site opens", async () => {
  const http = await import("node:http");
  const { once } = await import("node:events");
  const { setTimeout: delay } = await import("node:timers/promises");
  const { chromium } = await import("playwright");
  const { watchContext } = await import("../src/record.js");
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    if (req.url === "/next") {
      res.end("<h1>ADEConnect</h1><a href=\"/apps\">Applications</a>");
      return;
    }
    res.end('<a id="go" href="/next" target="_blank">ADEConnect</a>');
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    const logs = [];
    const session = watchContext(context, { log: line => logs.push(line), settleMs: 100 });
    const page = await context.newPage();
    await page.goto(`${origin}/`);
    await delay(700);
    const popup = page.waitForEvent("popup");
    await page.click("#go");
    await popup;
    await delay(1500);
    session.stop();
    assert.ok(session.pages.some(item => item.url === `${origin}/`), session.pages);
    const next = session.pages.find(item => item.url === `${origin}/next`);
    assert.ok(next, session.pages);
    assert.ok(next.controls.some(c => c.name === "ADEConnect"), next.controls);
    assert.match(logs.join("\n"), /new browser tab/i);
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
});

test("closing the last tab ends the visit", async () => {
  const http = await import("node:http");
  const { once } = await import("node:events");
  const { setTimeout: delay } = await import("node:timers/promises");
  const { chromium } = await import("playwright");
  const { watchContext } = await import("../src/record.js");
  const server = http.createServer((_req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end("<h1>Home</h1>");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    let empty = 0;
    const session = watchContext(context, {
      settleMs: 50,
      onEmpty: () => { empty += 1; },
    });
    const first = await context.newPage();
    await first.goto(`${origin}/`);
    const second = await context.newPage();
    await second.goto(`${origin}/`);
    await first.close();
    await delay(50);
    assert.equal(empty, 0);
    assert.equal(context.pages().length, 1);
    await second.close();
    await delay(50);
    assert.equal(empty, 1);
    session.stop();
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }
});

