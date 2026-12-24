import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { writeHandoff } from "../src/handoff.js";
import { readyTexts, tempFolder, write } from "../src/support.js";

const script = fs.readFileSync(new URL("./fixtures/click-script.txt", import.meta.url), "utf8");

function folderWithScript(extra = "") {
  const folder = tempFolder("hand");
  readyTexts(folder);
  write(folder, "clicks.spec.ts", extra ? `${script}\n${extra}\n` : script);
  return folder;
}

test("screen text asserts are left out of the handoff", () => {
  const folder = folderWithScript();
  writeHandoff(folder);
  const handoff = fs.readFileSync(path.join(folder, "handoff.md"), "utf8");
  assert.doesNotMatch(handoff, /toHaveText/);
  assert.match(handoff, /getByRole\('button'/);
});

test("a password fill is replaced before the handoff", () => {
  const folder = folderWithScript();
  writeHandoff(folder);
  const handoff = fs.readFileSync(path.join(folder, "handoff.md"), "utf8");
  assert.doesNotMatch(handoff, /s3cret/);
  assert.match(handoff, /fill\('\*\*\*'\)/);
});

test("trace and video names in the folder are not written into the handoff", () => {
  const folder = folderWithScript("await page.click('trace.zip');\n");
  write(folder, "trace.zip", "trace-bytes");
  write(folder, "session.webm", "video-bytes");
  writeHandoff(folder);
  const handoff = fs.readFileSync(path.join(folder, "handoff.md"), "utf8");
  assert.doesNotMatch(handoff, /trace\.zip/);
  assert.doesNotMatch(handoff, /\.zip/);
  assert.doesNotMatch(handoff, /session\.webm/);
});

test("a screen list is the handoff and the click script is left out", () => {
  const folder = folderWithScript();
  write(folder, "screens.json", `${JSON.stringify({
    screens: [{ url: "https://example.test/cart.html", controls: [{ role: "button", name: "Checkout" }] }],
  })}\n`);
  writeHandoff(folder);
  const handoff = fs.readFileSync(path.join(folder, "handoff.md"), "utf8");
  assert.match(handoff, /not a test script/);
  assert.match(handoff, /button: Checkout/);
  assert.match(handoff, /one action per string/i);
  assert.match(handoff, /Click the Add Scenario button \[add-scenario\]/);
  assert.match(handoff, /Enter North in Region \[region\]/);
  assert.match(handoff, /Choose Standard in Plan \[plan\]/);
  assert.match(handoff, /wizard can reuse one dropdown id/i);
  assert.match(handoff, /only one JSON object/i);
  assert.doesNotMatch(handoff, /toHaveText/);
  assert.doesNotMatch(handoff, /Click script/);
});

test("a token value in the click script is replaced", () => {
  const token = "read-pat-value-xyz";
  const folder = folderWithScript(`const leaked = '${token}';`);
  writeHandoff(folder, [token, "write-pat-value-xyz"]);
  const handoff = fs.readFileSync(path.join(folder, "handoff.md"), "utf8");
  assert.doesNotMatch(handoff, /read-pat-value-xyz/);
  assert.doesNotMatch(handoff, /write-pat-value-xyz/);
});
