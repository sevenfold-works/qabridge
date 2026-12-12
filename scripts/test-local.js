import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { main } from "../src/cli.js";
import { readControls } from "../src/record.js";

// Exercise the real runner from a folder with spaces and regex punctuation.
// Keep it under the project so the generated spec can import @playwright/test.
const root = fileURLToPath(new URL("../", import.meta.url));
const cwd = fs.mkdtempSync(path.join(root, "qabridge (local) "));
const folder = path.join(cwd, "pbi", "pbi-1");
const write = (name, text) => fs.writeFileSync(path.join(folder, name), text);
const read = (name) => fs.readFileSync(path.join(folder, name), "utf8");
const id = `sample---${"ProductView".repeat(8)}--save`;
const server = http.createServer((_request, response) => {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(`<label for="region">Region</label><input id="region">
    <button id="${id}" onclick="document.querySelector('h2').hidden = document.querySelector('input').value !== 'North'">Save</button>
    <h2 hidden>Saved</h2>`);
});

async function collect({ env }) {
  const browser = await chromium.launch({ env });
  try {
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    return { pages: [{ url: page.url(), controls: await readControls(page) }] };
  } finally {
    await browser.close();
  }
}

let stage = "starting the local example";
async function run(label, ...args) {
  stage = label;
  const code = await main(["node", "qabridge", "1", ...args], { cwd, collect });
  assert.equal(code, 0);
}

try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  fs.mkdirSync(folder, { recursive: true });
  const expected = "Clicking the Save button shows the heading Saved.";
  write("description.txt", "Enter North in Region and save.\r\n");
  write("acceptance-criteria.txt", `${expected}\r\n`);
  await run("opening Chromium and reading controls");
  await run("writing the handoff");
  assert.ok(read("handoff.md").includes(`Save [${id}]`));
  // A fixed reply isolates the machine and generator from Copilot's wording.
  write("copilot-reply.json", "\uFEFF" + JSON.stringify({
    steps: ["Enter North in Region [region].", `Click the Save button [${id}].`],
    expectedResults: [{ text: expected, source: "pbi" }],
  }, null, 2).replace(/\n/g, "\r\n"));
  await run("generating the test");
  await run("checking the saved test", "--check");
  await run("running Playwright");
  assert.match(read("result.txt"), /^Result: passed$/m);
  console.log("Local test passed. Chromium filled the field, clicked Save and checked the heading.");
} catch {
  console.error(`Local test stopped while ${stage}. No customer application was used.`);
  process.exitCode = 1;
} finally {
  server.close();
  fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 3 });
}
