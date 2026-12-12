import fs from "node:fs";
import path from "node:path";
import { readField } from "./folder.js";
import { FILES } from "./paths.js";
import { catalogText, parseScreens } from "./screens.js";
import { omitMediaNames, scrubScript } from "./scrub.js";

const KNOWN = new Set([
  "description.txt",
  "description.html",
  "acceptance-criteria.txt",
  "acceptance-criteria.html",
  FILES.clicks,
  FILES.screens,
  FILES.handoff,
  FILES.reply,
  FILES.caseFile,
  FILES.note,
  FILES.result,
  FILES.push,
]);

export function extraNotes(folder) {
  return fs
    .readdirSync(folder)
    .filter((name) => name.endsWith(".txt") && !KNOWN.has(name))
    .map((name) => fs.readFileSync(path.join(folder, name), "utf8"))
    .join("\n")
    .trim();
}

export function writeHandoff(folder, secrets = []) {
  const description = readField(folder, "description") || "";
  const acceptance = readField(folder, "acceptance-criteria") || "";
  const names = fs.readdirSync(folder);
  const screenFile = path.join(folder, FILES.screens);
  const screenRaw = fs.existsSync(screenFile) ? fs.readFileSync(screenFile, "utf8") : "";
  let catalog = "";
  if (screenRaw.trim()) {
    catalog = omitMediaNames(catalogText(parseScreens(screenRaw).screens), names);
    for (const secret of secrets.filter((item) => item && item.length >= 4)) {
      catalog = catalog.split(secret).join("***");
    }
  }
  const clickFile = path.join(folder, FILES.clicks);
  const script = !catalog && fs.existsSync(clickFile)
    ? omitMediaNames(scrubScript(fs.readFileSync(clickFile, "utf8"), secrets), names)
    : "";
  const notes = extraNotes(folder);
  const parts = [
    "# Copilot handoff",
    "",
    "Use only this file. Do not attach a trace, a video, or a snapshot.",
    "",
    "## Description",
    "",
    description,
    "",
    "## Acceptance criteria",
    "",
    acceptance,
  ];
  if (notes) {
    parts.push("", "## Extra notes", "", notes);
  }
  if (catalog) {
    parts.push(
      "",
      "## Screens and controls",
      "",
      "This list identifies locators. It is not a test script. Use a locator only when it appears here.",
      "",
      catalog,
      "",
      "## How to write steps",
      "",
      "Write one action per string, in order. The test opens the first address automatically.",
      "Use the exact control name and copy its [id] when listed. Without an id, use a unique name and role.",
      "These examples show the format only. Do not use their names, ids or values unless supplied above:",
      '- "Click the Add Scenario button [add-scenario]."',
      '- "Click the Reports link."',
      '- "Enter North in Region [region]."',
      '- "Choose Standard [plan]." (a native dropdown with an id)',
      "Split menu paths and tasks like 'add and save' into separate clicks and entries.",
      "Use only supplied test values. Never invent a control, a value, or a result. Put missing information in gaps.",
      "Copy expected results from the PBI exactly. Use person only for a written answer from the tester.",
      "",
    );
  } else if (script.trim()) {
    parts.push(
      "",
      "## Click script",
      "",
      "```js",
      script.trim(),
      "```",
      "",
    );
  }
  parts.push(
    "Return only one JSON object for copilot-reply.json. No Markdown fences or explanation. Use this shape:",
    "",
    "```json",
    JSON.stringify(
      {
        title: "",
        preconditions: "",
        steps: [],
        expectedResults: [{ text: "", source: "pbi" }],
        checks: [{ text: "", source: "pbi" }],
        gaps: [],
      },
      null,
      2,
    ),
    "```",
    "",
    "source is pbi or person. An expected result labeled pbi must be a sentence from the description or acceptance criteria above.",
    "",
  );
  const file = path.join(folder, FILES.handoff);
  fs.writeFileSync(file, parts.join("\n"));
  return file;
}
