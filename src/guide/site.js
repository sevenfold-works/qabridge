import { readControls } from "../record.js";
import { sameScreen } from "./portal.js";
import { DraftError } from "./store.js";

export { sameScreen };

function allowedUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new DraftError("Enter a full address starting with https:// or http://localhost.");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol === "https:") return url.href;
  if (url.protocol === "http:" && local) return url.href;
  throw new DraftError("Use https:// for real sites, or http:// only for localhost.");
}

export async function observeSite(page) {
  if (!page || page.isClosed()) return null;
  return page.evaluate(() => {
    const root = document.querySelector("dialog[open]") || document.body;
    if (!root) return null;
    const visible = selector => [...root.querySelectorAll(selector)].filter(node => node.getClientRects().length);
    const clean = value => String(value || "").replace(/\s+/g, " ").trim();
    return {
      url: location.href,
      heading: clean(visible("h1,h2")[0]?.innerText || document.title || ""),
      summary: clean(visible("p")[0]?.innerText || ""),
      actions: visible("a,button").map(node => clean(node.innerText)).filter(Boolean).slice(0, 40),
    };
  }).catch(() => null);
}

export function siteWindow(browser) {
  let context;
  let page;

  async function close() {
    const previous = context;
    context = page = null;
    await previous?.close();
  }

  async function perform({ action, value, expected, label }) {
    if (action === "close") return close();
    if (action === "open") {
      await close();
      context = await browser.newContext({ viewport: null, serviceWorkers: "block" });
      page = await context.newPage();
      page.setDefaultTimeout(15000);
      await page.goto("about:blank");
      return observeSite(page);
    }
    if (action === "observe") return observeSite(page);
    if (!page || page.isClosed()) throw new DraftError("The browser window closed. Reopen it to continue.");
    if (action === "go") await page.goto(allowedUrl(value), { waitUntil: "domcontentloaded" });
    else if (action === "back") await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
    else if (action === "forward") await page.goForward({ waitUntil: "domcontentloaded" }).catch(() => {});
    else if (action === "refresh") await page.reload({ waitUntil: "domcontentloaded" });
    else if (action === "show") await page.bringToFront();
    else if (action === "choose" || action === "confirm") {
      const current = await observeSite(page);
      const stale = () => new DraftError("The page changed. Check the new heading and try again.");
      if (!current || !sameScreen(current, expected)) throw stale();
      if (action === "choose") {
        if (!current.actions.includes(value)) throw stale();
        await page.locator("a:visible,button:visible").filter({ hasText: value }).first().click();
        await page.waitForLoadState("domcontentloaded").catch(() => {});
      } else {
        if (!current.heading) throw new DraftError("Wait for a page heading before confirming this screen.");
        const controls = await readControls(page);
        const visible = controls.filter(c => !c.hidden);
        const after = await observeSite(page);
        if (!after || !sameScreen(after, current)) throw stale();
        // ADFS and similar pages often expose the title only — not an h1 heading role.
        if (!visible.some(c => c.role === "heading" && c.name === after.heading)) {
          visible.unshift({ role: "heading", name: after.heading });
        }
        return {
          url: after.url,
          heading: after.heading,
          controls: visible,
          name: String(label || "").trim() || after.heading,
        };
      }
    } else throw new DraftError("Choose a browser window action.");
    return observeSite(page);
  }

  let pending = Promise.resolve();
  return command => {
    const result = pending.then(() => perform(command));
    pending = result.catch(() => {});
    return result;
  };
}
