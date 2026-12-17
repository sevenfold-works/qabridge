import { origin } from "./portal.js";
import { installPracticePortal } from "./practice.js";
import { captureProfile, bankRequestAllowed } from "./parabank.js";
import { bankStart } from "./record-target.js";

// Closed vocabulary on both sides of the binding. Never forward free text, field
// values, hrefs, queries or arbitrary path segments, even from a practice page.
const practice = {
  urls: ["/", "/sign-in", "/applications", "/reservations", "/training", "/reports", "/sign-out"]
    .map(path => origin + path).concat("https://reports.example.test/reports"),
  headings: ["Staff portal", "Sign in", "Applications", "New reservation request",
    "Training", "Account details", "Reports", "Signed out"],
  summaries: ["", "Visit your applications and manage requests.", "Use the practice account. No credentials needed.",
    "Choose an application to open it.", "View vehicle availability before requesting a reservation.",
    "Review your account details before enrolling.", "Sample staff · Training access enabled",
    "You've left the practice portal."],
  optionLabels: ["Attendance", "Enrollment", "Corrections", "Administration"],
  names: ["Sign in", "Continue as sample staff", "Reservations", "Training", "Reports", "Sign out",
    "Applications", "View account details", "Close details", "Staff portal"],
  fields: [
    { selector: 'input[type="text"][name="staff"][data-qa-ref="sample-staff"][autocomplete="off"]', type: "fill", ref: "sample-staff" },
    { selector: 'select[name="department"][data-qa-ref="sample-department"]', type: "select", ref: "sample-department" },
  ],
  gaps: {
    ambiguous: "More than one visible control has this name.",
    action: "Unsupported action or control.",
    content: "Unapproved screen content omitted.",
    field: "Sensitive or unapproved input omitted.",
    history: "Could not determine history direction.",
    scope: "Recording outside practice was blocked.",
    failed: "Practice navigation failed.",
    frame: "Embedded frames are not supported.",
    limit: "Recording limit reached.",
  },
  limit: 500,
};

function approved(address, fixture) {
  try {
    const url = new URL(address);
    // ParaBank can append private path parameters to ordinary links. Only
    // compare and retain the approved page name, never those parameters.
    const safe = url.origin + (fixture.live ? url.pathname.replace(/;[^/]*$/, "") : url.pathname);
    if (!url.username && !url.password && fixture.urls.includes(safe)) return safe;
  } catch { /* Blank or non-web document. */ }
}

// Playwright installs this before page scripts. Keep capture synchronous: a
// document can disappear before a round trip to Node (even on a local site).
function listen({ fixture, generation }) {
  if (window !== top) return;
  const controller = new AbortController();
  let sent = 0;
  function enabled() {
    if (controller.signal.aborted || sent >= fixture.limit) return false;
    const url = new URL(location.href);
    const path = fixture.live ? url.pathname.replace(/;[^/]*$/, "") : url.pathname;
    return !url.username && !url.password && fixture.urls.includes(url.origin + path);
  }
  if (!enabled() || window.__qaCapture) return;

  function emit(type, data = {}) {
    if (!enabled()) return;
    sent++;
    window.__qaEvent(generation, { type, ...data }).catch(() => {});
  }
  const gap = code => emit("gap", { code });
  const visible = node => node.checkVisibility({ visibilityProperty: true }) && node.getClientRects().length;
  const first = (root, selector) => [...root.querySelectorAll(selector)].find(visible);
  const text = node => node?.innerText.trim() ?? "";
  let previous;
  let lastHeading;
  let navigationChange = document.readyState === "loading" ? window.navigation?.activation : null;

  function sample() {
    if (!enabled() || document.readyState === "loading") return;
    const change = navigationChange;
    navigationChange = null;
    if (change?.navigationType === "traverse") {
      const delta = navigation.currentEntry.index - change.from?.index;
      if (delta) emit(delta < 0 ? "back" : "forward");
      else gap("history");
    }
    if (fixture.live) {
      // Do not read paragraphs, account tables, usernames or form contents.
      const main = first(document, 'dialog[open],[role="dialog"]') ?? document.querySelector(fixture.main) ?? document;
      const title = first(main, 'h1,h2,h3,[role="heading"]') ?? first(document, fixture.fallback);
      const heading = Math.max(0, fixture.headings.indexOf(text(title).replace(/\s+/g, " ")));
      const key = `${location.pathname.replace(/;[^/]*$/, "")}:${heading}`;
      const transition = ["push", "traverse"].includes(change?.navigationType);
      if (key === previous && !transition) return;
      // History can move before the SPA replaces its old title.
      const stale = transition && heading === lastHeading;
      const update = previous !== undefined && !transition;
      previous = key;
      lastHeading = heading;
      emit("state", { heading: stale ? 0 : heading, update, summary: 0 });
      return;
    }
    const root = first(document, "dialog[open]") || document.querySelector("main") || document;
    const heading = fixture.headings.indexOf(text(first(root, "h1,h2")));
    const paragraph = first(root, "p");
    const body = text(paragraph);
    const summary = fixture.summaries.indexOf(body);
    // Record the visible subset and order, not a preselected good/bad snapshot.
    const options = location.pathname === "/reports" && body
      ? body.split(/\s*·\s*/).map(label => fixture.optionLabels.indexOf(label)) : [];
    const key = `${location.pathname}:${heading}:${summary}:${options}`;
    if (key === previous && !["push", "traverse"].includes(change?.navigationType)) return;
    previous = key;
    if (heading < 0 || options.includes(-1) || (summary < 0 && !options.length)) gap("content");
    else emit("state", { heading, summary, options });
  }

  const controls = 'a,button,input[type="submit"],input[type="button"],[role="link"],[role="button"],[role="menuitem"]';
  function roleOf(el) {
    const role = el.getAttribute("role");
    return ["button", "link", "menuitem"].includes(role) ? role : el.matches("a") ? "link" : "button";
  }
  function controlName(el) {
    const aria = el.getAttribute("aria-label");
    if (aria) return aria;
    const ids = el.getAttribute("aria-labelledby");
    if (ids) return ids.trim().split(/\s+/).map(id => {
      const ref = document.getElementById(id);
      return ref && !ref.matches("input,select,textarea,[contenteditable]") ? text(ref) : "";
    }).join(" ");
    return el.matches('input[type="button"],input[type="submit"]') ? el.getAttribute("value") ?? "" : text(el);
  }
  const normalized = name => name.trim().replace(/\s+/g, " ").toLowerCase();
  function action(event) {
    if (!enabled()) return;
    const node = event.target.closest(fixture.live ? controls : "a,button");
    const hover = event.type === "mouseover";
    if (hover && (fixture.live || !node?.hasAttribute("data-qa-hover"))) return;
    if (!node && event.target.closest("select,input,textarea,[contenteditable]")) return;
    sample();
    if (!node) {
      if (event.target.closest("[role=button],[role=link],[onclick]")) gap("action");
      return;
    }
    if (fixture.live) {
      const role = roleOf(node);
      const label = normalized(controlName(node));
      const name = fixture.names.findIndex(value => normalized(value) === label);
      const ambiguous = name >= 0 && [...document.querySelectorAll(controls)].some(el =>
        el !== node && visible(el) && roleOf(el) === role && normalized(controlName(el)) === label);
      // An unknown control still marks an action boundary. Omit its label.
      return emit("click", { role, name, ambiguous });
    }
    const role = node.matches("a") ? "link" : "button";
    const name = fixture.names.indexOf(controlName(node));
    if (name < 0) return gap("action");
    if ([...document.querySelectorAll(node.tagName)].some(el => el !== node && visible(el) && controlName(el) === fixture.names[name])) {
      return gap("ambiguous");
    }
    emit(hover ? "hover" : "click", { role, name });
  }

  let editing;
  function input({ target }) {
    if (!enabled() || editing === target) return;
    if (!target.matches("select")) editing = target;
    const field = fixture.fields.findIndex(item => target.matches(item.selector));
    if (field < 0) gap("field");
    else emit("field", { field });
  }

  const on = (target, event, handler) => target?.addEventListener(event, handler,
    { capture: true, signal: controller.signal });
  on(window, "click", action);
  on(window, "mouseover", action);
  if (!fixture.live) on(window, "input", input);
  on(window, "blur", () => { editing = null; });
  on(window, "cancel", () => gap("action"));
  on(window, "DOMContentLoaded", sample);
  on(window, "pagehide", sample);
  on(window.navigation, "currententrychange", event => {
    if (!enabled()) return;
    navigationChange = event;
    // Let the SPA's click/popstate handlers finish updating the screen.
    setTimeout(sample, 0);
  });
  const observer = new MutationObserver(sample);
  observer.observe(document, { subtree: true, attributes: true, childList: true, characterData: true });
  window.__qaCapture = {
    sample,
    pause() {
      controller.abort();
      observer.disconnect();
      delete window.__qaCapture;
    },
  };
  sample();
}

export function createRecorder(browser) {
  let fixture = practice;
  const inScope = url => approved(url, fixture);
  let context, script, main;
  let events = [];
  let tabs = new WeakMap();
  let tabCount = 0;
  let generation = 0;
  let paused = false;
  let started, elapsedMs = 0;
  const elapsed = () => context ? Math.round(performance.now() - started) : elapsedMs;
  const status = () => ({ paused, count: events.length, elapsedMs: elapsed() });

  function record(page, type, data = {}) {
    if (!context || events.length >= fixture.limit || (paused && type !== "pause")) return;
    if (!tabs.has(page)) tabs.set(page, ++tabCount);
    if (events.length === fixture.limit - 1) {
      type = "gap";
      data = { reason: fixture.gaps.limit };
    }
    events.push({ id: events.length + 1, type, tab: tabs.get(page), frame: 1, at: elapsed(), ...data });
  }
  const gap = (page, code) => record(page, "gap", { reason: fixture.gaps[code] });

  function receive({ page, frame }, token, message) {
    if (!context || paused || token !== generation || frame !== page.mainFrame()) return;
    const url = inScope(frame.url());
    if (!url || !message) return;
    const { type, role, code } = message;
    const lookup = (list, index) => Number.isInteger(index) ? list[index] : undefined;
    if (type === "state") {
      const heading = lookup(fixture.headings, message.heading);
      const options = message.options ?? [];
      if (!Array.isArray(options) || options.length > 32 || options.some(i => !lookup(fixture.optionLabels, i))) return;
      const summary = options.length ? options.map(i => fixture.optionLabels[i]).join(" · ") :
        lookup(fixture.summaries, message.summary);
      const state = { url, heading, summary };
      if (fixture.live) {
        state.unknown = message.heading === 0;
        state.update = message.update === true;
      }
      if (heading && summary !== undefined) record(page, type, state);
    } else if (type === "click" || type === "hover") {
      const name = lookup(fixture.names, message.name);
      if (fixture.live) {
        if (type === "click" && ["link", "button", "menuitem"].includes(role) && (name || message.name === -1)) {
          record(page, type, { role, name: name ?? "", ambiguous: message.ambiguous === true });
        }
      } else if (name && ["link", "button"].includes(role)) record(page, type, { role, name });
    } else if (type === "field") {
      const field = lookup(fixture.fields, message.field);
      if (field) record(page, field.type, { ref: field.ref });
    } else if (type === "back" || type === "forward") record(page, type);
    else if (type === "gap" && Object.hasOwn(fixture.gaps, code)) gap(page, code);
  }

  async function eachPage(fn, arg) {
    await Promise.all(context.pages().map(async page => {
      // Pause must also remove a listener if a same-document URL just left scope.
      if (!inScope(page.url()) && !(paused && tabs.has(page))) return;
      try { await page.evaluate(fn, arg); }
      catch (error) {
        // A navigation replaces this document. requestfailed reports failures;
        // a successful replacement gets the context's current init script.
        if (!page.isClosed() && !error.message.includes("Execution context was destroyed")) throw error;
      }
    }));
  }

  async function start({ omitCorrections = false, target = "practice", authorized = false, draft, useLabels = false } = {}) {
    if (context) throw new Error("A recording is already open.");
    const live = target === "parabank";
    if (live ? authorized !== true : target !== "practice") throw new Error("Choose an authorized recording site.");
    fixture = live ? { ...captureProfile(draft, useLabels), limit: practice.limit, gaps: {
      ...practice.gaps, scope: "Outside the approved ParaBank scope. No content recorded.",
      failed: "ParaBank navigation failed.",
    } } : practice;
    events = [];
    tabs = new WeakMap();
    tabCount = 0;
    paused = false;
    started = performance.now();
    context = await browser.newContext({ offline: !live, serviceWorkers: "block", acceptDownloads: false });
    try {
      if (live) {
        await context.route("**/*", route => {
          const request = route.request();
          const allowed = request.isNavigationRequest() ? inScope(request.url()) : bankRequestAllowed(request.url());
          return allowed ? route.continue() : route.abort();
        });
      } else {
        await installPracticePortal(context, { omitCorrections });
        await context.route("**/*", route => inScope(route.request().url()) ? route.fallback() : route.abort());
      }
      await context.routeWebSocket("**/*", socket => socket.close());
      context.on("page", page => {
        page.on("close", () => { if (tabs.has(page)) record(page, "close"); });
        if (!live) page.on("frameattached", () => gap(page, "frame"));
        page.on("framenavigated", frame => {
          // pushState can change the path without making a request.
          if (!paused && frame === page.mainFrame() && /^https?:/.test(frame.url()) && !inScope(frame.url())) {
            gap(page, "scope");
          }
        });
      });
      context.on("requestfailed", request => {
        if (paused || !request.isNavigationRequest()) return;
        let page;
        try {
          if (live && request.frame().parentFrame()) return;
          page = request.frame().page();
        }
        catch { page = main; } // Popup request before its first frame exists.
        if (page) gap(page, inScope(request.url()) ? "failed" : "scope");
      });
      await context.exposeBinding("__qaEvent", receive);
      script = await context.addInitScript(listen, { fixture, generation: ++generation });
      main = await context.newPage();
      const response = await main.goto(live ? bankStart : origin, { waitUntil: "domcontentloaded", timeout: 20000 });
      if (live && (!response?.ok() || !inScope(main.url()))) throw new Error("ParaBank did not open.");
      return main;
    } catch (error) {
      await discard();
      throw error;
    }
  }

  async function pause() {
    if (!context || paused) return;
    paused = true;
    record(main, "pause");
    // Remove the document-start listener too: navigation during a pause
    // must not read the destination, even if Node would discard its events.
    await script.dispose();
    await eachPage(() => window.__qaCapture?.pause());
  }

  async function resume() {
    if (!context || !paused) return;
    const config = { fixture, generation: ++generation };
    script = await context.addInitScript(listen, config);
    paused = false;
    record(main, "resume");
    await eachPage(listen, config);
  }

  async function stop() {
    if (!context) return [];
    try {
      if (!paused) await eachPage(() => window.__qaCapture?.sample());
    } finally {
      elapsedMs = elapsed();
      const previous = context;
      context = main = script = undefined;
      paused = false;
      await previous.close();
    }
    return events;
  }

  async function discard() {
    paused = true;
    await stop();
    paused = false;
    events = [];
    elapsedMs = 0;
  }

  return { start, pause, resume, status, stop, discard };
}
