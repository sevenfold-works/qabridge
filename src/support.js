import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function tempFolder(name = "pbi") {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), "qabridge-"));
  const folder = path.join(parent, name);
  fs.mkdirSync(folder);
  return folder;
}

export function write(folder, name, text) {
  fs.writeFileSync(path.join(folder, name), text);
}

export function readyTexts(folder) {
  write(folder, "description.txt", "The user can save an order.\n");
  write(folder, "acceptance-criteria.txt", "The order total is 10.\n");
}

export function childProcess({ code = 0, signal = null, stderr = "", stdout = "", before } = {}) {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  process.nextTick(() => {
    before?.();
    if (stdout) child.stdout.emit("data", stdout);
    if (stderr) child.stderr.emit("data", stderr);
    child.emit("exit", code, signal);
  });
  return child;
}

export function patFrom(authorization) {
  return Buffer.from(authorization.replace(/^Basic /, ""), "base64").toString("utf8").slice(1);
}
