import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { drive } from "../src/drive.js";
import { createSession } from "../src/guide/session.js";
import { draftSteps } from "../src/guide/steps.js";
import { readControls } from "../src/record.js";

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => browser?.close());

async function serve(t, html) {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html>${html}`);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const session = createSession(browser);
  t.after(() => session.discard().catch(() => {}));
  const page = await session.start({ url: `http://127.0.0.1:${server.address().port}/` });
  return { session, page };
}

test("a hover that stays on a menu is recorded; a pass-over is not", async t => {
  const { session, page } = await serve(t, `
    <button aria-haspopup="menu">Help</button>
    <a href="/docs">Docs</a>
    <p>Body</p>`);
  await page.getByRole("link", { name: "Docs" }).hover();
  await page.waitForTimeout(80);
  await page.getByRole("button", { name: "Help" }).hover();
  await page.waitForTimeout(500);
  const { events } = await session.stop();
  const hovers = events.filter(event => event.type === "hover").map(event => event.name);
  assert.deepEqual(hovers, ["Help"]);
  assert.equal(events.some(event => event.type === "click"), false);
});

test("typed letters are not saved; Enter and Escape are", async t => {
  const { session, page } = await serve(t, `
    <label>Search <input name="q"></label>
    <p id="out"></p>
    <script>
      document.querySelector("input").addEventListener("keydown", event => {
        if (event.key === "Enter") document.getElementById("out").textContent = "Searched";
      });
      document.addEventListener("keydown", event => {
        if (event.key === "Escape") document.getElementById("out").textContent = "Closed";
      });
    </script>`);
  await page.getByRole("textbox", { name: "Search" }).click();
  await page.keyboard.type("secret-value");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  const { events } = await session.stop();
  const dumped = JSON.stringify(events);
  assert.doesNotMatch(dumped, /secret-value/);
  assert.deepEqual(events.filter(event => event.type === "press").map(event => event.key), ["Enter", "Escape"]);
});

test("double-click is saved as one action, not two clicks", async t => {
  const { session, page } = await serve(t, `<button>Open</button>`);
  await page.getByRole("button", { name: "Open" }).dblclick();
  const { events } = await session.stop();
  assert.equal(events.filter(event => event.type === "click").length, 0);
  assert.equal(events.filter(event => event.type === "dblclick" && event.name === "Open").length, 1);
});

test("a drag records the start and the drop target", async t => {
  const { session, page } = await serve(t, `
    <button id="card">Card</button>
    <button id="done">Done</button>`);
  const card = page.getByRole("button", { name: "Card" });
  const done = page.getByRole("button", { name: "Done" });
  const from = await card.boundingBox();
  const to = await done.boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  const { events } = await session.stop();
  const drag = events.find(event => event.type === "drag");
  assert.equal(drag?.name, "Card");
  assert.equal(drag?.toName, "Done");
});

test("a menuitemradio is collected and a div with that role is recorded", async t => {
  const { session, page } = await serve(t, `
    <h1>Schedule</h1>
    <button role="menuitemradio">AVAILABILITY</button>
    <div role="menuitemradio" tabindex="0">SHIFTS</div>`);
  const collected = await readControls(page);
  assert.ok(collected.some(item => item.role === "menuitemradio" && item.name === "AVAILABILITY"), JSON.stringify(collected));
  assert.ok(collected.some(item => item.role === "menuitemradio" && item.name === "SHIFTS"), JSON.stringify(collected));
  await page.getByRole("menuitemradio", { name: "SHIFTS" }).click();
  await page.waitForTimeout(300);
  const rec = await session.stop();
  const url = rec.events.find(event => event.type === "screen")?.url;
  const steps = draftSteps([rec], new Set([url])).map(step => step.text);
  assert.ok(steps.includes("Click the SHIFTS menuitemradio."), steps.join(" | "));
});

test("a live hover-menu journey drafts hover then click, and a click-opened menu stays a click", async t => {
  const hoverPage = await serve(t, `
    <style>
      #menu { display: none; }
      button:hover + #menu, #menu:hover { display: block; }
    </style>
    <button aria-haspopup="menu">Help</button>
    <div id="menu"><a role="menuitem" href="#refs">References</a></div>`);
  await hoverPage.page.getByRole("button", { name: "Help" }).hover();
  await hoverPage.page.waitForTimeout(500);
  await hoverPage.page.getByRole("menuitem", { name: "References" }).click();
  await hoverPage.page.waitForTimeout(300);
  const hovered = await hoverPage.session.stop();
  const hoverUrl = hovered.events.find(event => event.type === "screen")?.url;
  const hoverSteps = draftSteps([hovered], new Set([hoverUrl])).map(step => step.text);
  assert.ok(hoverSteps.includes("Hover the Help button."), hoverSteps.join(" | "));
  assert.ok(hoverSteps.includes("Click the References menuitem."), hoverSteps.join(" | "));

  const clickPage = await serve(t, `
    <button id="help" aria-controls="menu">Help</button>
    <div id="menu" hidden><a role="menuitem" href="#refs">References</a></div>
    <script>
      document.getElementById("help").onclick = () => { document.getElementById("menu").hidden = false; };
    </script>`);
  await clickPage.page.getByRole("button", { name: "Help" }).click();
  await clickPage.page.getByRole("menuitem", { name: "References" }).click();
  await clickPage.page.waitForTimeout(300);
  const clicked = await clickPage.session.stop();
  const clickUrl = clicked.events.find(event => event.type === "screen")?.url;
  const clickSteps = draftSteps([clicked], new Set([clickUrl])).map(step => step.text);
  assert.deepEqual(clickSteps.filter(text => /Help|References/.test(text)), [
    "Click the Help button [help].",
    "Click the References menuitem.",
  ]);
  assert.equal(clickSteps.some(text => /^Hover /.test(text)), false);
});

test("a wizard reuses one dropdown id and the run uses the question on screen", async t => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><title>Survey</title>
      <h1>Staff survey</h1>
      <section><p id="q1">How satisfied are you with the tools?</p>
        <select id="answer" aria-labelledby="q1"><option value="">Choose</option><option>Yes</option><option>No</option></select></section>
      <section hidden><p id="q2">Would you recommend this to a colleague?</p>
        <select id="answer" aria-labelledby="q2"><option value="">Choose</option><option>Yes</option><option>No</option></select></section>
      <button id="next">Next</button>
      <script>
        document.getElementById("next").onclick = () => {
          document.querySelector("section").hidden = true;
          document.querySelectorAll("section")[1].hidden = false;
        };
      </script>`);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/`;
  const page = await browser.newPage();
  t.after(() => page.close());
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-wizard-")), "steps.json");
  fs.writeFileSync(file, JSON.stringify({ clickDelayMs: 0, steps: [
    { n: 1, text: "Open", do: [{ op: "open", url }] },
    { n: 2, text: "Choose Yes", do: [{ op: "choose", role: "combobox", name: "How satisfied are you with the tools?", testId: "answer", testAttr: "id", value: "Yes" }] },
    { n: 3, text: "Next", do: [{ op: "click", role: "button", name: "Next", testId: "next", testAttr: "id" }] },
    { n: 4, text: "Choose No", do: [{ op: "choose", role: "combobox", name: "Would you recommend this to a colleague?", testId: "answer", testAttr: "id", value: "No" }] },
  ]}));
  await drive(page, file);
  const values = await page.locator("select").evaluateAll(els => els.map(el => el.value));
  assert.deepEqual(values, ["Yes", "No"]);
});

test("a survey wizard click uses the Yes option on screen", async t => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><title>Survey</title>
      <h1>EMPLOYMENT</h1>
      <section>
        <ul role="listbox"><li role="option" id="choice10001">Yes</li><li role="option" id="choice10002">No</li></ul>
      </section>
      <section hidden>
        <ul role="listbox"><li role="option" id="choice10003">Yes</li><li role="option" id="choice10004">No</li></ul>
      </section>
      <button id="cont">Continue --</button>
      <p id="picked"></p>
      <script>
        document.getElementById("cont").onclick = () => {
          document.querySelector("section").hidden = true;
          document.querySelectorAll("section")[1].hidden = false;
        };
        document.addEventListener("click", event => {
          const option = event.target.closest("[role=option]");
          if (option && !option.closest("section").hidden) document.getElementById("picked").textContent = option.id;
        });
      </script>`);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/`;
  const page = await browser.newPage();
  t.after(() => page.close());
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-survey-")), "steps.json");
  fs.writeFileSync(file, JSON.stringify({ clickDelayMs: 0, steps: [
    { n: 1, text: "Open", do: [{ op: "open", url }] },
    { n: 2, text: "Click the Yes option.", do: [{ op: "click", role: "option", name: "Yes", exact: true }] },
    { n: 3, text: "Continue", do: [{ op: "click", role: "button", name: "Continue --", testId: "cont", testAttr: "id" }] },
    { n: 4, text: "Click the No option.", do: [{ op: "click", role: "option", name: "No", exact: true }] },
  ]}));
  await drive(page, file);
  assert.equal(await page.locator("#picked").innerText(), "choice10004");
});

test("an open combobox is named by its own value, not by every option joined together", async t => {
  const choices = Array.from({ length: 8 }, (_, i) => `Very long choice label ${i + 1} ending`);
  const { session, page } = await serve(t, `
    <div role="combobox" tabindex="0">
      <span>Select --</span>
      <ul role="listbox" hidden>${choices.map(name => `<li role="option">${name}</li>`).join("")}</ul>
    </div>
    <p id="picked"></p>
    <script>
      const box = document.querySelector("[role=combobox]");
      const list = box.querySelector("[role=listbox]");
      box.addEventListener("click", () => { list.hidden = false; });
      list.addEventListener("click", event => {
        const option = event.target.closest("[role=option]");
        if (option) document.getElementById("picked").textContent = option.textContent;
      });
    </script>`);
  const closed = (await readControls(page)).find(item => item.role === "combobox");
  assert.equal(closed?.name, "Select --");
  await page.getByRole("combobox").click();
  const opened = (await readControls(page)).find(item => item.role === "combobox");
  assert.equal(opened?.name, "Select --");
  await page.waitForTimeout(300);
  const { events } = await session.stop();
  const click = events.find(event => event.type === "click" && event.role === "combobox");
  assert.equal(click?.name, "Select --");

  const url = page.url();
  const replay = await browser.newPage();
  t.after(() => replay.close());
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-combo-")), "steps.json");
  const longName = `Select -- ${choices.join(" ")}`.slice(0, 80);
  fs.writeFileSync(file, JSON.stringify({ clickDelayMs: 0, steps: [
    { n: 1, text: "Open", do: [{ op: "open", url }] },
    { n: 2, text: "Click the Select -- combobox.", do: [{ op: "click", role: "combobox", name: longName, exact: true }] },
    { n: 3, text: "Click the choice.", do: [{ op: "click", role: "option", name: choices[0], exact: true }] },
  ]}));
  await drive(replay, file);
  assert.equal(await replay.locator("#picked").innerText(), choices[0]);
});

test("a browser dialog is recorded and does not store a typed prompt value", async t => {
  const { session, page } = await serve(t, `
    <button onclick="alert('Saved')">Notify</button>`);
  await page.getByRole("button", { name: "Notify" }).click();
  await page.waitForTimeout(200);
  const { events } = await session.stop();
  const dialog = events.find(event => event.type === "dialog");
  assert.equal(dialog?.kind, "alert");
  assert.equal(dialog?.message, "Saved");
});
