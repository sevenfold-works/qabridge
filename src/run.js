import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { FILES, pbiId, specFileName } from "./paths.js";
import { childEnv } from "./record.js";
import { instrumentSpec, runStamp } from "./screenshot.js";

const require = createRequire(import.meta.url);

export const RESULT_LINE = "A test was run for this PBI. This does not prove the business rule.";

// Playwright treats each file argument as a regex, even when passed directly to Node.
export function specFilter(file) {
  return `^${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`;
}

function waitForClose(child) {
  return new Promise((resolve) => {
    child.on("exit", (code, signal) => resolve({ code, signal }));
    child.on("error", () => resolve({ code: null, signal: null }));
  });
}

export async function saveRun(folder, { spawn, env, log, stdout, screenshot = false }) {
  const spec = path.join(folder, specFileName(folder));
  const resultPath = path.join(folder, FILES.result);
  if (!fs.existsSync(spec)) {
    log("No generated test. Nothing was recorded as a result.");
    return { ok: false, reason: "missing" };
  }
  if (fs.existsSync(resultPath) && !screenshot) {
    log("Folder is complete.");
    return { ok: true, reason: "exists" };
  }
  const source = fs.readFileSync(spec, "utf8");
  const statements = source.split(/\r?\n/).filter((line) => /^\s*await\s/.test(line));
  if (statements.length && statements.every((line) => /^\s*await page\.goto\(/.test(line))) {
    log("This test only opens a page. No run recorded. Use --check and review the reply before rebuilding.");
    return { ok: false, reason: "navigation-only" };
  }
  let specToRun = spec;
  if (screenshot) {
    const runDir = path.join(folder, "runs", runStamp());
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(path.join(runDir, "run.spec.ts"), instrumentSpec(source, runDir));
    specToRun = path.join(runDir, "run.spec.ts");
    log(`Screenshots: runs/${path.basename(runDir)}`);
  }
  let cli = "";
  try {
    cli = require.resolve("@playwright/test/cli");
  } catch {
    log("Playwright is not installed. Run npm install in this project.");
    return { ok: false, reason: "missing-playwright" };
  }
  const child = spawn(process.execPath, [cli, "test", specFilter(path.resolve(specToRun))], {
    cwd: folder,
    env: childEnv(env),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  if (stdout) {
    child.stdout?.on("data", (chunk) => stdout.write(chunk));
    child.stderr?.on("data", (chunk) => stdout.write(chunk));
  }
  const { code } = await waitForClose(child);
  if (code !== 0 && code !== 1) {
    log("The test runner did not finish with pass or fail.");
    return { ok: false, reason: "unfinished" };
  }
  const outcome = code === 0 ? "passed" : "failed";
  const text = [`PBI: ${pbiId(folder)}`, `Result: ${outcome}`, RESULT_LINE, ""].join("\n");
  fs.writeFileSync(resultPath, text);
  log(text.trim());
  return { ok: true, outcome };
}
