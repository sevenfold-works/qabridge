#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { spawn } from "node:child_process";
import { stdin, stdout } from "node:process";
import { pathToFileURL } from "node:url";
import { pullWorkItem, pushResult } from "./ado.js";
import { buildCase, ReplyError } from "./case.js";
import { checkFolder, reportGeneration } from "./check.js";
import { loginSecrets } from "./credentials.js";
import { loadRunValues } from "./dotenv.js";
import { inspect } from "./folder.js";
import { writeHandoff } from "./handoff.js";
import { backChoices, menuText, parseMenuAnswer, rewind } from "./menu.js";
import { parsePbiNumber, pbiPath } from "./paths.js";
import { record } from "./record.js";
import { saveRun } from "./run.js";
import { ScreenError } from "./screens.js";

function parseArgs(args) {
  const positionals = [];
  let pull = null;
  let push = null;
  let menu = false;
  let screenshot = false;
  let headed = false;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === "--menu") {
      menu = true;
    } else if (args[i] === "--screenshot") {
      screenshot = true;
    } else if (args[i] === "--headed") {
      headed = true;
    } else if (args[i] === "--pull") {
      pull = { org: args[i + 1], project: args[i + 2], id: args[i + 3] };
      i += 3;
    } else if (args[i] === "--push") {
      push = {
        org: args[i + 1],
        project: args[i + 2],
        planId: args[i + 3],
        suiteId: args[i + 4],
      };
      i += 4;
    } else {
      positionals.push(args[i]);
    }
  }
  return { number: positionals[0], pull, push, menu, screenshot, headed };
}

function askLine() {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  return rl.question("").finally(() => rl.close());
}

function secrets(env) {
  return [env.AZURE_DEVOPS_READ_PAT, env.AZURE_DEVOPS_WRITE_PAT, ...loginSecrets(env)].filter(Boolean);
}

export async function main(argv, io = {}) {
  const log = io.log || ((line) => console.log(line));
  const env = io.env || process.env;
  loadRunValues(path.join(io.cwd || process.cwd(), ".env"), env);
  const fetchImpl = io.fetch || globalThis.fetch;
  const spawnImpl = io.spawn || spawn;
  const stdout = io.stdout || process.stdout;
  const args = argv.slice(2);
  if (args.includes("--check")) {
    const number = args.find((arg) => parsePbiNumber(arg));
    if (!number || args.length !== 2) {
      log("Usage: qabridge <pbi-number> --check (use this option alone)");
      return 1;
    }
    return checkFolder(pbiPath(number, io.cwd), log);
  }
  const { number, pull, push, menu, screenshot, headed } = parseArgs(args);
  const pbiNumber = parsePbiNumber(number);
  if (!pbiNumber) {
    log("Usage: qabridge <pbi-number>");
    return 1;
  }
  const folder = pbiPath(pbiNumber, io.cwd);
  fs.mkdirSync(folder, { recursive: true });

  if (pull) {
    if (!pull.org || !pull.project) {
      log("Usage: qabridge <pbi-number> --pull <org> <project>");
      return 1;
    }
    const result = await pullWorkItem({
      destination: folder,
      org: pull.org,
      project: pull.project,
      id: pbiNumber,
      env,
      fetch: fetchImpl,
      log,
    });
    return result.ok ? 0 : 1;
  }

  if (push) {
    const result = await pushResult({
      folder,
      org: push.org,
      project: push.project,
      planId: push.planId,
      suiteId: push.suiteId,
      env,
      fetch: fetchImpl,
      log,
    });
    return result.ok ? 0 : 1;
  }

  let step = inspect(folder);
  if (menu && !pull && !push) {
    const choices = backChoices(step.action);
    log(menuText(step, choices));
    const ask = io.ask || askLine;
    const answer = parseMenuAnswer(await ask(""), choices.length);
    if (answer.kind === "invalid") {
      log("Press Enter for the next step, or type a number from the menu.");
      return 1;
    }
    if (answer.kind === "back") {
      rewind(folder, choices[answer.index].id);
      log("Went back. The later files were removed.");
      step = inspect(folder);
      log(step.message);
    }
  } else {
    log(step.message);
  }
  return perform(folder, step, { log, env, spawnImpl, stdout, collect: io.collect, screenshot, headed });
}

async function perform(folder, step, { log, env, spawnImpl, stdout, collect, screenshot, headed }) {
  if (step.action === "stop") return 1;
  if (step.action === "complete" && screenshot) {
    log("Running again to save screenshots.");
    const result = await saveRun(folder, { spawn: spawnImpl, env, log, stdout, screenshot: true });
    return result.ok ? 0 : 1;
  }
  if (step.action === "save-reply" || step.action === "complete") return 0;
  if (step.action === "record") {
    const result = await record(folder, { collect, env, log });
    return result.ok ? 0 : 1;
  }
  if (step.action === "write-handoff" || step.action === "build") {
    try {
      if (step.action === "write-handoff") {
        writeHandoff(folder, secrets(env));
        log("Handoff written. Save the Copilot reply as copilot-reply.json, then run the command again.");
        return 0;
      }
      const result = buildCase(folder, secrets(env));
      reportGeneration(result.summary, log);
      log(result.wroteTest ? "Case and test written." : `Case written. No test. ${result.problem} See Gaps in case.md.`);
      if (result.wroteTest) log("Power Automate Desktop flow written. Paste each subflow first, then paste Main. Fill ExcelFilePath, ResultSheet, DataTable, SqlConnectionString, UserID, and Password before the first run.");
      return result.wroteTest ? 0 : 1;
    } catch (error) {
      if (error instanceof ReplyError || error instanceof ScreenError) {
        log(error.message);
        return 1;
      }
      throw error;
    }
  }
  if (step.action === "run") {
    const result = await saveRun(folder, { spawn: spawnImpl, env, log, stdout, screenshot, headed });
    return result.ok ? 0 : 1;
  }
  return 1;
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (entry === import.meta.url) {
  main(process.argv).then((code) => process.exit(code));
}
