import { readControls } from "../record.js";
import { DraftError } from "./store.js";
import { matches, origin, practiceTarget } from "./portal.js";

const applications = '<a href="/applications">Applications</a>';
const pages = new Map([
  ["/", `<h1>Staff portal</h1><p>Visit your applications and manage requests.</p><a href="/sign-in">Sign in</a>`],
  ["/sign-in", `<h1>Sign in</h1><p>Use the practice account. No credentials needed.</p><a href="/applications">Continue as sample staff</a>`],
  ["/applications", `<h1>Applications</h1><p>Choose an application to open it.</p>
    <a href="/reservations">Reservations</a><a href="/training">Training</a><a href="/reports">Reports</a>
    <a href="/sign-out">Sign out</a>`],
  ["/reservations", `<h1>New reservation request</h1><p>View vehicle availability before requesting a reservation.</p>${applications}`],
  ["/training", `<h1>Training</h1><p>Review your account details before enrolling.</p>
    <button onclick="document.querySelector('dialog').showModal()">View account details</button>${applications}
    <dialog><h2>Account details</h2><p>Sample staff · Training access enabled</p>
    <button onclick="this.closest('dialog').close()">Close details</button></dialog>`],
  ["/reports", `<h1>Reports</h1><p>Attendance · Enrollment · Corrections · Administration</p>${applications}`],
  ["/sign-out", `<h1>Signed out</h1><p>You've left the practice portal.</p><a href="/">Staff portal</a>`],
]);

function practiceDocument(url, omitCorrections) {
  const path = new URL(url).pathname;
  let content = pages.get(path);
  if (path === "/reports") {
    if (omitCorrections) content = content.replace("Corrections · ", "");
    content = content.replace(/<p>(.*?)<\/p>/, (_, text) =>
      `<p role="list" aria-label="Report options">${text.split(" · ").map(label =>
        `<span role="listitem">${label}</span>`).join(" · ")}</p>`);
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Staff portal · Practice</title>
    <style>
      body{font:16px/1.5 system-ui;margin:0;color:#18334b;background:#f2f6fa}
      header{padding:18px 5%;font-weight:600;color:white;background:#214b70}
      main,dialog{max-width:600px;margin:8vh auto;padding:32px;background:white;border:1px solid #ccdbe6;border-radius:12px}
      dialog{margin:auto}dialog::backdrop{background:#17324c60}
      h1,h2{margin:0}p{color:#435f75}
      a,button{font:inherit;display:block;margin:10px 0;padding:12px;border:1px solid #aac3d7;border-radius:6px;
        background:#f8fbff;color:#184f82;cursor:pointer;text-align:left}
    </style><header>Staff portal · Local practice</header><main>${content ?? "<h1>Page not found</h1>"}</main></html>`;
}

function address(value) {
  try {
    const url = new URL(value, origin);
    if (url.origin === origin && !url.username && !url.password && !url.search && !url.hash && pages.has(url.pathname)) {
      return url.href;
    }
  } catch { /* Show the same correction for an invalid address. */ }
  throw new DraftError("Use a practice address such as /applications. Other sites aren’t available here.");
}

// Read only the current visible state. A dialog takes precedence over the page behind it.
export async function observe(page) {
  if (!page || page.isClosed()) return null;
  return page.evaluate(site => {
    if (location.origin !== site) return null;
    const root = document.querySelector("dialog[open]") || document.querySelector("main");
    if (!root) return null;
    const visible = selector => [...root.querySelectorAll(selector)].filter(node => node.getClientRects().length);
    return {
      url: location.href,
      heading: visible("h1,h2")[0]?.innerText ?? "",
      summary: visible("p")[0]?.innerText ?? "",
      actions: visible("a,button").map(node => node.innerText),
    };
  }, origin);
}

// The generated practice tests and the manual visit use the same offline pages.
export async function installPracticePortal(context, { omitCorrections = false } = {}) {
  await context.route("**/*", route => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin || request.resourceType() !== "document") return route.abort();
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: practiceDocument(request.url(), omitCorrections) });
  });
}

export function practiceWindow(browser) {
  let context;
  let page;
  async function close() {
    const previous = context;
    context = page = null;
    await previous?.close();
  }

  async function perform({ action, value, expected }) {
    if (action === "close") return close();
    if (action === "open") {
      await close();
      context = await browser.newContext({ viewport: null, serviceWorkers: "block" });
      await installPracticePortal(context);
      page = await context.newPage();
      page.setDefaultTimeout(3000);
      await page.goto(origin);
    }
    if (action === "observe" || action === "open") return observe(page);
    if (!page || page.isClosed()) throw new DraftError("The practice window closed. Reopen it to continue.");
    if (action === "go") await page.goto(address(value));
    else if (action === "back") await page.goBack();
    else if (action === "forward") await page.goForward();
    else if (action === "refresh") await page.reload();
    else if (action === "show") await page.bringToFront();
    else if (action === "choose" || action === "confirm") {
      const current = await observe(page);
      const stale = () => new DraftError("The page changed. Check the new heading and try again.");
      if (!current || JSON.stringify(current) !== JSON.stringify(expected)) throw stale();
      if (action === "choose") {
        if (!current.actions.includes(value)) throw stale();
        await page.locator("a:visible,button:visible").filter({ hasText: value }).first().click();
      } else {
        if (!matches(practiceTarget(value), current)) throw stale();
        const controls = (await readControls(page)).filter(c => !c.hidden &&
          (c.role === "heading" ? c.name === current.heading : current.actions.includes(c.name)));
        if (JSON.stringify(await observe(page)) !== JSON.stringify(current) ||
            !controls.some(c => c.role === "heading")) throw stale();
        return { url: current.url, heading: current.heading, controls };
      }
    } else throw new DraftError("Choose a practice window action.");
    return observe(page);
  }

  // A pending observation or navigation must finish before another PBI takes over.
  let pending = Promise.resolve();
  return command => {
    const result = pending.then(() => perform(command));
    pending = result.catch(() => {});
    return result;
  };
}
