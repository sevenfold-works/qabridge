import fs from "node:fs";
import path from "node:path";
import { loginSecrets, redact } from "./credentials.js";
import { readPbi } from "./folder.js";
import { reviewedScreens } from "./guide/store.js";
import { FILES } from "./paths.js";
import { rememberPage, screenList } from "./screens.js";

const TOKEN_KEYS = ["AZURE_DEVOPS_READ_PAT", "AZURE_DEVOPS_WRITE_PAT"];
const ROLES = ["link", "button", "textbox", "searchbox", "checkbox", "radio", "combobox", "switch", "tab", "menuitem", "menuitemradio", "menuitemcheckbox", "option", "heading"];

export function settleDomId(id) {
  const text = String(id || "").trim();
  if (!text || text.includes("__clone")) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return null;
  if (text.startsWith("__") && !text.includes("--")) return null;
  if (text.startsWith("__") && text.includes("--")) {
    const suffix = text.slice(text.lastIndexOf("--") + 2).trim();
    if (!suffix || suffix.startsWith("__")) return null;
    return { testId: suffix, testAttr: "id-suffix" };
  }
  return { testId: text, testAttr: "id" };
}

export function domLooksBusy(root, getStyle) {
  const look = root || globalThis.document;
  const styleOf = getStyle || globalThis.getComputedStyle;
  if (!look || !styleOf) return false;
  const nodes = look.querySelectorAll(".sapUiLocalBusyIndicator, .sapMBusyIndicator, .sapMBusyDialog, .sapUiBusy, [aria-busy='true']");
  for (const node of nodes) {
    const style = styleOf(node);
    if (!style || style.display === "none" || style.visibility === "hidden") continue;
    if (typeof node.getClientRects === "function" && node.getClientRects().length === 0) continue;
    return true;
  }
  return false;
}

export async function waitUntilQuiet(isBusy, options = {}) {
  const timeout = options.timeout ?? 15000;
  const quiet = options.quiet ?? 500;
  const poll = options.poll ?? 200;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? (() => Date.now());
  const cancelled = options.cancelled ?? (() => false);
  const start = now();
  let quietSince = null;
  while (now() - start < timeout) {
    if (cancelled()) return false;
    let busy = false;
    try {
      busy = await isBusy();
    } catch {
      return false;
    }
    if (cancelled()) return false;
    if (busy) quietSince = null;
    else if (quietSince == null) quietSince = now();
    else if (now() - quietSince >= quiet) return true;
    await sleep(poll);
  }
  return false;
}

export function childEnv(env, includeLogin = false) {
  const next = { ...env };
  for (const key of TOKEN_KEYS) delete next[key];
  if (!includeLogin) {
    for (const key of Object.keys(next)) if (key.startsWith("QA_")) delete next[key];
  }
  return next;
}

function instructions(folder, log) {
  const { text } = readPbi(folder);
  const screens = reviewedScreens(folder, text) ?? screenList(text);
  log("This pass collects controls. It does not save a test. A screenshot is not needed.");
  log("After each address change, wait for the terminal to report the controls before moving on.");
  log("If a link opens a new tab, keep working in that tab. This visit follows new tabs.");
  log("Close every browser tab when you are finished.");
  log("Menus and dialogs that open at the same address may be missed. Review the handoff.");
  if (screens.length === 0) {
    log("The work item does not name a screen. Open the screens this PBI needs.");
    return;
  }
  for (const screen of screens) log(`- ${screen}`);
}

export async function readControls(page) {
  const controls = [];
  for (const role of ROLES) {
    const locator = page.getByRole(role);
    const count = Math.min(await locator.count(), 200);
    for (let index = 0; index < count; index += 1) {
      const item = locator.nth(index);
      const visible = await item.isVisible().catch(() => false);
      if (!visible) continue;
      const details = await item.evaluate((node) => {
        const clean = (value) => String(value || "").replace(/\s+/g, " ").trim().slice(0, 80).replace(/:$/, "");
        const stable = (value) => {
          const text = String(value || "").trim();
          if (!text) return "";
          if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return "";
          return text;
        };
        let label = node.getAttribute("aria-label") || "";
        const labelledBy = node.getAttribute("aria-labelledby");
        if (!clean(label) && labelledBy) {
          label = labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.innerText || "").join(" ");
        }
        if (!clean(label) && node.id) {
          const forLabel = document.querySelector(`label[for="${CSS.escape(node.id)}"]`);
          if (forLabel) label = forLabel.innerText;
        }
        if (!clean(label)) {
          const wrap = node.closest("label");
          if (wrap && wrap !== node) label = wrap.innerText;
        }
        // An open list is inside the combobox, so innerText becomes every option joined together.
        // That string is not the control's name, and it is cut short before it can be found again.
        if (!clean(label) && (node.matches("select") || node.getAttribute("role") === "combobox")) {
          if (node.matches("select")) label = node.selectedOptions?.[0]?.textContent || "";
          else {
            const copy = node.cloneNode(true);
            copy.querySelectorAll("[role=listbox], [role=option], [role=menu], ul, ol").forEach((child) => child.remove());
            label = copy.innerText || "";
          }
        }
        if (!clean(label)) label = node.innerText || node.getAttribute("placeholder") || node.getAttribute("title") || "";
        if (!clean(label)) {
          const row = node.closest("tr");
          const cells = row ? [...row.children] : [];
          const other = cells.find((cell) => !cell.contains(node));
          label = other?.innerText || node.previousElementSibling?.innerText || node.parentElement?.previousElementSibling?.innerText || "";
        }
        if (!clean(label) && node.matches('input[type="submit"], input[type="button"], input[type="reset"]')) {
          label = node.getAttribute("value") || "";
        }
        let href = "";
        const anchor = node.closest?.("a") || (node.matches?.("a") ? node : null);
        if (anchor) {
          try {
            const url = new URL(anchor.getAttribute("href") || "", node.ownerDocument?.location?.href || "https://example.test");
            if (url.pathname && url.pathname !== "/") href = url.pathname;
          } catch { /* a missing href still leaves the label */ }
        }
        return {
          name: clean(label),
          dataTest: stable(node.getAttribute("data-test")),
          dataTestId: stable(node.getAttribute("data-testid")),
          id: node.id || "",
          nameAttr: stable(node.getAttribute("name")),
          href,
        };
      }).catch(() => ({ name: "", dataTest: "", dataTestId: "", id: "", nameAttr: "", href: "" }));
      if (!details.name) continue;
      const settled = settleDomId(details.id);
      const named = [
        ["data-test", details.dataTest],
        ["data-testid", details.dataTestId],
        settled && [settled.testAttr, settled.testId],
        ["name", details.nameAttr],
      ].find((entry) => entry && entry[1]);
      const control = { role, name: details.name };
      if (named) {
        control.testId = named[1];
        control.testAttr = named[0];
      }
      if (details.href) control.href = details.href;
      controls.push(control);
    }
  }
  const hiddenHeadings = await page.evaluate(() => {
    const clean = (value) => String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
    return [...document.querySelectorAll("h1, h2")].flatMap((node) => {
      const style = getComputedStyle(node);
      const hidden = style.display === "none" || style.visibility === "hidden" || node.getClientRects().length === 0;
      const name = clean(node.innerText);
      if (!hidden || !name) return [];
      return [{ name }];
    });
  }).catch(() => []);
  const seen = new Set(controls.filter((item) => item.role === "heading").map((item) => item.name.toLowerCase()));
  for (const heading of hiddenHeadings) {
    if (seen.has(heading.name.toLowerCase())) continue;
    seen.add(heading.name.toLowerCase());
    controls.push({ role: "heading", name: heading.name, hidden: true });
  }
  return controls;
}

// Follow every tab in this browser window. End only when the last tab closes.
export function watchContext(context, { log = () => {}, settleMs = 1000, onEmpty } = {}) {
  const pages = [];
  const timers = new WeakMap();
  const generations = new WeakMap();

  const snapshot = async (page, token) => {
    const cancelled = () => generations.get(page) !== token;
    const quiet = await waitUntilQuiet(() => page.evaluate(domLooksBusy), { cancelled });
    if (cancelled()) return;
    const url = page.url();
    if (!url.startsWith("http")) return;
    const controls = await readControls(page);
    if (cancelled()) return;
    const next = rememberPage(pages, { url, controls });
    pages.length = 0;
    pages.push(...next);
    if (!quiet) log("The screen did not settle. Some controls may be missing.");
    log(`Collected ${controls.length} controls on this screen.`);
  };

  const schedule = (page) => {
    const token = (generations.get(page) || 0) + 1;
    generations.set(page, token);
    clearTimeout(timers.get(page));
    const timer = setTimeout(() => {
      snapshot(page, token).catch(() => {
        if (generations.get(page) === token) log("Could not read this screen. Reload it to try again.");
      });
    }, settleMs);
    timers.set(page, timer);
  };

  const watch = (page) => {
    generations.set(page, 0);
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) schedule(page);
    });
    page.on("close", () => {
      generations.set(page, (generations.get(page) || 0) + 1);
      clearTimeout(timers.get(page));
      // Playwright may still list this page until the close handler returns.
      queueMicrotask(() => {
        if (context.pages().length === 0) onEmpty?.();
      });
    });
    // A tab can finish loading before listeners attach. Snapshot the current address too.
    schedule(page);
  };

  for (const page of context.pages()) watch(page);
  context.on("page", (page) => {
    log("A new browser tab opened. Collecting controls there.");
    watch(page);
  });

  return {
    pages,
    stop() {
      for (const page of context.pages()) {
        generations.set(page, (generations.get(page) || 0) + 1);
        clearTimeout(timers.get(page));
      }
    },
  };
}

export async function collectWithBrowser({ env = childEnv(process.env), log = () => {} } = {}) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: false, env });
  const context = await browser.newContext();
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    session.stop();
    resolveDone();
  };
  let resolveDone;
  const done = new Promise((resolve) => { resolveDone = resolve; });
  const session = watchContext(context, {
    log,
    onEmpty: () => {
      log("Last tab closed. Saving what was collected.");
      browser.close().catch(() => {});
    },
  });
  browser.on("disconnected", finish);
  await context.newPage();
  await done;
  return { pages: session.pages };
}

export async function record(folder, { collect, env = process.env, log }) {
  const outputFile = path.join(folder, FILES.screens);
  const secrets = loginSecrets(env);
  instructions(folder, (line) => log(redact(line, secrets)));
  const run = collect || collectWithBrowser;
  let outcome;
  try {
    outcome = await run({ env: childEnv(env), log });
  } catch (error) {
    const message = String(error?.message || error);
    if (/playwright install|executable doesn't exist|browserType\.launch/i.test(message)) {
      log("The Playwright browser is not installed. Run once: npx playwright install chromium");
      return { ok: false, reason: "browser" };
    }
    throw error;
  }
  let pages = [];
  for (const page of outcome?.pages || []) pages = rememberPage(pages, page);
  if (outcome?.interrupted || pages.length === 0) {
    if (fs.existsSync(outputFile)) fs.unlinkSync(outputFile);
    log("No screen was collected.");
    return { ok: false, reason: outcome?.interrupted ? "interrupted" : "empty" };
  }
  const scrub = (_, value) => typeof value === "string" ? redact(value, secrets) : value;
  fs.writeFileSync(outputFile, `${JSON.stringify({ screens: pages }, scrub, 2)}\n`);
  log("Controls saved. Run the command again to continue.");
  return { ok: true };
}
