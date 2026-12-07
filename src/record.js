import fs from "node:fs";
import path from "node:path";
import { readField } from "./folder.js";
import { FILES } from "./paths.js";
import { rememberPage, screenList } from "./screens.js";

const TOKEN_KEYS = ["AZURE_DEVOPS_READ_PAT", "AZURE_DEVOPS_WRITE_PAT"];
const ROLES = ["link", "button", "textbox", "checkbox", "radio", "combobox", "heading"];

export function childEnv(env) {
  const next = { ...env };
  for (const key of TOKEN_KEYS) delete next[key];
  return next;
}

function instructions(folder, log) {
  const description = readField(folder, "description") || "";
  const acceptance = readField(folder, "acceptance-criteria") || "";
  const screens = screenList(description, acceptance);
  log("This pass collects controls. It does not save a test.");
  log("Open each screen. About one second after it looks ready is enough.");
  log("Scroll only if more of the page loads. Open a closed menu. A screenshot is not needed.");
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
    const count = Math.min(await locator.count(), 30);
    for (let index = 0; index < count; index += 1) {
      const item = locator.nth(index);
      const visible = await item.isVisible().catch(() => false);
      if (!visible) continue;
      const details = await item.evaluate((node) => {
        const label = node.getAttribute("aria-label") || node.innerText || node.getAttribute("value") || node.getAttribute("placeholder") || "";
        const named = [
          ["data-test", node.getAttribute("data-test")],
          ["data-testid", node.getAttribute("data-testid")],
          ["id", node.id],
        ].find(([, value]) => value && value.trim());
        return {
          name: label.replace(/\s+/g, " ").trim().slice(0, 80),
          testId: named ? named[1].trim().slice(0, 80) : "",
          testAttr: named ? named[0] : "",
        };
      }).catch(() => ({ name: "", testId: "", testAttr: "" }));
      if (!details.name) continue;
      const control = { role, name: details.name };
      if (details.testId) {
        control.testId = details.testId;
        control.testAttr = details.testAttr;
      }
      controls.push(control);
    }
  }
  return controls;
}

export async function collectWithBrowser() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();
  const pages = [];
  let timer;
  const snapshot = async () => {
    const url = page.url();
    if (!url.startsWith("http")) return;
    const controls = await readControls(page);
    const next = rememberPage(pages, { url, controls });
    pages.length = 0;
    pages.push(...next);
  };
  page.on("framenavigated", (frame) => {
    if (frame !== page.mainFrame()) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      snapshot().catch(() => {});
    }, 1000);
  });
  page.on("close", () => {
    browser.close().catch(() => {});
  });
  await new Promise((resolve) => {
    browser.on("disconnected", resolve);
  });
  clearTimeout(timer);
  return { pages };
}

export async function record(folder, { collect, env, log }) {
  const outputFile = path.join(folder, FILES.screens);
  instructions(folder, log);
  const run = collect || collectWithBrowser;
  let outcome;
  try {
    outcome = await run({ env: childEnv(env || {}) });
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
