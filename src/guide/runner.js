import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { expect } from "@playwright/test";
import { loginEnvForPbi } from "../dotenv.js";
import { pbiId } from "../paths.js";
import { childEnv } from "../record.js";
import { DraftError } from "./store.js";
import { installPracticePortal, observe } from "./practice.js";
import { observeSite } from "./site.js";

async function perform(page, { type, value, role, fill }, env) {
  const options = { timeout: 1800 };
  switch (type) {
    case "open": return page.goto(value, { waitUntil: "domcontentloaded" });
    case "back": return page.goBack({ waitUntil: "domcontentloaded" });
    case "forward": return page.goForward({ waitUntil: "domcontentloaded" });
    case "option": return expect(page.getByRole("list", { name: "Report options" }).getByText(value, { exact: true })).toBeVisible(options);
    case "optionCount": return expect(page.getByRole("list", { name: "Report options" }).getByRole("listitem")).toHaveCount(value, options);
    case "click": return page.getByRole(role, { name: value, exact: true }).click();
    case "hover": {
      await page.getByRole(role, { name: value, exact: true }).first().hover();
      return delay(600);
    }
    case "menu": {
      const item = page.getByRole(role, { name: value, exact: true });
      await item.first().waitFor({ state: "visible", timeout: 10000 });
      const total = await item.count();
      await (total > 1 ? item.nth(total - 1) : item.first()).click();
      return page.waitForLoadState("domcontentloaded").catch(() => {});
    }
    case "fill": {
      const text = fill === "${QA_USER_ID}" ? env.QA_USER_ID : env.QA_PASSWORD;
      if (!text) throw new DraftError("Set QA_USER_ID and QA_PASSWORD before running sign-in steps.");
      return page.getByRole(role, { name: value, exact: true }).fill(text);
    }
    case "heading": return expect(page.getByRole("heading", { name: value, exact: true })).toBeVisible(options);
    case "url": return expect(page).toHaveURL(value, options);
    case "text": return expect(page.getByText(value).first()).toBeVisible(options);
    default: throw new DraftError("Unknown practice action.");
  }
}

function observation({ type, value }, page, passed) {
  if (!page) return "The page was unavailable.";
  if (type === "url") return page.url;
  if (type === "heading") return `Page heading: ${page.heading}`;
  if (type === "optionCount") return `Report options: ${page.summary}`;
  if (type === "text" || type === "option") return passed
    ? `“${value}” was visible on ${page.heading}.`
    : `“${value}” was not visible. ${page.heading}: ${page.summary}`;
  return passed ? `Reached ${page.heading}.` : `Could not complete this action on ${page.heading}.`;
}

export function createRun(cases, { selected, version, omitCorrections = false }) {
  if (!Array.isArray(selected) || !selected.length || new Set(selected).size !== selected.length ||
      !selected.every(i => Number.isInteger(i) && cases[i]?.automated > 0)) {
    throw new DraftError("Choose one or more scenarios with automated checks.");
  }
  return {
    id: randomUUID(), version, started: Date.now(), state: "running", selected, omitCorrections: omitCorrections === true,
    scenarios: cases.map(test => ({
      state: test.automated ? "not run" : "manual",
      steps: test.rows.map(row => ({ state: row.kind === "Manual" ? "manual" : "not run" })),
    })),
  };
}

function validResult(run, cases, version) {
  const states = ["passed", "failed", "manual", "not run", "stopped"];
  return run?.version === version && typeof run.id === "string" &&
    Number.isFinite(run.started) && Number.isFinite(run.finished) && ["passed", "failed", "stopped"].includes(run.state) &&
    Array.isArray(run.selected) && run.selected.length && run.selected.every(i => Number.isInteger(i) && cases[i]?.automated) &&
    Array.isArray(run.scenarios) && run.scenarios.length === cases.length &&
    run.scenarios.every((s, i) => states.includes(s?.state) && Array.isArray(s.steps) &&
      s.steps.length === cases[i].rows.length && s.steps.every(step => states.includes(step?.state)));
}

function history(folder, cases, version) {
  const runs = [];
  for (const file of fs.readdirSync(folder, { withFileTypes: true })) {
    if (!file.isFile() || !/^run-[\da-f-]+\.json$/.test(file.name)) continue;
    try {
      const run = JSON.parse(fs.readFileSync(path.join(folder, file.name), "utf8"));
      if (validResult(run, cases, version)) runs.push(run);
    } catch {
      // An incomplete file is not a test result. Keep other runs available.
    }
  }
  return runs.sort((a, b) => b.started - a.started);
}

// The guide sends only a selection. Rebuild the approved operations from disk for every run.
export function practiceRunner(store, env) {
  let job;
  async function execute(task, cases, folder) {
    const { run } = task;
    const stopped = () => run.state === "stopping";
    const snapshot = task.practice ? observe : observeSite;
    try {
      task.browser = await chromium.launch({ headless: true, env: childEnv(env) });
      const scoped = loginEnvForPbi(env, pbiId(folder));
      for (const [i, test] of cases.entries()) {
        if (stopped() || !run.selected.includes(i)) continue;
        const scenario = run.scenarios[i];
        scenario.state = "running";
        run.current = [i, 0];
        task.page = null;
        const context = await task.browser.newContext({ serviceWorkers: "block" });
        try {
          if (task.practice) await installPracticePortal(context, { omitCorrections: run.omitCorrections });
          const page = await context.newPage();
          page.setDefaultTimeout(task.practice ? 3000 : 15000);
          for (const [j, row] of test.rows.entries()) {
            if (!row.operation) continue;
            run.current = [i, j];
            // Leave each step visible briefly. Pause only between browser operations.
            await delay(300);
            if (run.state === "paused") await new Promise(resolve => { task.resume = resolve; });
            if (stopped()) break;
            const step = scenario.steps[j];
            step.state = "running";
            try {
              await perform(page, row.operation, scoped);
              task.page = await snapshot(page);
              step.state = "passed";
              step.actual = observation(row.operation, task.page, true);
            } catch {
              if (stopped()) break;
              task.page = await snapshot(page).catch(() => null);
              step.state = scenario.state = "failed";
              step.actual = observation(row.operation, task.page, false);
              break;
            }
          }
          if (!stopped() && scenario.state === "running") scenario.state = "passed";
        } finally {
          await context.close().catch(() => {});
        }
      }
    } catch {
      if (!stopped()) run.error = "Chromium could not finish this run. Check the local browser installation and try again.";
    } finally {
      await task.browser?.close().catch(() => {});
      for (const scenario of run.scenarios) {
        if (scenario.state === "running") scenario.state = "stopped";
        for (const step of scenario.steps) if (step.state === "running") step.state = "stopped";
      }
      run.state = stopped() || run.error ? "stopped" : run.scenarios.some(s => s.state === "failed") ? "failed" : "passed";
      run.finished = Date.now();
      delete run.current;
      task.page = null;
      try {
        if (!fs.lstatSync(folder).isDirectory()) throw new Error();
        fs.writeFileSync(path.join(folder, `run-${run.id}.json`), JSON.stringify(run, null, 2), { flag: "wx", mode: 0o600 });
      } catch {
        run.error = "Could not save this run. These results are available only while this view is open.";
      }
    }
  }

  function stop() {
    if (!job || job.run.finished) return;
    job.run.state = "stopping";
    job.resume?.();
    job.browser?.close().catch(() => {});
    return job.done;
  }

  function command(input) {
    const { action, version } = input;
    if (action === "history" || action === "start") {
      const { cases, folder, practice } = store.approvedRun(input);
      if (action === "history") return history(folder, cases, version);
      if (job && !job.run.finished) throw new DraftError("A run is already active.");
      job = { run: createRun(cases, input), practice: practice !== false };
      job.done = execute(job, cases, folder);
    } else {
      if (!["pause", "resume", "stop", "poll"].includes(action)) throw new DraftError("Unknown run action.");
      if (!job || job.run.id !== input.runId || version !== job.run.version) {
        throw new DraftError("This run is no longer active. Reopen the run history.");
      }
      if (action === "pause" && job.run.state === "running") job.run.state = "paused";
      if (action === "resume" && job.run.state === "paused") {
        job.run.state = "running";
        job.resume?.();
        job.resume = null;
      }
      if (action === "stop") stop();
    }
    return { run: structuredClone(job.run), page: job.page };
  }
  return { command, stop };
}
