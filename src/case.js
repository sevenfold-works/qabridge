import fs from "node:fs";
import path from "node:path";
import { BLOCKED, readField } from "./folder.js";
import { FILES, pbiId, specFileName } from "./paths.js";
import { actionsFromWalk } from "./script.js";
import { scrubScript } from "./scrub.js";

export class ReplyError extends Error {
  constructor() {
    super("The reply is not the expected JSON.");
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

export function buildCase(folder, secrets = []) {
  const replyPath = path.join(folder, FILES.reply);
  let reply;
  try {
    reply = JSON.parse(fs.readFileSync(replyPath, "utf8"));
  } catch {
    throw new ReplyError();
  }
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) throw new ReplyError();

  const description = readField(folder, "description") || "";
  const acceptance = readField(folder, "acceptance-criteria") || "";
  const pbiText = `${description}\n${acceptance}`;
  const id = pbiId(folder);
  const dropped = [];
  const expected = [];
  for (const item of asList(reply.expectedResults)) {
    const result = keepItem(item, pbiText);
    if (result.keep) expected.push(result.text);
    else if (result.text) dropped.push("Dropped an expected result that did not come from the PBI text or the person.");
  }
  const checks = [];
  for (const item of asList(reply.checks)) {
    const result = keepItem(item, pbiText);
    if (result.keep) checks.push(result.text);
    else if (result.text) dropped.push("Dropped a check that did not come from the PBI text or the person.");
  }
  const gaps = [...asList(reply.gaps).map((gap) => normalize(gap)).filter(Boolean), ...dropped];
  if (expected.length === 0) gaps.unshift(BLOCKED);
  const steps = asList(reply.steps).map((step) => normalize(step)).filter(Boolean);
  const screenFile = path.join(folder, FILES.screens);
  const clickFile = path.join(folder, FILES.clicks);
  const hasScreens = fs.existsSync(screenFile) && fs.readFileSync(screenFile, "utf8").trim() !== "";
  let actions = [];
  let sections = null;
  let fromWalk = false;
  if (hasScreens) {
    const built = actionsFromWalk({
      steps,
      screens: JSON.parse(fs.readFileSync(screenFile, "utf8")),
      expected,
      checks,
    });
    actions = built.lines;
    sections = built.sections;
    fromWalk = true;
    gaps.push(...built.gaps);
  }
  if (!fromWalk) {
    const rawClicks = fs.existsSync(clickFile) ? fs.readFileSync(clickFile, "utf8") : "";
    actions = actionLines(rawClicks, secrets);
  }
  if (fromWalk && actions.length === 0) gaps.push("The locator walk is not a script.");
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
    ...(expected.length ? expected.map((item) => `- ${item}`) : ["None kept."]),
    "",
    "## Checks",
    "",
    ...(checks.length ? checks.map((item) => `- ${item}`) : ["None kept."]),
    "",
    "## Gaps",
    "",
    ...(gaps.length ? gaps.map((item) => `- ${item}`) : ["None."]),
    "",
  ];
  fs.writeFileSync(path.join(folder, FILES.caseFile), lines.join("\n"));

  const spec = path.join(folder, specFileName(folder));
  if (expected.length === 0 || actions.length === 0) {
    if (fs.existsSync(spec)) fs.unlinkSync(spec);
    return { wroteTest: false, reason: expected.length === 0 ? "no-expected" : "no-actions", spec: null };
  }
  const importLine = actions.some((line) => line.includes("expect("))
    ? "import { test, expect } from '@playwright/test';"
    : "import { test } from '@playwright/test';";
  const statementLines = sections?.length
    ? sections.flatMap((section, index) => [
        ...(index > 0 ? [""] : []),
        ...section.comments.map((item) => `  // Expected: ${item}`),
        ...section.lines.map((line) => `  ${line}`),
      ])
    : [
        ...(actions.length ? actions.map((line) => `  ${line}`) : ["  // No click actions were left after scrubbing."]),
        ...[...expected, ...checks].map((item) => `  // Expected: ${item}`),
      ];
  const body = [importLine, "", `test('PBI ${id}', async ({ page }) => {`, ...statementLines, "});", ""];
  const testText = body.join("\n");
  for (const secret of secrets) {
    if (secret && secret.length >= 4 && testText.includes(secret)) {
      throw new Error("Refusing to write a test that contains a token.");
    }
  }
  fs.writeFileSync(spec, testText);
  return { wroteTest: true, spec };
}
