import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { childEnv } from "./record.js";
import { DraftError, guideStore } from "./guide/store.js";
import { practiceWindow } from "./guide/practice.js";
import { siteWindow } from "./guide/site.js";
import { listRunValues, loadRunValues, saveRunValues } from "./dotenv.js";
import { ReviewError } from "./guide/review.js";
import { practiceRunner } from "./guide/runner.js";
import { createRecorder } from "./guide/recorder.js";
import { recordingTarget } from "./guide/record-target.js";
import { bankLabels } from "./guide/parabank.js";
import { FlowError, flowService } from "./guide/flow.js";

// Playwright serves these assets inside this window. No listening HTTP server.
const home = "http://qabridge.localhost/";
const assets = new Map(["index.html", "guide.css", "app.js", "suggest.js", "scenarios.js", "organizer.js", "portal.js", "visit.js", "review-pane.js", "run-pane.js", "record-pane.js", "record-target.js", "parabank.js", "live-review.js", "flow-pane.js"].map(name => [
  home + (name === "index.html" ? "" : name), new URL(`./guide/${name}`, import.meta.url),
]));

// Real sites block iframes, so Confirm uses a second Chromium window. Tile both when possible.
async function arrangeBeside(guide, site) {
  try {
    const { w, h } = await guide.evaluate(() => ({ w: screen.availWidth, h: screen.availHeight }));
    if (!w || !h || w < 900) return;
    const left = Math.max(420, Math.floor(w * 0.42));
    const right = w - left;
    for (const [tab, bounds] of [
      [guide, { left: 0, top: 0, width: left, height: h, windowState: "normal" }],
      [site, { left, top: 0, width: right, height: h, windowState: "normal" }],
    ]) {
      const session = await tab.context().newCDPSession(tab);
      const { windowId } = await session.send("Browser.getWindowForTarget");
      await session.send("Browser.setWindowBounds", { windowId, bounds });
      await session.detach().catch(() => {});
    }
  } catch {
    // Headless or OS window control unavailable — leave default placement.
  }
}

export async function launchGuide({ cwd = process.cwd(), headless = false, env = process.env } = {}) {
  loadRunValues(path.join(cwd, ".env"), env);
  const secrets = [];
  const refreshSecrets = () => {
    const values = Object.entries(env)
      .filter(([key, value]) => key.startsWith("QA_") && typeof value === "string" && value)
      .map(([, value]) => value);
    secrets.splice(0, secrets.length, ...values, env.AZURE_DEVOPS_READ_PAT, env.AZURE_DEVOPS_WRITE_PAT);
    secrets.splice(0, secrets.length, ...secrets.filter(Boolean));
  };
  refreshSecrets();
  const store = guideStore(cwd, secrets);
  const browser = await chromium.launch({ headless, env: childEnv(env) });
  const practice = practiceWindow(browser);
  const site = siteWindow(browser);
  const runner = practiceRunner(store, env);
  const recorder = createRecorder(browser);
  let guidePage;
  const flow = flowService({ browser, cwd, env, secrets, arrange: other => arrangeBeside(guidePage, other) });
  try {
    const context = await browser.newContext({ viewport: null, serviceWorkers: "block" });
    const page = await context.newPage();
    guidePage = page;
    await context.route("**/*", route => {
      const asset = assets.get(route.request().url());
      if (!asset) return route.abort();
      return route.fulfill({
        path: fileURLToPath(asset),
        headers: {
          "Content-Security-Policy": "default-src 'none'; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        },
      });
    });
    let recording;
    async function record(input) {
      const { action, id, revision } = input;
      if (action === "start") {
        const draft = store.open(id);
        if (recording || !revision || draft.revision !== revision) throw new DraftError("Save the current PBI before recording.");
        const target = recordingTarget(draft.text);
        if (!target) throw new DraftError("This PBI needs a supported recording site.");
        if (target === "parabank" && input.authorized !== true) throw new DraftError("Confirm authorization to record ParaBank first.");
        const useLabels = target === "parabank" && Boolean(input.labels);
        if (useLabels && JSON.stringify(input.labels) !== JSON.stringify(bankLabels(draft))) {
          throw new DraftError("The label list changed. Reopen the PBI to review it.");
        }
        store.recorded({ action: "discard" });
        recording = { id, revision, useLabels };
        try {
          const other = await recorder.start({ target, authorized: input.authorized, draft, useLabels,
            omitCorrections: input.omitCorrections === true });
          await arrangeBeside(page, other);
          await other.bringToFront();
          return { ...recorder.status(), target };
        } catch (error) {
          recording = undefined;
          await recorder.discard();
          if (target === "parabank") throw new DraftError("Could not open ParaBank. Check your connection and access to parabank.parasoft.com, then try again.");
          throw error;
        }
      }
      if (action === "discard") {
        await recorder.discard();
        recording = undefined;
        return store.recorded({ action });
      }
      if (recording) {
        if (id !== recording.id || revision !== recording.revision) throw new DraftError("This recording belongs to a different draft.");
        if (action === "stop") {
          const events = await recorder.stop();
          await recorder.discard();
          const { useLabels } = recording;
          recording = undefined;
          return store.recorded({ id, revision, action: "preview" }, events, useLabels);
        }
        if (action === "pause" || action === "resume") await recorder[action]();
        else if (action !== "status") throw new DraftError("Stop the recording before review.");
        return recorder.status();
      }
      return store.recorded(input);
    }
    await page.exposeBinding("guide", async ({ frame }, method, arg) => {
      if (frame !== page.mainFrame() || frame.url() !== home || !["list", "open", "save", "practice", "site", "review", "run", "record", "flow", "vars"].includes(method)) {
        return { error: "Reopen the guide to continue." };
      }
      try {
        if (method === "vars") {
          try {
            const pbi = /^\d{1,15}$/.test(String(arg?.pbi || "")) ? String(arg.pbi) : "";
            if (arg?.action === "save") {
              const entries = saveRunValues(path.join(cwd, ".env"), env, arg.entries, { keepOthers: Boolean(pbi) });
              refreshSecrets();
              return { value: { entries, pbi } };
            }
            return { value: { entries: listRunValues(env, pbi), pbi } };
          } catch (error) {
            throw new DraftError(error instanceof DraftError ? error.message : error.message || "Could not save run values.");
          }
        }
        if (method === "flow") return { value: await flow.command(arg) };
        if (method === "run") return { value: runner.command(arg) };
        if (method === "record") return { value: await record(arg) };
        if (method === "practice" || method === "site") {
          const value = await (method === "practice" ? practice : site)(arg);
          if (arg.action === "open") {
            const other = browser.contexts().find(c => c !== page.context())?.pages()[0];
            if (other && !other.isClosed()) await arrangeBeside(page, other);
            await page.bringToFront();
          }
          return { value };
        }
        return { value: store[method](arg) };
      } catch (error) {
        if (error instanceof ReviewError || error instanceof FlowError) return { error: error.message };
        if (method === "flow") return { error: "That step didn’t finish. Try again, or record again if the browser was closed." };
        if (method === "record" && !(error instanceof DraftError)) return { error: "Could not complete this recording. Discard it and try again." };
        if ((method === "practice" || method === "site") && !(error instanceof DraftError)) {
          return { error: "Couldn’t read the browser window. Check the page or reopen it." };
        }
        return { error: error instanceof DraftError ? error.message : "Cannot access the PBI folder. Check your local files and try again." };
      }
    });
    page.on("framenavigated", frame => {
      if (frame === page.mainFrame()) {
        runner.stop();
        if (recording) record({ action: "discard" }).catch(() => {});
      }
    });
    page.once("close", () => {
      runner.stop();
      browser.close().catch(() => {});
    });
    await page.goto(home);
    return page;
  } catch (error) {
    await browser.close();
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  launchGuide().then(() => {
    console.log("QABridge is open. Close its window to finish.");
  }).catch(error => {
    console.error(/executable doesn't exist/i.test(error.message)
      ? "Install Chromium once with npx playwright install chromium, then run npm start."
      : "QABridge could not start. Check that Chromium can open on this computer.");
    process.exitCode = 1;
  });
}
