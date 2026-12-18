import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { loginEnvForPbi } from "./dotenv.js";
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

export async function saveRun(folder, { spawn, env = process.env, log, stdout, screenshot = false, headed = false }) {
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
  const stepsFile = path.join(folder, "steps.json");
  const stepsText = fs.existsSync(stepsFile) ? fs.readFileSync(stepsFile, "utf8") : "";
  const login = /\bprocess\.env\.QA_(USER_ID|PASSWORD)(?:_\d{1,15})?\b/.test(source)
    || /"env"\s*:\s*"QA_(USER_ID|PASSWORD)(?:_\d{1,15})?"/.test(stepsText);
  const scoped = loginEnvForPbi(env, pbiId(folder));
  if (login && screenshot) {
    log("Screenshots are disabled for tests that use sign-in credentials. Run without --screenshot.");
    return { ok: false, reason: "login-screenshot" };
  }
  if (login && (!scoped.QA_USER_ID?.trim() || !scoped.QA_PASSWORD)) {
    log("Set QA_USER_ID and QA_PASSWORD before running this test. No result recorded.");
    return { ok: false, reason: "missing-login" };
  }
  const statements = source.split(/\r?\n/).filter((line) => /^\s*await\s/.test(line));
  const onlyOpens = stepsText
    ? /"op"\s*:\s*"open"/.test(stepsText) && !/"op"\s*:\s*"(?!open")/.test(stepsText)
    : statements.length && statements.every((line) => /^\s*await page\.goto\(/.test(line));
  if (onlyOpens) {
    log("This test only opens a page. No run recorded. Use --check and review the reply before rebuilding.");
    return { ok: false, reason: "navigation-only" };
  }
  let specToRun = spec;
  let shotDir = "";
  if (screenshot) {
    const runDir = path.join(folder, "runs", runStamp());
    fs.mkdirSync(runDir, { recursive: true });
    fs.writeFileSync(path.join(runDir, "run.spec.ts"), instrumentSpec(source, runDir));
    specToRun = path.join(runDir, "run.spec.ts");
    shotDir = runDir;
    log(`Screenshots: runs/${path.basename(runDir)}`);
  }
  let cli = "";
  try {
    cli = require.resolve("@playwright/test/cli");
  } catch {
    log("Playwright is not installed. Run npm install in this project.");
    return { ok: false, reason: "missing-playwright" };
  }
  const runnerEnv = childEnv(scoped, login);
  runnerEnv.QABRIDGE_DRIVER = pathToFileURL(path.join(path.dirname(fileURLToPath(import.meta.url)), "drive.js")).href;
  if (shotDir) runnerEnv.QABRIDGE_SHOTS = shotDir;
  if (login) delete runnerEnv.DEBUG;
  const options = login
    ? ["--trace=off", "--reporter=dot", "--output", path.resolve(folder, "runs", runStamp())]
    : [];
  if (headed) options.unshift("--headed");
  if (login) {
    log(headed
      ? "Running the sign-in test in a visible browser. No step text is printed. Wait for pass or fail."
      : "Running the sign-in test. No step text is printed (credentials stay hidden). This can take up to 2 minutes.");
  }
  const child = spawn(process.execPath, [cli, "test", ...options, specFilter(path.resolve(specToRun))], {
    cwd: folder,
    env: runnerEnv,
    stdio: login ? "ignore" : ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  if (stdout && !login) {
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
