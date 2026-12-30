import path from "node:path";

export const FILES = {
  pbi: "pbi.txt",
  suggested: "suggested-pbi.txt",
  plan: "screen-plan.json",
  clicks: "clicks.spec.ts",
  screens: "screens.json",
  handoff: "handoff.md",
  reply: "copilot-reply.json",
  caseFile: "case.md",
  note: "session-note.txt",
  result: "result.txt",
  push: "push.json",
};

export function pbiId(folder) {
  const name = path.basename(folder);
  return name.startsWith("pbi-") ? name.slice(4) : name;
}

export function parsePbiNumber(value) {
  return typeof value === "string" && /^\d+$/.test(value) ? value : null;
}

export function pbiPath(number, cwd = process.cwd()) {
  return path.join(cwd, "pbi", `pbi-${number}`);
}

export function specFileName(folder) {
  return `${pbiId(folder)}.spec.ts`;
}

export function csvFileName(folder) {
  return `${pbiId(folder)}-test-case.csv`;
}

export function robinFileName(folder) {
  return `${pbiId(folder)}.robin`;
}

export function commonDir(folder) {
  const parent = path.dirname(folder);
  if (path.basename(parent) === "pbi") return path.join(path.dirname(parent), "common");
  return path.join(parent, "common");
}

export function fieldPaths(folder, base) {
  return {
    text: path.join(folder, `${base}.txt`),
    html: path.join(folder, `${base}.html`),
  };
}
