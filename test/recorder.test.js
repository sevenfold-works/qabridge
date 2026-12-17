import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { origin } from "../src/guide/portal.js";
import { createRecorder } from "../src/guide/recorder.js";

let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => browser?.close());

async function setup(t, options) {
  const recorder = createRecorder(browser);
  t.after(() => recorder.discard());
  const page = await recorder.start(options);
  page.setDefaultTimeout(3000);
  return { recorder, page };
}

// Extra documents exist only in this offline test context.
async function fixture(page, url, html) {
  await page.context().route(url, route =>
    route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><main>${html}</main>` }));
}

const click = (page, name, role = "link") => page.getByRole(role, { name, exact: true }).click();
const steps = events => events.map(event => event.heading ?? event.name ?? event.type);

test("one natural journey preserves each visit, dialog, Back and Forward in order", async t => {
  const { recorder, page } = await setup(t);
  assert.equal(recorder.status().count, 1);
  for (const name of ["Sign in", "Continue as sample staff", "Reservations"]) await click(page, name);
  await page.goBack();
  await page.goForward();
  await click(page, "Applications");
  await click(page, "Training");
  await click(page, "View account details", "button");
  await click(page, "Close details", "button");
  await page.goBack();
  await click(page, "Reports");
  await click(page, "Applications");
  await click(page, "Sign out");
  const events = await recorder.stop();
  assert.ok(page.isClosed());
  assert.deepEqual(steps(events), [
    "Staff portal", "Sign in", "Sign in", "Continue as sample staff", "Applications",
    "Reservations", "New reservation request", "back", "Applications", "forward", "New reservation request",
    "Applications", "Applications", "Training", "Training", "View account details", "Account details",
    "Close details", "Training", "back", "Applications", "Reports", "Reports",
    "Applications", "Applications", "Sign out", "Signed out",
  ]);
  for (const [index, event] of events.entries()) {
    assert.equal(event.id, index + 1);
    assert.equal(event.tab, 1);
    assert.equal(event.frame, 1);
    assert.ok(Number.isInteger(event.at) && event.at >= (events[index - 1]?.at ?? 0));
    if (index % 2 === 0) {
      assert.equal(event.type, "state");
      assert.ok(event.url.startsWith(origin + "/"));
    } else if (event.name) {
      assert.equal(event.type, "click");
      assert.equal(event.role, event.name.includes("details") ? "button" : "link");
    }
  }
  assert.equal(events[16].url, events[18].url);
  assert.equal(events[16].summary, "Sample staff · Training access enabled");
  assert.equal(events[22].summary, "Attendance · Enrollment · Corrections · Administration");
  assert.deepEqual(JSON.parse(JSON.stringify(events)), events);
});

test("rapid documents, reloads and repeated URLs stay distinct, without query or fragment", async t => {
  const { recorder, page } = await setup(t, { omitCorrections: true });
  await page.goto(`${origin}/reports?private=omit#omit`);
  await page.reload();
  for (let i = 0; i < 3; i++) {
    await page.goBack();
    await page.goForward();
  }
  const events = await recorder.stop();
  assert.deepEqual(steps(events), ["Staff portal", "Reports", "Reports",
    ...Array(3).fill(["back", "Staff portal", "forward", "Reports"]).flat()]);
  for (const event of events.filter(e => e.heading === "Reports")) {
    assert.equal(event.url, origin + "/reports");
    assert.equal(event.summary, "Attendance · Enrollment · Administration");
  }
});

test("same-document history and delayed content changes produce visible states only", async t => {
  const { recorder, page } = await setup(t);
  await fixture(page, origin + "/applications", `
    <h1>Applications</h1><p hidden>Not for capture</p><p></p>
    <button onclick="history.pushState({}, '', '/reports'); render()">Reports</button>
    <script>
      function render() {
        document.querySelector('h1').textContent = location.pathname === '/reports' ? 'Reports' : 'Applications';
      }
      onpopstate = render;
    </script>`);
  await page.goto(origin + "/applications");
  await click(page, "Reports", "button");
  await page.goBack();
  await page.goForward();
  await page.evaluate(() => new Promise(done => setTimeout(() => {
    document.querySelector("p:not([hidden])").textContent = "Attendance · Enrollment · Administration";
    done();
  }, 10)));
  await page.evaluate(() => {
    document.querySelector("h1").classList.add("changed");
    history.replaceState({}, "", "/reports?ignored");
  });
  const events = await recorder.stop();
  assert.deepEqual(steps(events), ["Staff portal", "Applications", "Reports", "Reports",
    "back", "Applications", "forward", "Reports", "Reports"]);
  assert.equal(events.at(-1).summary, "Attendance · Enrollment · Administration");
  assert.equal(events.at(-1).url, origin + "/reports");
});

test("a synthetic popup has its own tab and closes without ending capture", async t => {
  const { recorder, page } = await setup(t);
  const reports = "https://reports.example.test/reports";
  await fixture(page, reports, "<h1>Reports</h1>");
  await fixture(page, origin + "/applications",
    `<h1>Applications</h1><a target="_blank" href="${reports}">Reports</a>`);
  await page.goto(origin + "/applications");
  const opened = page.waitForEvent("popup");
  await click(page, "Reports");
  const popup = await opened;
  await popup.waitForLoadState();
  await popup.close();
  await page.goBack();
  const events = await recorder.stop();
  assert.deepEqual(steps(events), ["Staff portal", "Applications", "Reports", "Reports", "close", "back", "Staff portal"]);
  assert.deepEqual(events.map(e => e.tab), [1, 1, 1, 2, 2, 1, 1]);
  assert.equal(events[3].url, reports);
});

test("outside and failed practice navigations give gaps without recording destinations", async t => {
  const { recorder, page } = await setup(t);
  const tab = await page.context().newPage();
  await assert.rejects(tab.goto("https://outside.example.test/omit?omit"));
  await page.route(origin + "/reports", route => route.abort("failed"));
  await assert.rejects(page.goto(origin + "/reports"));
  const events = await recorder.stop();
  assert.deepEqual(steps(events), ["Staff portal", "gap", "gap"]);
  assert.match(events[1].reason, /outside/);
  assert.match(events[2].reason, /failed/);
  assert.doesNotMatch(JSON.stringify(events), /omit|outside\.example/);
});

test("leaving scope without a request prevents DOM reads and drops page messages", async t => {
  const { recorder, page } = await setup(t);
  await page.evaluate(() => {
    history.pushState({}, "", "/omit-path");
    const node = document.querySelector("h1");
    window.reads = 0;
    Object.defineProperty(node, "innerText", { get() { window.reads++; return "Training"; } });
    node.classList.add("changed");
    window.__qaEvent(1, { type: "back" });
  });
  assert.equal(await page.evaluate(() => window.reads), 0);
  const events = await recorder.stop();
  assert.deepEqual(steps(events), ["Staff portal", "gap"]);
  assert.match(events[1].reason, /outside/);
  assert.doesNotMatch(JSON.stringify(events), /omit-path/);
});

test("ambiguous controls, sensitive fields and unknown content do not pass through", async t => {
  const { recorder, page } = await setup(t);
  await fixture(page, origin + "/training", `
    <h1>Training</h1>
    <button>Reports</button><button>Reports</button><button>omit-label</button>
    <button data-qa-hover>Training</button>
    <input name="staff" data-qa-ref="sample-staff" autocomplete="off" type="text">
    <select name="department" data-qa-ref="sample-department"><option>-</option><option>omit-selection</option></select>
    <input type="password" data-qa-ref="sample-staff">
    <input autocomplete="one-time-code" name="staff" data-qa-ref="sample-staff" type="text">
    <input data-qa-ref="omit-ref">`);
  await page.goto(origin + "/training");
  await page.getByRole("button", { name: "Reports" }).first().click();
  await click(page, "omit-label", "button");
  await page.locator("[data-qa-hover]").hover();
  await page.locator("input").first().fill("omit-value");
  await page.locator("select").selectOption({ index: 1 });
  for (const n of [1, 2, 3]) await page.locator("input").nth(n).fill("omit-value");
  await page.evaluate(() => { document.querySelector("h1").textContent = "omit-heading"; });
  const events = await recorder.stop();
  assert.deepEqual(events.map(e => e.type), ["state", "state", "gap", "gap", "hover", "fill", "select",
    "gap", "gap", "gap", "gap"]);
  assert.match(events[2].reason, /More than one/);
  assert.equal(events[5].ref, "sample-staff");
  assert.equal(events[6].ref, "sample-department");
  assert.doesNotMatch(JSON.stringify(events), /omit-|password|one-time-code/);
});

test("pause disables reads in current and new documents; resume and discard are isolated", async t => {
  const { recorder, page } = await setup(t);
  await recorder.pause();
  const paused = recorder.status();
  assert.equal(paused.paused, true);
  assert.equal(paused.count, 2);
  await page.evaluate(() => {
    const node = document.querySelector("h1");
    window.reads = 0;
    Object.defineProperty(node, "innerText", { get() { window.reads++; return "Training"; } });
    node.classList.add("changed");
    window.__qaEvent(1, { type: "back" });
  });
  assert.equal(await page.evaluate(() => window.reads), 0);
  await click(page, "Sign in");
  assert.equal(await page.evaluate(() => Boolean(window.__qaCapture)), false);
  await click(page, "Continue as sample staff");
  assert.equal(recorder.status().count, paused.count);
  await recorder.resume();
  await click(page, "Training");
  assert.equal(recorder.status().paused, false);
  const events = await recorder.stop();
  assert.deepEqual(steps(events), ["Staff portal", "pause", "resume", "Applications", "Training", "Training"]);
  const another = await recorder.start();
  await recorder.discard();
  assert.ok(another.isClosed());
  assert.equal(recorder.status().count, 0);
  assert.deepEqual(await recorder.stop(), []);
});

test("reading text is not an action; a different subset of approved options is observed", async t => {
  const { recorder, page } = await setup(t);
  await fixture(page, origin + "/reports", "<h1>Reports</h1><p>Administration · Corrections</p>");
  await page.goto(origin + "/reports");
  await page.locator("p").click();
  const events = await recorder.stop();
  assert.deepEqual(steps(events), ["Staff portal", "Reports"]);
  assert.equal(events[1].summary, "Administration · Corrections");
});

test("a noisy document cannot grow the recording beyond the cap", async t => {
  const { recorder, page } = await setup(t);
  await page.evaluate(() => {
    const button = document.body.appendChild(document.createElement("button"));
    for (let i = 0; i < 550; i++) button.click();
  });
  const events = await recorder.stop();
  assert.equal(events.length, 500);
  assert.match(events.at(-1).reason, /limit/);
});
