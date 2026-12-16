import fs from "node:fs";
import path from "node:path";
import { isBlank, stripHtml } from "./html.js";
import { FILES, fieldPaths, specFileName } from "./paths.js";

const BLOCKED = "Gap: no expected result survived";
export const INCOMPLETE = "Gap: test not generated";

export function readField(folder, base) {
  const { text, html } = fieldPaths(folder, base);
  if (fs.existsSync(text)) return stripHtml(fs.readFileSync(text, "utf8"));
  if (fs.existsSync(html)) return stripHtml(fs.readFileSync(html, "utf8"));
  return null;
}

export function readPbi(folder) {
  // Keep plain text intact, including line breaks and comparisons such as "x < 5".
  const combined = fileText(path.join(folder, FILES.pbi))?.trim() ?? null;
  const description = readField(folder, "description");
  const acceptance = readField(folder, "acceptance-criteria");
  const text = combined ?? [description, acceptance].join("\n");
  return { combined, description, acceptance, text };
}

export function missingFields(folder, input = readPbi(folder)) {
  const { combined, description, acceptance } = input;
  if (combined !== null) return combined ? [] : [FILES.pbi];
  const missing = [];
  if (description == null || isBlank(description)) missing.push("description");
  if (acceptance == null || isBlank(acceptance)) missing.push("acceptance criteria");
  return missing;
}

function fileText(file) {
  if (!fs.existsSync(file)) return null;
  return fs.readFileSync(file, "utf8");
}

function nonEmpty(file) {
  const text = fileText(file);
  return text != null && text.trim() !== "";
}

export function inspect(folder) {
  const input = readPbi(folder);
  if (input.combined !== null && (input.description !== null || input.acceptance !== null)) {
    return {
      action: "stop",
      message: "Found two PBI formats. Keep either pbi.txt or the separate description and acceptance criteria here. Move the other files outside this folder.",
    };
  }
  const missing = missingFields(folder, input);
  if (missing.length > 0) {
    const names = missing.join(" and ");
    return {
      action: "stop",
      message: missing.length === 2
        ? "Paste the whole work item into pbi.txt, or provide a description and acceptance criteria in separate files."
        : `Missing: ${names}.`,
    };
  }

  if (nonEmpty(path.join(folder, FILES.result))) {
    return { action: "complete", message: "Folder is complete. Found result.txt. No new run. Use --check to compare the current inputs with the saved test." };
  }

  const screens = path.join(folder, FILES.screens);
  const clicks = path.join(folder, FILES.clicks);
  if (!nonEmpty(screens) && !nonEmpty(clicks)) {
    return { action: "record", message: "Next: collect controls on each screen." };
  }

  const handoff = path.join(folder, FILES.handoff);
  if (!fs.existsSync(handoff)) {
    return { action: "write-handoff", message: "Next: write the handoff." };
  }

  const reply = path.join(folder, FILES.reply);
  if (!fs.existsSync(reply)) {
    return {
      action: "save-reply",
      message:
        "Next: save the Copilot reply as copilot-reply.json in this folder, then run the command again.",
    };
  }

  const caseFile = path.join(folder, FILES.caseFile);
  const spec = path.join(folder, specFileName(folder));
  if (!fs.existsSync(caseFile)) {
    return { action: "build", message: "Next: build the case." };
  }

  if (!fs.existsSync(spec)) {
    const inputTime = Math.max(...[reply, screens, clicks, path.join(folder, FILES.pbi), ...Object.values(fieldPaths(folder, "description")),
      ...Object.values(fieldPaths(folder, "acceptance-criteria"))]
      .filter((file) => fs.existsSync(file)).map((file) => fs.statSync(file).mtimeMs));
    const caseTime = fs.statSync(caseFile).mtimeMs;
    const caseText = fs.readFileSync(caseFile, "utf8");
    const blocked = caseText.includes(BLOCKED);
    const locatorWalk = caseText.includes(INCOMPLETE) || caseText.includes("The locator walk is not a script.");
    if ((blocked || locatorWalk) && inputTime <= caseTime) {
      return {
        action: "save-reply",
        message: locatorWalk
          ? "No test yet. Read Gaps in case.md, correct the inputs and run again. Use --check for details."
          : `Next: save the Copilot reply as copilot-reply.json. ${BLOCKED}.`,
      };
    }
    return { action: "build", message: "Next: build the case." };
  }

  return { action: "run", message: "Next: run the test." };
}

export { BLOCKED };
