import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createSession, mainHeading } from "../src/guide/session.js";

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => browser?.close());

async function headingOf(html) {
  const page = await browser.newPage();
  try {
    await page.setContent(html);
    return await page.evaluate(mainHeading);
  } finally {
    await page.close();
  }
}

test("skips a side panel heading that comes first", async () => {
  const side = '<div id="left"><h2>Customer Login</h2></div>';
  assert.equal(await headingOf(`${side}<div id="right"><h1>Customer Care</h1></div>`), "Customer Care");
  assert.equal(await headingOf(`${side}<div id="right"><h4>Latest news</h4></div>`), "Customer Login");
});

test("prefers the main area, avoids nav and aside, ignores hidden headings", async () => {
  assert.equal(await headingOf("<aside><h1>Menu</h1></aside><main><h2>Orders</h2></main>"), "Orders");
  assert.equal(await headingOf("<nav><h2>Links</h2></nav><h3>Report</h3>"), "Report");
  assert.equal(await headingOf('<h1 hidden>Old</h1><div role="heading" aria-level="1">New</div>'), "New");
  assert.equal(await headingOf("<p>No headings</p>"), "");
});

test("clicking a closed submenu records the menus that had to be hovered first", async t => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><nav>
      <button aria-controls="help" aria-haspopup="menu">Help</button>
      <ul id="help" role="menu">
        <li><a role="menuitem" aria-controls="refs" aria-haspopup="menu">References</a>
          <ul id="refs" role="menu"><li><a role="menuitem" href="/docs.htm">Supporting Documents</a></li></ul>
        </li>
      </ul>
    </nav>`);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const session = createSession(browser);
  t.after(() => session.discard().catch(() => {}));
  const page = await session.start({ url: `http://127.0.0.1:${server.address().port}/` });
  await page.getByRole("menuitem", { name: "Supporting Documents", includeHidden: true }).click({ force: true });
  const { events } = await session.stop();
  const click = events.find(event => event.type === "click" && event.name === "Supporting Documents");
  assert.deepEqual(click?.trail, [
    { role: "button", name: "Help" },
    { role: "menuitem", name: "References" },
  ]);
});

test("a three-level menu records both parent hovers before the leaf click", async t => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><ul>
      <li><a href="#">Management</a>
        <ul><li><a href="#">Setup</a>
          <ul><li><a href="/build.htm">Build Process</a></li></ul>
        </li></ul>
      </li>
    </ul>`);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const session = createSession(browser);
  t.after(() => session.discard().catch(() => {}));
  const page = await session.start({ url: `http://127.0.0.1:${server.address().port}/` });
  await page.getByRole("link", { name: "Build Process", includeHidden: true }).click({ force: true });
  const { events } = await session.stop();
  const click = events.find(event => event.type === "click" && event.name === "Build Process");
  assert.deepEqual(click?.trail, [
    { role: "link", name: "Management" },
    { role: "link", name: "Setup" },
  ]);
});

test("a menu built from plain boxes still records the parent names", async t => {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><div>
      <div><span>Management</span>
        <div class="submenu"><div><span>Setup</span>
          <div class="submenu"><a href="/build.htm">Build Process</a></div>
        </div></div>
      </div>
    </div>`);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const session = createSession(browser);
  t.after(() => session.discard().catch(() => {}));
  const page = await session.start({ url: `http://127.0.0.1:${server.address().port}/` });
  await page.getByRole("link", { name: "Build Process" }).click();
  const { events } = await session.stop();
  const click = events.find(event => event.type === "click" && event.name === "Build Process");
  assert.deepEqual((click?.trail ?? []).map(item => item.name), ["Management", "Setup"]);
});

test("the recorded journey names each page's own heading", async t => {
  const pages = {
    "/index.htm": '<a href="/contact.htm">Contact Us</a>',
    "/contact.htm": "<h1>Customer Care</h1>",
  };
  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(`<!doctype html><div id="left"><h2>Customer Login</h2></div><div id="right">${pages[req.url] ?? ""}</div>`);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const session = createSession(browser);
  t.after(() => session.discard().catch(() => {}));
  const page = await session.start({ url: `${base}/index.htm` });
  await page.getByRole("link", { name: "Contact Us" }).click();
  await page.waitForURL("**/contact.htm");
  await page.waitForTimeout(1200);
  const { events } = await session.stop();
  const contact = events.filter(e => e.type === "screen" && e.url.endsWith("/contact.htm"));
  assert.ok(contact.length);
  assert.ok(contact.every(e => e.heading === "Customer Care"), JSON.stringify(contact));
});
