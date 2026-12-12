import fs from "node:fs";
import path from "node:path";
import { prepareCase, ReplyError } from "./case.js";
import { inspect } from "./folder.js";
import { FILES, specFileName } from "./paths.js";
import { ScreenError } from "./screens.js";

export function reportGeneration(summary, log) {
  if (!summary) return;
  const { screens, controls, steps, expected, actions, assertions, issues } = summary;
  const count = (n, label) => `${n} ${label}${n === 1 ? "" : "s"}`;
  log(`Visit: ${count(screens, "screen")}, ${count(controls, "control")}. Reply: ${count(steps, "step")}, ${count(expected, "expected result")} kept.`);
  log(`Generation: ${count(actions, "action")}, ${count(assertions, "automated check")}, ${count(issues.length, "unresolved step")}.`);
  for (const { number, message } of issues) log(`Step ${number}: ${message}`);
}

// Keep the diagnostic local: never log file contents, generated lines, paths or raw exceptions.
export function checkFolder(folder, log) {
  log(`Node ${process.version} on ${process.platform}. Checking files only. No test will run.`);
  try {
    const step = inspect(folder);
    if (step.action === "stop") {
      log(step.message);
      return 1;
    }
    if (step.action === "complete") log("Found result.txt. A normal run would stop without rebuilding.");
    const exists = (name) => fs.existsSync(path.join(folder, name));
    if (!exists(FILES.screens) && !exists(FILES.clicks)) {
      log("No visit found. Collect controls first.");
      return 1;
    }
    const hasHandoff = exists(FILES.handoff);
    if (!hasHandoff) log("Missing handoff.md. Generate it before asking Copilot for a reply.");
    if (!exists(FILES.reply)) {
      log("Missing copilot-reply.json. Check the filename and make sure it does not end in .txt.");
      return 1;
    }
    const { testText, summary, problem } = prepareCase(folder);
    reportGeneration(summary, log);
    if (!testText) {
      log(`Cannot generate a test: ${problem}`);
      return 1;
    }
    const spec = specFileName(folder);
    if (!exists(spec) && step.action === "complete") {
      log("The inputs can generate a test, but the saved test is missing. Review the earlier result before using --menu to rebuild.");
      return 1;
    } else if (!exists(spec)) {
      log("The inputs can generate a test. No test is saved yet.");
    } else {
      const saved = fs.readFileSync(path.join(folder, spec), "utf8").replace(/\r\n/g, "\n");
      if (saved.trim() !== testText.trim()) {
        log("Saved test differs from a fresh build. Review local changes before using --menu to rebuild.");
        return 1;
      }
      log("Saved test matches a fresh build.");
    }
    return hasHandoff ? 0 : 1;
  } catch (error) {
    log(error instanceof ReplyError || error instanceof ScreenError ? error.message :
      "Could not read the PBI files. Check that the files are available locally and readable.");
    return 1;
  }
}
