import { readControls } from "../record.js";

const LIMIT = { events: 3000, screens: 300 };

// Keep the page address only. Query strings, fragments and ;jsessionid-style
// path parameters can hold tokens or personal data.
export function cleanUrl(address) {
  try {
    const url = new URL(address);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return null;
    return url.origin + url.pathname.replace(/;[^/]*/g, "");
  } catch {
    return null;
  }
}

// Runs in the page. Side panels often come first in the page, so prefer a
// heading in the main area, then the highest level, then page order.
export function mainHeading() {
  const side = "nav,aside,header,footer,[role=navigation],[role=complementary],[role=banner],[role=contentinfo]";
  const level = h => Number(/^H([1-6])$/.exec(h.tagName)?.[1] ?? h.getAttribute("aria-level") ?? 2);
  const rank = h => (h.closest("main,[role=main]") ? 0 : h.closest(side) ? 20 : 10) + level(h);
  const best = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6,[role=heading]")]
    .filter(h => h.getClientRects().length && h.innerText.trim())
    .reduce((top, h) => (!top || rank(h) < rank(top) ? h : top), null);
  return String(best?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

// Runs in each recorded page before its scripts. Sends names and roles only;
// it never reads an input's value.
function listen() {
  if (window !== top || window.__qbRecorder) return;
  window.__qbRecorder = true;
  const clean = value => String(value || "").replace(/\s+/g, " ").trim().slice(0, 80);
  const controls = 'a,button,summary,input[type=submit],input[type=button],input[type=reset],input[type=checkbox],input[type=radio],[role=button],[role=link],[role=menuitem],[role=tab],[role=checkbox],[role=radio],[role=switch],[role=option]';
  const fields = 'input:not([type=submit]):not([type=button]):not([type=reset]):not([type=checkbox]):not([type=radio]):not([type=hidden]),textarea,select,[contenteditable=""],[contenteditable=true]';
  const send = data => window.__qbEvent?.(data).catch(() => {});
  function labelText(el) {
    const aria = el.getAttribute("aria-label");
    if (clean(aria)) return clean(aria);
    const ids = el.getAttribute("aria-labelledby");
    if (ids) {
      const text = ids.split(/\s+/).map(id => {
        const ref = document.getElementById(id);
        return ref && !ref.matches(fields) ? ref.innerText : "";
      }).join(" ");
      if (clean(text)) return clean(text);
    }
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label && clean(label.innerText)) return clean(label.innerText);
    }
    const wrap = el.closest("label");
    if (wrap && wrap !== el && clean(wrap.innerText)) return clean(wrap.innerText);
    return "";
  }
  function name(el) {
    const label = labelText(el);
    if (label) return label;
    if (el.matches("input[type=submit],input[type=button],input[type=reset]")) return clean(el.getAttribute("value"));
    if (el.matches(fields)) return clean(el.getAttribute("placeholder") || el.getAttribute("title") || el.getAttribute("name"));
    return clean(el.innerText || el.getAttribute("title") || el.querySelector("img[alt]")?.getAttribute("alt"));
  }
  function role(el) {
    const explicit = el.getAttribute("role");
    if (explicit) return explicit;
    if (el.matches("a")) return "link";
    if (el.matches("input[type=checkbox]")) return "checkbox";
    if (el.matches("input[type=radio]")) return "radio";
    if (el.matches("select")) return "combobox";
    if (el.matches("textarea,input,[contenteditable]")) return el.matches("input[type=search]") ? "searchbox" : "textbox";
    return "button";
  }
  function testId(el) {
    for (const attr of ["data-testid", "data-test", "id", "name"]) {
      const value = el.getAttribute(attr);
      if (value && value.length <= 80 && !/^[0-9a-f-]{20,}$/i.test(value) && !/\d{5,}/.test(value)) return { testId: value, testAttr: attr };
    }
    return {};
  }
  // The name of this control alone. A parent menu's inner text also holds the items under it.
  function ownName(node) {
    const label = labelText(node);
    if (label) return label;
    const copy = node.cloneNode(true);
    copy.querySelectorAll?.("ul, ol, [role=menu], [role=menubar], [class*='submenu'], [class*='dropdown']").forEach(child => child.remove());
    return clean(copy.innerText || node.getAttribute("title") || node.getAttribute("aria-label"));
  }
  // The menus that had to be open for this click. Outermost first.
  function menuTrail(el) {
    const trail = [];
    const seen = new Set();
    const controlSel = "a, button, summary, [role=menuitem], [role=button], [role=link], [aria-haspopup]";
    const add = node => {
      if (!node || node === el || el.contains(node) || trail.length >= 6) return;
      const hit = node.matches?.(controlSel) ? node : node.querySelector?.(`:scope > ${controlSel.split(", ").join(", :scope > ")}`);
      const target = hit && hit !== el && !el.contains(hit) ? hit : node;
      if (target === el || el.contains(target)) return;
      const label = ownName(target) || ownName(node);
      let kind = role(target);
      if (!["button", "link", "menuitem"].includes(kind)) kind = "menuitem";
      if (!label || label === name(el) || label === ownName(el)) return;
      const key = label.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      trail.push({ role: kind, name: label });
    };
    const triggerFor = menu => {
      const id = menu.id;
      if (id) {
        try {
          const opener = document.querySelector(`[aria-controls="${CSS.escape(id)}"], [aria-owns="${CSS.escape(id)}"]`);
          if (opener && opener !== el && !menu.contains(opener)) return opener;
        } catch { /* the id is not a valid selector */ }
      }
      const before = menu.previousElementSibling;
      if (before) return before;
      const parent = menu.parentElement;
      if (!parent) return null;
      return [...parent.children].find(child => child !== menu && child.matches?.(controlSel)) ?? null;
    };
    const menus = "[role=menu], [role=menubar], ul, ol, [class*='submenu'], [class*='dropdown'], [class*='flyout']";
    let menu = el.parentElement?.closest(menus);
    while (menu) {
      add(triggerFor(menu));
      menu = menu.parentElement?.closest(menus);
    }
    let popup = el.parentElement?.closest("[aria-haspopup], [aria-expanded='true']");
    while (popup) {
      add(popup);
      popup = popup.parentElement?.closest("[aria-haspopup], [aria-expanded='true']");
    }
    trail.reverse();
    return trail;
  }
  addEventListener("click", event => {
    const el = event.target.closest?.(controls);
    if (!el) return;
    const trail = menuTrail(el);
    send({ type: "click", role: role(el), name: name(el), ...testId(el), ...(trail.length ? { trail } : {}) });
  }, true);
  addEventListener("change", event => {
    const el = event.target;
    if (!el.matches?.(fields)) return;
    const secret = el.type === "password" || /password|one-time-code/i.test(el.autocomplete || "");
    send({ type: el.matches("select") ? "select" : "fill", role: role(el), name: name(el), secret, ...testId(el) });
  }, true);
  // A fast visit can end before a full control snapshot. Report each screen at once.
  const view = () => {
    send({ type: "view", heading: mainHeading() });
  };
  const arrived = () => {
    const arrival = window.navigation?.activation;
    if (arrival?.navigationType !== "traverse" || !arrival.from) return;
    const delta = arrival.entry.index - arrival.from.index;
    if (delta) send({ type: delta < 0 ? "back" : "forward" });
  };
  arrived();
  // A page restored from the back/forward cache does not rerun this script.
  addEventListener("pageshow", event => {
    if (!event.persisted) return;
    arrived();
    view();
  });
  addEventListener("DOMContentLoaded", view);
  addEventListener("pagehide", view);
  window.navigation?.addEventListener("currententrychange", event => {
    setTimeout(view, 300);
    if (event.navigationType !== "traverse" || !event.from) return;
    const delta = navigation.currentEntry.index - event.from.index;
    if (delta) send({ type: delta < 0 ? "back" : "forward" });
  });
  // Visible to the tester, hidden from accessibility so it never becomes a control.
  const badge = () => {
    if (!document.body || document.getElementById("__qb-recording")) return;
    const host = document.createElement("div");
    host.id = "__qb-recording";
    host.setAttribute("aria-hidden", "true");
    host.style.cssText = "position:fixed;right:10px;bottom:10px;z-index:2147483647;pointer-events:none";
    host.attachShadow({ mode: "closed" }).innerHTML =
      '<div style="font:12px system-ui;background:#a43124;color:#fff;padding:4px 9px;border-radius:12px">● QABridge recording</div>';
    document.body.append(host);
  };
  if (document.body) badge();
  else addEventListener("DOMContentLoaded", badge);
}

export function createSession(browser) {
  let context = null;
  let events = [];
  let screens = [];
  let paused = false;
  let started = 0;
  let elapsed = 0;
  let tabCount = 0;
  let tabs = new WeakMap();
  let finished = null;
  let onFinish = () => {};
  const timers = new WeakMap();
  const last = new WeakMap();
  const now = () => (context ? Math.round(performance.now() - started) : elapsed);

  function push(page, type, data = {}) {
    if (!context || paused || events.length >= LIMIT.events) return;
    if (!tabs.has(page)) tabs.set(page, ++tabCount);
    events.push({ id: events.length + 1, at: now(), tab: tabs.get(page), type, ...data });
  }

  function remember(url, controls) {
    let screen = screens.find(item => item.url === url);
    if (!screen) {
      if (screens.length >= LIMIT.screens) return;
      screen = { url, controls: [] };
      screens.push(screen);
    }
    const seen = new Set(screen.controls.map(c => `${c.role}\n${c.name.toLowerCase()}\n${c.testId ?? ""}`));
    for (const control of controls) {
      const key = `${control.role}\n${control.name.toLowerCase()}\n${control.testId ?? ""}`;
      if (seen.has(key) || screen.controls.length >= 400) continue;
      seen.add(key);
      screen.controls.push(control);
    }
  }

  async function snapshot(page) {
    if (!context || paused || page.isClosed()) return;
    const url = cleanUrl(page.url());
    if (!url) return;
    const controls = await readControls(page).catch(() => []);
    if (!context || paused || page.isClosed() || cleanUrl(page.url()) !== url) return;
    const heading = await page.evaluate(mainHeading).catch(() => null);
    if (!context || paused || page.isClosed() || cleanUrl(page.url()) !== url) return;
    remember(url, controls);
    seen(page, url, heading ?? controls.find(c => c.role === "heading" && !c.hidden)?.name ?? "");
  }

  function seen(page, url, heading) {
    if (!context || paused || !url) return;
    if (!screens.some(s => s.url === url) && screens.length < LIMIT.screens) {
      screens.push({ url, controls: heading ? [{ role: "heading", name: heading }] : [] });
    }
    const key = `${url}\n${heading}`;
    if (last.get(page) === key) return;
    last.set(page, key);
    push(page, "screen", { url, heading });
  }

  function schedule(page, delay = 700) {
    clearTimeout(timers.get(page));
    timers.set(page, setTimeout(() => {
      snapshot(page).catch(() => {});
      // A slow page can draw its heading after the first look.
      timers.set(page, setTimeout(() => snapshot(page).catch(() => {}), 1500));
    }, delay));
  }

  function watch(page) {
    if (!tabs.has(page)) tabs.set(page, ++tabCount);
    if (tabs.get(page) > 1) push(page, "tab");
    page.on("framenavigated", frame => {
      if (frame === page.mainFrame()) schedule(page);
    });
    page.on("close", () => {
      clearTimeout(timers.get(page));
      push(page, "close");
      queueMicrotask(() => {
        if (context && context.pages().length === 0) stop().catch(() => {});
      });
    });
  }

  async function start({ url } = {}, done = () => {}) {
    if (context) throw new Error("A recording is already open.");
    const begin = url ? cleanUrl(url) && new URL(url).href : null;
    if (url && !begin) throw new Error("Use an http or https starting address.");
    events = [];
    screens = [];
    paused = false;
    tabCount = 0;
    tabs = new WeakMap();
    finished = null;
    onFinish = done;
    started = performance.now();
    // A fresh context: no saved logins, cookies or extensions from the tester's own browser.
    context = await browser.newContext({ viewport: null, acceptDownloads: false });
    await context.exposeBinding("__qbEvent", ({ page, frame }, data) => {
      if (!context || paused || frame !== page.mainFrame() || !data || typeof data !== "object") return;
      const pick = (value, max = 80) => typeof value === "string" ? value.slice(0, max) : undefined;
      if (data.type === "view") return seen(page, cleanUrl(page.url()), pick(data.heading) ?? "");
      const type = ["click", "fill", "select", "back", "forward"].includes(data.type) ? data.type : null;
      if (!type) return;
      const event = {};
      if (type !== "back" && type !== "forward") {
        Object.assign(event, { role: pick(data.role, 20) ?? "", name: pick(data.name) ?? "" });
        if (pick(data.testId)) Object.assign(event, { testId: pick(data.testId), testAttr: pick(data.testAttr, 20) });
        if (data.secret === true) event.secret = true;
        if (type === "click" && Array.isArray(data.trail)) {
          const trail = [];
          for (const item of data.trail) {
            if (trail.length >= 6) break;
            if (!item || typeof item !== "object") continue;
            const itemRole = pick(item.role, 20);
            const itemName = pick(item.name);
            if (!itemName || itemName === event.name || !["button", "link", "menuitem"].includes(itemRole)) continue;
            trail.push({ role: itemRole, name: itemName });
          }
          if (trail.length) event.trail = trail;
        }
      }
      event.url = cleanUrl(page.url()) ?? "";
      push(page, type, event);
      // The next page can load before a snapshot of this one. Keep the control that was used.
      if (event.url && event.name) {
        const control = { role: event.role || "button", name: event.name };
        if (event.testId) {
          control.testId = event.testId;
          if (event.testAttr) control.testAttr = event.testAttr;
        }
        remember(event.url, [control, ...(event.trail || [])]);
      }
      if (type !== "fill" && type !== "select") schedule(page, 900);
    });
    await context.addInitScript({ content: `(() => { const mainHeading = ${mainHeading}; (${listen})(); })();` });
    context.on("page", watch);
    const page = await context.newPage();
    if (begin) {
      await page.goto(begin, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {
        push(page, "gap", { reason: "The starting address did not open." });
      });
    }
    return page;
  }

  async function pause() {
    if (!context || paused) return;
    push(context.pages()[0], "pause");
    paused = true;
  }

  async function resume() {
    if (!context || !paused) return;
    paused = false;
    push(context.pages()[0], "resume");
    for (const page of context.pages()) schedule(page, 100);
  }

  async function stop() {
    if (finished) return finished;
    if (!context) return null;
    const closing = context;
    finished = (async () => {
      if (!paused) await Promise.all(closing.pages().map(page => snapshot(page).catch(() => {})));
      elapsed = now();
      context = null;
      await closing.close().catch(() => {});
      const result = { durationMs: elapsed, events, screens };
      onFinish(result);
      return result;
    })();
    return finished;
  }

  async function discard() {
    onFinish = () => {};
    await stop();
    events = [];
    screens = [];
  }

  const status = () => ({ recording: Boolean(context), paused, steps: events.length, screens: screens.length, elapsedMs: now() });
  return { start, pause, resume, stop, discard, status };
}
