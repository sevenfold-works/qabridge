import fs from "node:fs";
import path from "node:path";
import { FILES, specFileName } from "./paths.js";

const CHOICES = [
  {
    id: "record",
    label: "Collect controls again",
    after: new Set(["write-handoff", "save-reply", "build", "run", "complete"]),
    names: ["screens", "clicks", "handoff", "reply", "case", "spec", "result"],
  },
  {
    id: "handoff",
    label: "Write the handoff again",
    after: new Set(["save-reply", "build", "run", "complete"]),
    names: ["handoff", "reply", "case", "spec", "result"],
  },
  {
    id: "reply",
    label: "Save a new Copilot reply",
    after: new Set(["build", "run", "complete"]),
    names: ["reply", "case", "spec", "result"],
  },
  {
    id: "build",
    label: "Build the case and test again",
    after: new Set(["run", "complete"]),
    names: ["case", "spec", "result"],
  },
  {
    id: "run",
    label: "Run the test again",
    after: new Set(["complete"]),
    names: ["result"],
  },
];

export function backChoices(action) {
  return CHOICES.filter((choice) => choice.after.has(action)).map((choice) => ({
    id: choice.id,
    label: choice.label,
  }));
}

export function menuText(step, choices) {
  const lines = [step.message, "", "Press Enter to do the next step."];
  if (choices.length > 0) {
    lines.push("Or type a number to go back:");
    choices.forEach((choice, index) => {
      lines.push(`${index + 1}. ${choice.label}`);
    });
  }
  return lines.join("\n");
}

export function parseMenuAnswer(answer, count) {
  const text = String(answer ?? "").trim();
  if (text === "") return { kind: "next" };
  if (!/^\d+$/.test(text)) return { kind: "invalid" };
  const number = Number(text);
  if (number < 1 || number > count) return { kind: "invalid" };
  return { kind: "back", index: number - 1 };
}

function filePath(folder, name) {
  if (name === "spec") return path.join(folder, specFileName(folder));
  if (name === "case") return path.join(folder, FILES.caseFile);
  return path.join(folder, FILES[name]);
}

export function rewind(folder, choiceId) {
  const choice = CHOICES.find((item) => item.id === choiceId);
  if (!choice) return [];
  const removed = [];
  for (const name of choice.names) {
    const file = filePath(folder, name);
    if (fs.existsSync(file)) {
      fs.unlinkSync(file);
      removed.push(path.basename(file));
    }
  }
  return removed;
}
