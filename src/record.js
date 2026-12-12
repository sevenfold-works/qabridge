import fs from "node:fs";
import path from "node:path";
import { readField } from "./folder.js";
import { FILES } from "./paths.js";
import { rememberPage, screenList } from "./screens.js";

const TOKEN_KEYS = ["AZURE_DEVOPS_READ_PAT", "AZURE_DEVOPS_WRITE_PAT"];
const ROLES = ["link", "button", "textbox", "searchbox", "checkbox", "radio", "combobox", "switch", "tab", "heading"];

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

export function childEnv(env) {
  const next = { ...env };
  for (const key of TOKEN_KEYS) delete next[key];
  return next;
}

function instructions(folder, log) {
  const description = readField(folder, "description") || "";
  const acceptance = readField(folder, "acceptance-criteria") || "";
  const screens = screenList(description, acceptance);
  log("This pass collects controls. It does not save a test. A screenshot is not needed.");
  log("After each address change, wait for the terminal to report the controls before moving on.");
  log("Menus and dialogs that open at the same address may be missed. Review the handoff.");
  if (screens.length === 0) {
    log("The acceptance criteria do not name a screen. Open the screens this PBI needs.");
    return;
  }
  for (const screen of screens) log(`- ${screen}`);
}

export async function readControls(page) {
  const controls = [];
  for (const role of ROLES) {
    const locator = page.getByRole(role);
    const count = Math.min(await locator.count(), 80);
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
        if (!clean(label)) label = node.innerText || node.getAttribute("placeholder") || node.getAttribute("title") || "";
        if (!clean(label)) {
          const row = node.closest("tr");
          const cells = row ? [...row.children] : [];
          const other = cells.find((cell) => !cell.contains(node));
          label = other?.innerText || node.previousElementSibling?.innerText || node.parentElement?.previousElementSibling?.innerText || "";
        }
        if (!clean(label)) label = node.getAttribute("value") || "";
        return {
          name: clean(label),
          dataTest: stable(node.getAttribute("data-test")),
          dataTestId: stable(node.getAttribute("data-testid")),
          id: node.id || "",
          nameAttr: stable(node.getAttribute("name")),
        };
      }).catch(() => ({ name: "", dataTest: "", dataTestId: "", id: "", nameAttr: "" }));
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

export async function collectWithBrowser({ log = () => {} } = {}) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();
  const pages = [];
  let timer;
  let generation = 0;
  const snapshot = async (token) => {
    const quiet = await waitUntilQuiet(() => page.evaluate(domLooksBusy), { cancelled: () => token !== generation });
    if (token !== generation) return;
    const url = page.url();
    if (!url.startsWith("http")) return;
    const controls = await readControls(page);
    if (token !== generation) return;
    const next = rememberPage(pages, { url, controls });
    pages.length = 0;
    pages.push(...next);
    if (!quiet) log("The screen did not settle. Some controls may be missing.");
    log(`Collected ${controls.length} controls on this screen.`);
  };
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    const token = ++generation;
    clearTimeout(timer);
    timer = setTimeout(() => {
      snapshot(token).catch(() => {
        if (token === generation) log("Could not read this screen. Reload it to try again.");
      });
    }, 1000);
  });
  page.on("close", () => {
    generation += 1;
    clearTimeout(timer);
    browser.close().catch(() => {});
  });
  await new Promise((resolve) => {
    browser.on("disconnected", () => {
      generation += 1;
      clearTimeout(timer);
      resolve();
    });
  });
  return { pages };
}

export async function record(folder, { collect, env, log }) {
  const outputFile = path.join(folder, FILES.screens);
  instructions(folder, log);
  const run = collect || collectWithBrowser;
  let outcome;
  try {
    outcome = await run({ env: childEnv(env || {}), log });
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
  fs.writeFileSync(outputFile, `${JSON.stringify({ screens: pages }, null, 2)}\n`);
  log("Controls saved. Run the command again to continue.");
  return { ok: true };
}
