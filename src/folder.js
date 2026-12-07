import fs from "node:fs";
import path from "node:path";
import { isBlank, stripHtml } from "./html.js";
import { FILES, fieldPaths, specFileName } from "./paths.js";

const BLOCKED = "Gap: no expected result survived";

export function readField(folder, base) {
  const { text, html } = fieldPaths(folder, base);
  if (fs.existsSync(text)) return stripHtml(fs.readFileSync(text, "utf8"));
  if (fs.existsSync(html)) return stripHtml(fs.readFileSync(html, "utf8"));
  return null;
}

export function missingFields(folder) {
  const missing = [];
  const description = readField(folder, "description");
  const acceptance = readField(folder, "acceptance-criteria");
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
  const missing = missingFields(folder);
  if (missing.length > 0) {
    const names = missing.join(" and ");
    return {
      action: "stop",
      message: `Missing: ${names}.`,
    };
  }

  if (nonEmpty(path.join(folder, FILES.result))) {
    return { action: "complete", message: "Folder is complete." };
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
    const replyTime = fs.statSync(reply).mtimeMs;
    const caseTime = fs.statSync(caseFile).mtimeMs;
    const caseText = fs.readFileSync(caseFile, "utf8");
    const blocked = caseText.includes(BLOCKED);
    const locatorWalk = caseText.includes("The locator walk is not a script.");
    if ((blocked || locatorWalk) && replyTime <= caseTime) {
      return {
        action: "save-reply",
        message: locatorWalk
          ? "Controls are in the handoff. The test script is not written from that list yet."
          : `Next: save the Copilot reply as copilot-reply.json. ${BLOCKED}.`,
      };
    }
    return { action: "build", message: "Next: build the case." };
  }

  return { action: "run", message: "Next: run the test." };
}

export { BLOCKED };
