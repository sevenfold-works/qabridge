import fs from "node:fs";
import path from "node:path";
import { readField } from "./folder.js";
import { FILES } from "./paths.js";
import { catalogText } from "./screens.js";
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
    const parsed = JSON.parse(screenRaw);
    catalog = omitMediaNames(catalogText(parsed.screens || []), names);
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
    "Save the reply as copilot-reply.json in this folder. The reply is JSON:",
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
