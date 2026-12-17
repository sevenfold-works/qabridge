#!/usr/bin/env node
// Portal patterns the generator must handle:
// - Hub and apps on different origins (SSO launcher)
// - Hub tab closed after launch (only app tab left)
// - Hub tab still open
// - Same-origin / same-tab leave
// - Blank sibling tab must not steal Back
import http from "node:http";
import { chromium } from "playwright";
import { loginSetup } from "../src/credentials.js";

const hubs = new Map();
const apps = new Map();

function listen() {
  const hub = http.createServer((req, res) => {
    const path = req.url.split("?")[0];
    res.setHeader("content-type", "text/html; charset=utf-8");
    if (path === "/hub") {
      return res.end(`<!doctype html><title>Hub</title><h1>Applications</h1>
        <a href="${apps.get("a")}/app-a" id="a">App A</a>
        <a href="${apps.get("b")}/app-b" id="b">App B</a>
        <a href="/local-app" id="local">Local App</a>
        <script>
          document.getElementById('a').onclick = (e) => {
            e.preventDefault(); window.open('${apps.get("a")}/app-a', '_blank'); window.close();
          };
          document.getElementById('b').onclick = (e) => {
            e.preventDefault(); window.open('${apps.get("b")}/app-b', '_blank');
          };
        </script>`);
    }
    if (path === "/local-app") return res.end("<!doctype html><title>Local</title><h1>Local App</h1>");
    if (path === "/launcher") {
      return res.end(`<!doctype html><script>window.open('/hub','_blank');window.close();</script>`);
    }
    res.statusCode = 404;
    res.end("missing");
  });
  const appA = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end("<!doctype html><title>App A</title><h1>App A</h1>");
  });
  const appB = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html; charset=utf-8");
    res.end("<!doctype html><title>App B</title><h1>App B</h1>");
  });
  return Promise.all([
    new Promise((resolve) => hub.listen(0, "127.0.0.1", () => resolve(hub))),
    new Promise((resolve) => appA.listen(0, "127.0.0.1", () => resolve(appA))),
    new Promise((resolve) => appB.listen(0, "127.0.0.1", () => resolve(appB))),
  ]).then(([hubServer, aServer, bServer]) => {
    const hubOrigin = `http://127.0.0.1:${hubServer.address().port}`;
    apps.set("a", `http://127.0.0.1:${aServer.address().port}`);
    apps.set("b", `http://127.0.0.1:${bServer.address().port}`);
    hubs.set("main", hubOrigin);
    return {
      close: () => { hubServer.close(); aServer.close(); bServer.close(); },
      hubOrigin,
      appA: apps.get("a"),
      appB: apps.get("b"),
    };
  });
}

async function withHelpers(startPage, run) {
  const test = { setTimeout() {} };
  process.env.QA_USER_ID = "local-user";
  process.env.QA_PASSWORD = "local-pass";
  const body = [
    ...loginSetup,
    "  return await work({",
    "    get page() { return page; },",
    "    setPage(next) { page = next; },",
    "    clickAndFollow, backOrClose, alivePage,",
    "  });",
  ].join("\n");
  // eslint-disable-next-line no-new-func
  return new Function("startPage", "test", "process", "work", `return (async () => {\n${body}\n})();`)(
    startPage, test, process, run,
  );
}

async function openHub(api, context, hubOrigin) {
  const pending = context.waitForEvent("page");
  await api.page.goto(`${hubOrigin}/launcher`, { waitUntil: "domcontentloaded" }).catch(() => {});
  const hub = await pending;
  await hub.waitForLoadState("domcontentloaded");
  api.setPage(hub);
}

const servers = await listen();
try {
  const browser = await chromium.launch({ headless: true });

  // 1) Cross-origin app, hub tab forced closed → Back must reopen hub
  {
    const context = await browser.newContext();
    const result = await withHelpers(await context.newPage(), async (api) => {
      await openHub(api, context, servers.hubOrigin);
      await api.clickAndFollow(async () => {
        await api.page.getByRole("link", { name: "App A", exact: true }).click();
      });
      for (const p of api.page.context().pages()) {
        if (!p.isClosed() && p !== api.page) await p.close().catch(() => {});
      }
      if (!api.page.url().startsWith(servers.appA)) throw new Error(`expected app A, got ${api.page.url()}`);
      await api.backOrClose();
      if (!api.page.url().includes("/hub")) throw new Error(`expected hub after A, got ${api.page.url()}`);
      await api.clickAndFollow(async () => {
        await api.page.getByRole("link", { name: "App B", exact: true }).click();
      });
      if (!api.page.url().startsWith(servers.appB)) throw new Error(`expected app B, got ${api.page.url()}`);
      await api.backOrClose();
      return api.page.url();
    });
    if (!result.includes("/hub")) throw new Error(`cross-origin flow ended on ${result}`);
    await context.close();
    console.log("cross-origin hub close/reopen: ok");
  }

  // 2) Hub stays open
  {
    const context = await browser.newContext();
    await withHelpers(await context.newPage(), async (api) => {
      await openHub(api, context, servers.hubOrigin);
      await api.clickAndFollow(async () => {
        await api.page.getByRole("link", { name: "App B", exact: true }).click();
      });
      await api.backOrClose();
      if (!api.page.url().includes("/hub")) throw new Error(`hub-open back failed: ${api.page.url()}`);
    });
    await context.close();
    console.log("hub stays open: ok");
  }

  // 3) Same-origin same-tab + blank sibling
  {
    const context = await browser.newContext();
    await context.newPage();
    await withHelpers(await context.newPage(), async (api) => {
      await api.page.goto(`${servers.hubOrigin}/hub`);
      await api.clickAndFollow(async () => {
        await api.page.goto(`${servers.hubOrigin}/local-app`);
      });
      await api.backOrClose();
      if (!api.page.url().includes("/hub")) throw new Error(`same-tab back failed: ${api.page.url()}`);
    });
    await context.close();
    console.log("same-tab + blank sibling: ok");
  }

  await browser.close();
  console.log("apps-tabs: ok");
} finally {
  servers.close();
}
