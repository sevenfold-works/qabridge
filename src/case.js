import fs from "node:fs";
import path from "node:path";
import { loginSetup, loginClickLine, mentionsLogin, redact } from "./credentials.js";
import { BLOCKED, INCOMPLETE, readPbi } from "./folder.js";
import { csvFileName, FILES, pbiId, robinFileName, specFileName } from "./paths.js";
import { writePadFlow } from "./pad.js";
import { parseScreens } from "./screens.js";
import { actionsFromWalk } from "./script.js";
import { scrubScript } from "./scrub.js";
import { testCaseCsv } from "./testcase-csv.js";

export class ReplyError extends Error {
  constructor(message = "Save copilot-reply.json as one UTF-8 JSON object without Markdown fences or other text.") {
    super(message);
    this.name = "ReplyError";
  }
}

function asList(value) {
  return Array.isArray(value) ? value : [];
}

function normalize(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function keepItem(item, pbiText) {
  if (!item || typeof item.text !== "string" || normalize(item.text) === "") {
    return { keep: false, text: "" };
  }
  const text = normalize(item.text);
  if (item.source === "person") return { keep: true, text };
  if (item.source === "pbi" && normalize(pbiText).includes(text)) return { keep: true, text };
  return { keep: false, text };
}

function actionLines(script, secrets) {
  return scrubScript(script, secrets)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("await page.") || line.startsWith("await page "));
}

// `given` is a reply already assembled from the tester's final step list.
// Menu steps need two small helpers. Sign-in scripts get theirs from loginSetup.
const menuHelpers = [
  "  async function hoverNav(name) {",
  "    await page.getByRole('link', { name, exact: true }).first().hover();",
  "    await page.waitForTimeout(600);",
  "  }",
  "  async function clickNavOrMenu(name) {",
  "    const item = page.getByRole('link', { name, exact: true });",
  "    await item.first().waitFor({ state: 'visible', timeout: 10000 });",
  "    const total = await item.count();",
  "    await (total > 1 ? item.nth(total - 1) : item.first()).click();",
  "  }",
  "",
];

export function prepareCase(folder, secrets = [], given = null) {
  const replyPath = path.join(folder, FILES.reply);
  let reply = given;
  if (!reply) {
    try {
      reply = JSON.parse(fs.readFileSync(replyPath, "utf8").trim());
    } catch {
      throw new ReplyError();
    }
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) throw new ReplyError();

  const { text: pbiText } = readPbi(folder);
  const id = pbiId(folder);
  const dropped = [];
  const expected = [];
  const placed = [];
  // Expected results that name a step, used to check a section on the page that step reached.
  const anchored = [];
  for (const item of asList(reply.expectedResults)) {
    const result = keepItem(item, pbiText);
    if (result.keep) {
      expected.push(result.text);
      placed.push({ text: result.text, step: item.step });
      if (Number.isInteger(item.step)) anchored.push({ text: result.text, step: item.step });
    }
    else if (result.text) dropped.push("Dropped an expected result that did not come from the PBI text or the person.");
  }
  const checks = [];
  for (const item of asList(reply.checks)) {
    const result = keepItem(item, pbiText);
    if (result.keep) checks.push(result.text);
    else if (result.text) dropped.push("Dropped a check that did not come from the PBI text or the person.");
  }
  // Pages the tester saw while recording. A ticked heading is the tester's own expected result.
  const seen = asList(reply.seen)
    .filter((item) => item && Number.isInteger(item.step) && item.step > 0 && typeof item.heading === "string" && normalize(item.heading))
    .map((item) => ({ step: item.step, text: typeof item.text === "string" ? normalize(item.text).slice(0, 300) : "", heading: normalize(item.heading).slice(0, 80), url: typeof item.url === "string" ? item.url : "", newTab: item.newTab === true, checked: item.checked === true && item.newTab !== true }));
  const approved = seen.filter((item) => item.checked);
  const after = (item) => (item.text ? `“${item.text.replace(/\.$/, "")}”` : `step ${item.step}`);
  const extra = approved.map((item) => `After ${after(item)}, the page shows the heading ${item.heading}. (Seen when recorded and approved by the tester.)`);
  for (const item of approved) placed.push({ text: extra[approved.indexOf(item)], step: item.step });
  const gaps = [...asList(reply.gaps).map((gap) => normalize(gap)).filter(Boolean), ...dropped];
  if (expected.length === 0 && extra.length === 0) gaps.unshift(BLOCKED);
  const screenFile = path.join(folder, FILES.screens);
  const clickFile = path.join(folder, FILES.clicks);
  const rawScreens = fs.existsSync(screenFile) ? fs.readFileSync(screenFile, "utf8").trim() : "";
  if (rawScreens && (!Array.isArray(reply.steps) || reply.steps.some((step) => typeof step !== "string" || !step.trim()))) {
    throw new ReplyError("In copilot-reply.json, steps must be a list of non-empty strings. Use [] for a page check with no actions.");
  }
  const steps = asList(reply.steps).map((step) => normalize(step)).filter(Boolean);
  const login = mentionsLogin(pbiText) || steps.some((step) => mentionsLogin(step));
  let actions = [];
  let sections = null;
  let summary = null;
  let reason = "";
  let plays = null;
  if (rawScreens) {
    const screens = parseScreens(rawScreens);
    const built = actionsFromWalk({ steps, screens, expected, checks, seen: approved, landings: asList(reply.landings), anchored });
    actions = built.lines;
    sections = built.sections;
    plays = built.plays;
    summary = {
      screens: screens.screens.length,
      controls: screens.screens.reduce((count, page) => count + page.controls.length, 0),
      steps: steps.length, expected: expected.length, actions: built.actions,
      assertions: built.assertions, issues: built.issues,
    };
    gaps.push(...built.gaps);
    if (login && !built.hasLogin) reason = "Use both ${QA_USER_ID} and ${QA_PASSWORD} in separate Enter steps for the sign-in fields.";
    else if (!built.hasStart) reason = "Collect a starting web address in screens.json.";
    else if (built.issues.length) reason = "Correct the unresolved steps using the controls in handoff.md.";
    else if (!built.assertions) reason = "No automated check matched. In Review, tick a heading seen when recorded under a step, or add an expected page address or a named heading to the PBI.";
  } else if (login) {
    reason = "Collect sign-in controls in screens.json before using login placeholders.";
  } else {
    const rawClicks = fs.existsSync(clickFile) ? fs.readFileSync(clickFile, "utf8") : "";
    actions = actionLines(rawClicks, secrets);
    if (!actions.some((line) => !line.startsWith("await page.goto("))) reason = "Collect controls. Opening a page alone is not a test.";
  }
  if (reason) gaps.push(`${INCOMPLETE}. ${reason}`);
  if (!expected.length && !extra.length) reason = "No expected result survived. Use the exact PBI sentence or a written answer from the tester.";
  const title = normalize(reply.title) || `PBI ${id}`;
  const lines = [
    `# ${title}`,
    "",
    `PBI: ${id}`,
    "",
    "## Preconditions",
    "",
    normalize(reply.preconditions) || "None stated.",
    "",
    "## Steps",
    "",
    ...(steps.length ? steps.map((step, index) => `${index + 1}. ${step}`) : ["None stated."]),
    "",
    "## Expected results",
    "",
    ...(expected.length || extra.length ? [...expected, ...extra].map((item) => `- ${item}`) : ["None kept."]),
    "",
    ...(seen.some((item) => !item.checked) ? [
      "## Seen when recorded (not checked)",
      "",
      ...seen.filter((item) => !item.checked).map((item) => `- After ${after(item)}, the page showed the heading ${item.heading}.${item.newTab ? " It opened in a new tab." : ""}`),
      "",
    ] : []),
    "## Checks",
    "",
    ...(checks.length ? checks.map((item) => `- ${item}`) : ["None kept."]),
    "",
    "## Gaps",
    "",
    ...(gaps.length ? gaps.map((item) => `- ${item}`) : ["None."]),
    "",
  ];
  const caseText = redact(lines.join("\n"), secrets);
  const csvText = redact(testCaseCsv({ title, preconditions: normalize(reply.preconditions), steps, expected: placed }), secrets);
  if (reason) return { caseText, csvText, summary, problem: reason, reason: expected.length ? "no-actions" : "no-expected" };
  if (Array.isArray(plays)) {
    const testText = [
      "import path from 'node:path';",
      "import { test } from '@playwright/test';",
      "",
      "// The steps live in steps.json. This file only runs them.",
      `test('PBI ${id}', async ({ page }, testInfo) => {`,
      "  const driver = process.env.QABRIDGE_DRIVER;",
      "  if (!driver) throw new Error('Run this test from QABridge so it can find the step driver.');",
      "  const { drive } = await import(driver);",
      "  await drive(page, path.join(path.dirname(testInfo.file), 'steps.json'));",
      "});",
      "",
    ].join("\n");
    return { caseText, csvText, testText, summary, plays, driverSteps: steps };
  }
  const importLine = actions.some((line) => line.includes("expect("))
    ? "import { test, expect } from '@playwright/test';"
    : "import { test } from '@playwright/test';";
  const statementLines = sections?.length
    ? sections.flatMap((section, index) => [
        ...(index > 0 ? [""] : []),
        ...section.comments.map((item) => `  // Expected: ${item}`),
        ...section.lines.map((line) => `  ${line}`),
        ...(section.ns || []).filter((n) => Number.isInteger(n) && n > 0 && n < 1000).map((n) => `  noteStep(${n});`),
      ])
    : [
        ...(actions.length ? actions.map((line) => `  ${line}`) : ["  // No click actions were left after scrubbing."]),
        ...[...expected, ...checks].map((item) => `  // Expected: ${item}`),
      ];
  const progress = statementLines.some((line) => line.includes("noteStep("));
  const noteStep = [
    "  function noteStep(n) {",
    "    const file = process.env.QABRIDGE_PROGRESS;",
    "    if (!file) return;",
    "    try { fs.appendFileSync(file, String(n) + '\\n'); } catch { /* the step list is optional */ }",
    "  }",
  ];
  const body = [
    importLine,
    ...(progress ? ["import fs from 'node:fs';"] : []),
    "",
    ...(login ? ["test.use({ trace: 'off', screenshot: 'off', video: 'off' });", ""] : []),
    login ? `test('PBI ${id}', async ({ page: startPage }) => {` : `test('PBI ${id}', async ({ page }) => {`,
    ...(progress ? noteStep : []),
    ...(login ? [
      ...loginSetup,
      "  try {",
      ...statementLines.flatMap((line) => {
        if (!line) return [""];
        const action = loginClickLine(line);
        if (/^\s*\/\//.test(action) || !/^\s*await\s/.test(action)) return [`  ${action}`];
        const marker = action.replace(/^\s*await\s+/, "").replace(/[`'"]/g, "").slice(0, 90);
        return [`  currentStep = ${JSON.stringify(marker)};`, `  ${action}`];
      }),
      "  } catch {",
      // Playwright's original error can include a fill value or page content.
      "    throw new Error(`Test failed near: ${currentStep}. Sign-in details are hidden.`);",
      "  }",
    ] : [...(statementLines.some((line) => /\b(?:hoverNav|clickNavOrMenu)\(/.test(line)) ? menuHelpers : []), ...statementLines]),
    "});", "",
  ];
  const testText = body.join("\n");
  if (redact(testText, secrets) !== testText) {
    throw new ReplyError("Refusing to write a test containing a configured secret. Use login placeholders.");
  }
  return { caseText, csvText, testText, summary };
}

export function buildCase(folder, secrets = [], given = null) {
  const prepared = prepareCase(folder, secrets, given);
  const { caseText, csvText, testText, summary, reason, problem, plays, driverSteps } = prepared;
  fs.writeFileSync(path.join(folder, FILES.caseFile), caseText);
  fs.writeFileSync(path.join(folder, csvFileName(folder)), csvText);
  const spec = path.join(folder, specFileName(folder));
  if (!testText) {
    if (fs.existsSync(spec)) fs.unlinkSync(spec);
    fs.rmSync(path.join(folder, robinFileName(folder)), { force: true });
    return { wroteTest: false, reason, problem, summary, spec: null };
  }
  fs.writeFileSync(spec, testText);
  if (Array.isArray(plays) && Array.isArray(driverSteps)) {
    const steps = driverSteps.map((text, index) => ({
      n: index + 1,
      text,
      keep: true,
      do: plays.filter(op => op.n === index + 1).map(({ n, ...op }) => op),
    }));
    const after = plays.filter(op => !op.n).map(({ n, ...op }) => op);
    fs.writeFileSync(path.join(folder, "steps.json"), `${JSON.stringify({ steps, ...(after.length ? { after } : {}) }, null, 2)}\n`);
  }
  writePadFlow(folder, secrets);
  return { wroteTest: true, spec, summary, plays };
}
