import fs from "node:fs";
import { test } from "@playwright/test";
import { fileURLToPath, pathToFileURL } from "node:url";

// One runner for every PBI. The steps in steps.json say what to do.
export function loadPlay(body) {
  const steps = Array.isArray(body?.steps) ? body.steps : [];
  const run = [];
  for (const step of steps) {
    if (!step || step.keep === false || !Array.isArray(step.do) || !step.do.length) continue;
    run.push({ n: Number(step.n) || run.length + 1, text: String(step.text || ""), do: step.do });
  }
  if (Array.isArray(body?.after) && body.after.length) run.push({ n: 0, text: "", do: body.after });
  return run;
}

function stepsFile(stepsRef) {
  if (stepsRef instanceof URL) return fileURLToPath(stepsRef);
  const text = String(stepsRef || "");
  return text.startsWith("file:") ? fileURLToPath(text) : text;
}

function control(page, op) {
  if (op.testId) {
    const id = op.testId;
    if (op.testAttr === "data-testid") return page.getByTestId(id);
    if (op.testAttr === "id") return page.locator(`[id="${id}"]`);
    if (op.testAttr === "name") return page.locator(`[name="${id}"]`);
    if (op.testAttr === "id-suffix") return page.locator(`[id$="--${id}"]`);
    return page.locator(`[data-test="${id}"]`);
  }
  return page.getByRole(op.role, { name: op.name, exact: op.exact !== false });
}

// A wizard can leave earlier questions in the page and hide them. Use the one on screen.
async function visibleControl(page, op) {
  const found = control(page, op);
  if (await found.count() <= 1) return found;
  const visible = found.filter({ visible: true });
  return await visible.count() ? visible : found;
}

async function comboByOwnName(page, op) {
  if (op.role !== "combobox" || !op.name) return null;
  const boxes = page.getByRole("combobox");
  const hits = [];
  for (let index = 0; index < await boxes.count(); index += 1) {
    const item = boxes.nth(index);
    if (!await item.isVisible().catch(() => false)) continue;
    const own = await item.evaluate((node) => {
      const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();
      if (node.matches("select")) return clean(node.selectedOptions?.[0]?.textContent || "");
      const copy = node.cloneNode(true);
      copy.querySelectorAll("[role=listbox], [role=option], [role=menu], ul, ol").forEach((child) => child.remove());
      return clean(copy.innerText || "");
    }).catch(() => "");
    // Older recordings stored the open list as the name, sometimes cut to 80 characters.
    if (own && (own === op.name || op.name.startsWith(`${own} `))) hits.push(item);
  }
  return hits.length === 1 ? hits[0] : null;
}

async function shown(page, op) {
  const primary = await visibleControl(page, op);
  if (!op.name || await primary.count()) return primary;
  const combo = await comboByOwnName(page, op);
  if (combo) return combo;
  return page.getByText(op.name, { exact: true });
}

function clickDelay(body) {
  const raw = body?.clickDelayMs;
  if (raw === undefined || raw === null || raw === "") return 500;
  const ms = Number(raw);
  if (!Number.isFinite(ms) || ms < 0) return 500;
  return Math.min(10000, Math.round(ms));
}

function secret(name) {
  if (process.env[name]) return process.env[name];
  if (name.startsWith("QA_USER_ID_")) return process.env.QA_USER_ID;
  if (name.startsWith("QA_PASSWORD_")) return process.env.QA_PASSWORD;
  return process.env[name];
}

function note(n) {
  const file = process.env.QABRIDGE_PROGRESS;
  if (!file || !n) return;
  try { fs.appendFileSync(file, `${n}\n`); } catch { /* the step list is optional */ }
}

function samePlace(a, b) {
  try {
    const left = new URL(a);
    const right = new URL(b);
    const path = value => value.replace(/\/$/, "") || "/";
    return left.origin === right.origin && path(left.pathname) === path(right.pathname);
  } catch {
    return a === b;
  }
}

function originOf(url) {
  try { return new URL(url).origin; } catch { return null; }
}

export async function drive(startPage, stepsRef) {
  const body = JSON.parse(fs.readFileSync(stepsFile(stepsRef), "utf8"));
  const play = loadPlay(body);
  const login = play.some(step => step.do.some(op => op.env));
  const state = { page: startPage, returns: [], lastHubUrl: null, current: "starting", tab: null, delay: clickDelay(body) };
  if (login) {
    test.setTimeout(120000);
    process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";
    if (!process.env.QA_USER_ID?.trim() || !process.env.QA_PASSWORD) {
      throw new Error("Set QA_USER_ID and QA_PASSWORD before running this test.");
    }
  }
  try {
    for (const step of play) {
      if (step.text) state.current = step.text;
      for (const op of step.do) await perform(state, op, login);
      note(step.n);
    }
    if (state.tab && !state.tab.isClosed()) await state.tab.close().catch(() => {});
  } catch (error) {
    if (login) throw new Error(`Test failed near: ${state.current}. Sign-in details are hidden.`);
    throw error;
  }
}

async function perform(state, op, login) {
  if (state.tab && op.on !== "tab") {
    await state.tab.close().catch(() => {});
    state.tab = null;
  }
  const page = () => (op.on === "tab" && state.tab ? state.tab : state.page);
  if (op.op === "open") {
    await page().goto(op.url);
    return;
  }
  if (op.op === "back") {
    if (login) await backOrClose(state);
    else await page().goBack();
    return;
  }
  if (op.op === "forward") {
    await page().goForward();
    return;
  }
  if (op.op === "wait") {
    await new Promise(resolve => setTimeout(resolve, op.ms));
    return;
  }
  if (op.op === "dialog") {
    page().once("dialog", dialog => (op.action === "dismiss" ? dialog.dismiss() : dialog.accept()));
    return;
  }
  if (op.op === "press") {
    if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
    if (op.name || op.testId) await (await visibleControl(page(), op)).press(op.key);
    else await page().keyboard.press(op.key);
    return;
  }
  if (op.op === "dblclick") {
    if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
    await (await shown(page(), op)).dblclick();
    return;
  }
  if (op.op === "drag") {
    if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
    await (await shown(page(), op)).dragTo(page().getByRole(op.toRole, { name: op.toName, exact: true }));
    return;
  }
  if (op.op === "hover") {
    if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
    const found = await shown(page(), op);
    const target = op.role === "link" ? found.first() : found;
    await target.hover();
    await new Promise(resolve => setTimeout(resolve, 600));
    return;
  }
  if (op.op === "closeTab") {
    if (op.which === "new") {
      for (const extra of state.page.context().pages()) {
        if (extra !== state.page && !extra.isClosed()) await extra.close().catch(() => {});
      }
      state.tab = null;
    }
    return;
  }
  if (op.op === "click") {
    if (state.delay) await new Promise(resolve => setTimeout(resolve, state.delay));
    if (op.newTab) {
      const opened = page().context().waitForEvent("page");
      await (await shown(page(), op)).click();
      state.tab = await opened;
      await state.tab.waitForLoadState().catch(() => {});
      return;
    }
    const run = async () => {
      if (op.menu) {
        const item = await shown(page(), op);
        await item.first().waitFor({ state: "visible", timeout: 10000 });
        const total = await item.count();
        await (total > 1 ? item.nth(total - 1) : item.first()).click();
        return;
      }
      await (await shown(page(), op)).click();
    };
    if (login) await clickAndFollow(state, run);
    else await run();
    return;
  }
  if (op.op === "fill") {
    if (op.origin) await page().waitForURL(url => url.origin === op.origin);
    let field = await visibleControl(page(), op);
    if (op.env?.includes("PASSWORD")) field = field.and(page().locator('input[type="password"]'));
    const value = op.env ? secret(op.env) : op.value;
    await field.fill(value ?? "");
    return;
  }
  if (op.op === "choose") {
    await (await visibleControl(page(), op)).selectOption({ label: op.value });
    return;
  }
  if (op.op === "see") {
    const { expect } = await import("@playwright/test");
    await checkShot(page(), () => expect(control(page(), op).first()).toBeVisible(), "toBeVisible");
    return;
  }
  if (op.op === "url") {
    const { expect } = await import("@playwright/test");
    await checkShot(page(), () => expect(page()).toHaveURL(new RegExp(op.path)), "toHaveURL");
  }
}

let shots = 0;
async function checkShot(page, run, label) {
  const dir = process.env.QABRIDGE_SHOTS;
  if (!dir) {
    await run();
    return;
  }
  shots += 1;
  const file = `${String(shots).padStart(2, "0")}-${label}.png`;
  const target = `${dir}/${file}`;
  try {
    await run();
    await page.screenshot({ path: target, fullPage: true });
  } catch (error) {
    await page.screenshot({ path: target, fullPage: true }).catch(() => {});
    throw error;
  }
}

function openPages(state) {
  return state.page.context().pages().filter(item => !item.isClosed());
}

function alive(state) {
  if (!state.page.isClosed()) return state.page;
  const open = openPages(state)[0];
  if (!open) throw new Error("All browser tabs were closed.");
  state.page = open;
  return state.page;
}

function noteLeave(state, fromUrl, toUrl) {
  if (!fromUrl || fromUrl === "about:blank") return;
  state.returns.push(fromUrl);
  const fromOrigin = originOf(fromUrl);
  const toOrigin = originOf(toUrl);
  if (fromOrigin && toOrigin && fromOrigin !== toOrigin) state.lastHubUrl = fromUrl;
}

async function clickAndFollow(state, run) {
  alive(state);
  const fromPage = state.page;
  const fromUrl = fromPage.isClosed() ? null : fromPage.url();
  const context = state.page.context();
  const prior = new Set(context.pages());
  let opened = null;
  const seen = next => { opened = next; };
  context.on("page", seen);
  let clickError = null;
  try {
    await run();
  } catch (error) {
    clickError = error;
  } finally {
    context.off("page", seen);
  }
  await new Promise(resolve => setTimeout(resolve, 1000));
  if (!opened || opened.isClosed()) opened = context.pages().find(item => !prior.has(item) && !item.isClosed()) || null;
  if (opened && !opened.isClosed()) {
    await opened.waitForLoadState("domcontentloaded").catch(() => {});
    noteLeave(state, fromUrl, opened.url());
    state.page = opened;
  } else if (clickError) throw clickError;
  else {
    alive(state);
    const now = state.page.url();
    if (fromUrl && !samePlace(fromUrl, now)) noteLeave(state, fromUrl, now);
  }
}

async function backOrClose(state) {
  alive(state);
  const leavingUrl = state.page.isClosed() ? null : state.page.url();
  let returnUrl = null;
  if (state.lastHubUrl && leavingUrl && originOf(leavingUrl) && originOf(leavingUrl) !== originOf(state.lastHubUrl)) {
    returnUrl = state.lastHubUrl;
    while (state.returns.length && samePlace(state.returns.at(-1), state.lastHubUrl)) state.returns.pop();
  } else {
    while (state.returns.length) {
      const candidate = state.returns.pop();
      if (leavingUrl && samePlace(candidate, leavingUrl)) continue;
      returnUrl = candidate;
      break;
    }
  }
  if (!returnUrl) throw new Error("Cannot return: no previous page was saved.");
  const match = openPages(state).find(item => samePlace(item.url(), returnUrl));
  if (match) {
    state.page = match;
    await state.page.bringToFront();
  } else {
    alive(state);
    await state.page.bringToFront();
    await state.page.goto(returnUrl, { waitUntil: "domcontentloaded" });
  }
  alive(state);
  await state.page.waitForLoadState("domcontentloaded").catch(() => {});
  if (!samePlace(state.page.url(), returnUrl)) await state.page.goto(returnUrl, { waitUntil: "domcontentloaded" });
  await state.page.locator("a").first().waitFor({ state: "visible", timeout: 20000 });
  await new Promise(resolve => setTimeout(resolve, 500));
}

export const driverUrl = () => pathToFileURL(new URL("./drive.js", import.meta.url)).href;
