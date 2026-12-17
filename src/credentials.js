// The reply can name these two values, never an arbitrary environment key.
// A PBI number may be added, as in ${QA_USER_ID_7900}.
export const loginInputs = new Map([
  ["${QA_USER_ID}", "userId"],
  ["${QA_PASSWORD}", "password"],
]);

export function credentialKind(value) {
  const match = String(value || "").match(/^\$\{(QA_(USER_ID|PASSWORD)(?:_\d{1,15})?)\}$/);
  if (!match) return null;
  return { role: match[2] === "USER_ID" ? "userId" : "password", env: match[1] };
}

export function mentionsLogin(text) {
  return /\$\{QA_(?:USER_ID|PASSWORD)(?:_\d{1,15})?\}/.test(String(text || ""));
}

// Embedded in generated login specs. Built for real SSO portals:
// - Remember the page you leave only when the click actually leaves it.
// - If the app opens on another origin, remember that hub as lastHubUrl.
// - Back returns to the hub (open tab or goto). Never page.goBack(), never
//   close the last tab, never close tabs just to tidy up.
export const loginSetup = [
  "  test.setTimeout(120000);",
  "  const userId = process.env.QA_USER_ID;",
  "  const password = process.env.QA_PASSWORD;",
  "  if (!userId?.trim() || !password) throw new Error('Set QA_USER_ID and QA_PASSWORD before running this test.');",
  // Playwright 1.61 otherwise appends a page snapshot to error-context.md on failure.
  "  process.env.PLAYWRIGHT_NO_COPY_PROMPT = '1';",
  "  let page = startPage;",
  "  let currentStep = 'starting';",
  "  const returns = [];",
  "  let lastHubUrl = null;",
  "  function samePlace(a, b) {",
  "    try {",
  "      const left = new URL(a);",
  "      const right = new URL(b);",
  "      const path = value => value.replace(/\\/$/, '') || '/';",
  "      return left.origin === right.origin && path(left.pathname) === path(right.pathname);",
  "    } catch { return a === b; }",
  "  }",
  "  function originOf(url) {",
  "    try { return new URL(url).origin; } catch { return null; }",
  "  }",
  "  function openPages() {",
  "    return page.context().pages().filter(p => !p.isClosed());",
  "  }",
  "  function alivePage() {",
  "    if (!page.isClosed()) return page;",
  "    const open = openPages()[0];",
  "    if (!open) throw new Error('All browser tabs were closed.');",
  "    page = open;",
  "    return page;",
  "  }",
  "  function noteLeave(fromUrl, toUrl) {",
  "    if (!fromUrl || fromUrl === 'about:blank') return;",
  "    returns.push(fromUrl);",
  "    const fromOrigin = originOf(fromUrl);",
  "    const toOrigin = originOf(toUrl);",
  "    if (fromOrigin && toOrigin && fromOrigin !== toOrigin) lastHubUrl = fromUrl;",
  "  }",
  "  async function clickAndFollow(run) {",
  "    alivePage();",
  "    const fromPage = page;",
  "    const fromUrl = fromPage.isClosed() ? null : fromPage.url();",
  "    const context = page.context();",
  "    const prior = new Set(context.pages());",
  "    let opened = null;",
  "    const seen = next => { opened = next; };",
  "    context.on('page', seen);",
  "    let clickError = null;",
  "    try {",
  "      await run();",
  "    } catch (err) {",
  "      clickError = err;",
  "    } finally {",
  "      context.off('page', seen);",
  "    }",
  "    // Never wait on the click page: real launchers often close or replace it.",
  "    await new Promise(r => setTimeout(r, 1000));",
  "    if (!opened || opened.isClosed()) {",
  "      opened = context.pages().find(p => !prior.has(p) && !p.isClosed()) || null;",
  "    }",
  "    if (opened && !opened.isClosed()) {",
  "      await opened.waitForLoadState('domcontentloaded').catch(() => {});",
  "      noteLeave(fromUrl, opened.url());",
  "      page = opened;",
  "    } else if (clickError) {",
  "      throw clickError;",
  "    } else {",
  "      alivePage();",
  "      const now = page.url();",
  "      if (fromUrl && !samePlace(fromUrl, now)) noteLeave(fromUrl, now);",
  "    }",
  "  }",
  "  async function backOrClose() {",
  "    alivePage();",
  "    const leaving = page;",
  "    const leavingUrl = leaving.isClosed() ? null : leaving.url();",
  "    let returnUrl = null;",
  "    // Cross-origin app window: return to the hub we launched from.",
  "    if (lastHubUrl && leavingUrl && originOf(leavingUrl) && originOf(leavingUrl) !== originOf(lastHubUrl)) {",
  "      returnUrl = lastHubUrl;",
  "      while (returns.length && samePlace(returns[returns.length - 1], lastHubUrl)) returns.pop();",
  "    } else {",
  "      while (returns.length) {",
  "        const candidate = returns.pop();",
  "        if (leavingUrl && samePlace(candidate, leavingUrl)) continue;",
  "        returnUrl = candidate;",
  "        break;",
  "      }",
  "    }",
  "    if (!returnUrl) throw new Error('Cannot return: no previous page was saved.');",
  "    const match = openPages().find(p => samePlace(p.url(), returnUrl));",
  "    if (match) {",
  "      page = match;",
  "      await page.bringToFront();",
  "    } else {",
  "      alivePage();",
  "      await page.bringToFront();",
  "      await page.goto(returnUrl, { waitUntil: 'domcontentloaded' });",
  "    }",
  "    alivePage();",
  "    await page.waitForLoadState('domcontentloaded').catch(() => {});",
  "    if (!samePlace(page.url(), returnUrl)) {",
  "      await page.goto(returnUrl, { waitUntil: 'domcontentloaded' });",
  "    }",
  "    await page.locator('a').first().waitFor({ state: 'visible', timeout: 20000 });",
  "    await new Promise(r => setTimeout(r, 500));",
  "  }",
  "  async function hoverNav(name) {",
  "    alivePage();",
  "    await page.getByRole('link', { name, exact: true }).first().hover();",
  "    await new Promise(r => setTimeout(r, 600));",
  "  }",
  "  async function clickNavOrMenu(name) {",
  "    alivePage();",
  "    const item = page.getByRole('link', { name, exact: true });",
  "    await item.first().waitFor({ state: 'visible', timeout: 10000 });",
  "    const total = await item.count();",
  "    const which = total > 1 ? item.nth(total - 1) : item.first();",
  "    await clickAndFollow(async () => { await which.click({ timeout: 15000 }); });",
  "  }",
];

export function loginClickLine(line) {
  const text = String(line || "");
  const click = text.match(/^(\s*)await (page\..+)\.click\(\);\s*$/);
  if (click) {
    return `${click[1]}await clickAndFollow(async () => { await ${click[2]}.click(); });`;
  }
  const back = text.match(/^(\s*)await page\.goBack\(\);\s*$/);
  if (back) return `${back[1]}await backOrClose();`;
  return line;
}

export function loginOrigin(candidates) {
  const origins = new Set();
  for (const { url } of candidates) {
    if (!URL.canParse(url)) return null;
    const { protocol, hostname, origin } = new URL(url);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
    if (protocol !== "https:" && !(protocol === "http:" && local)) return null;
    origins.add(origin);
  }
  return origins.size === 1 ? [...origins][0] : null;
}

export function loginSecrets(env) {
  return [env.QA_USER_ID, env.QA_PASSWORD].filter(Boolean);
}

export function redact(text, secrets) {
  for (const value of secrets) {
    if (!value) continue;
    text = text.replaceAll(value, "***").replaceAll(encodeURIComponent(value), "***");
  }
  return text;
}
