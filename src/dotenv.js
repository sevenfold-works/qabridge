import fs from "node:fs";

// Only these names can be saved from the guide. That keeps PATH and other
// process settings out of the popup.
const NAME = /^QA_[A-Z][A-Z0-9_]{0,40}$/;
export const builtinRunValues = ["QA_USER_ID", "QA_PASSWORD"];
const LOGIN_KEY = /^QA_(USER_ID|PASSWORD)(_\d{1,15})?$/;
const MARK = "# QABridge run values. This file stays on this computer.";

// Each PBI gets its own sign-in names. The number is added for you.
export function pbiLoginNames(id) {
  if (!/^\d{1,15}$/.test(String(id || ""))) return null;
  return [`QA_USER_ID_${id}`, `QA_PASSWORD_${id}`];
}

// A run uses this PBI's values when they are set, and the shared names otherwise.
export function loginEnvForPbi(env, id) {
  const names = pbiLoginNames(id);
  if (!names) return env;
  const next = { ...env };
  if (env[names[0]]) next.QA_USER_ID = env[names[0]];
  if (env[names[1]]) next.QA_PASSWORD = env[names[1]];
  return next;
}

export function secretRunValue(name) {
  return /PASSWORD|SECRET|TOKEN|KEY/.test(name);
}

function unquote(raw) {
  const value = String(raw ?? "");
  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.endsWith(quote) && value.length >= 2) {
    const body = value.slice(1, -1);
    return quote === '"' ? body.replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\") : body;
  }
  return value.trim();
}

function quote(value) {
  if (/^[A-Za-z0-9@.+_/-]*$/.test(value)) return value;
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function parseRunValues(text) {
  const found = new Map();
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match || !NAME.test(match[1])) continue;
    found.set(match[1], unquote(match[2]));
  }
  return found;
}

export function listRunValues(env, pbi) {
  const primary = pbiLoginNames(pbi) ?? builtinRunValues;
  const names = [...primary];
  for (const key of Object.keys(env).sort()) {
    if (!NAME.test(key) || names.includes(key)) continue;
    // While editing one PBI, hide the shared sign-in and every other PBI's pair.
    if (pbiLoginNames(pbi) && LOGIN_KEY.test(key)) continue;
    names.push(key);
  }
  return names.map(name => ({
    name,
    value: typeof env[name] === "string" ? env[name] : "",
    locked: primary.includes(name),
  }));
}

function normalize(entries) {
  if (!Array.isArray(entries) || entries.length > 30) throw new Error("Send at most 30 run values.");
  const seen = new Set();
  const clean = [];
  for (const entry of entries) {
    const name = typeof entry?.name === "string" ? entry.name.trim() : "";
    const value = typeof entry?.value === "string" ? entry.value : "";
    if (!value && !LOGIN_KEY.test(name)) continue;
    if (!NAME.test(name)) throw new Error("Names start with QA_, like QA_USER_ID. For a sign-in, use the fields already listed. The PBI number is added for you.");
    if (seen.has(name)) throw new Error(`${name} is listed twice.`);
    if (value.length > 500 || /[\r\n]/.test(value)) throw new Error(`${name} is too long or has a line break.`);
    seen.add(name);
    clean.push({ name, value });
  }
  return clean;
}

function render(existing, entries) {
  const kept = String(existing ?? "").split(/\r?\n/).filter(line => {
    const trimmed = line.trim();
    if (trimmed === MARK) return false;
    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=/);
    return !(match && NAME.test(match[1]));
  });
  while (kept.length && kept.at(-1).trim() === "") kept.pop();
  const body = entries.filter(entry => entry.value !== "").map(entry => `${entry.name}=${quote(entry.value)}`);
  if (!body.length) return kept.length ? `${kept.join("\n")}\n` : "";
  if (kept.length) kept.push("");
  kept.push(MARK, ...body);
  return `${kept.join("\n")}\n`;
}

// A value already set in the terminal stays until the popup saves over it.
export function loadRunValues(file, env) {
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); } catch { return; }
  for (const [name, value] of parseRunValues(text)) {
    if (value && !env[name]) env[name] = value;
  }
}

export function saveRunValues(file, env, entries, { keepOthers = false } = {}) {
  const clean = normalize(entries);
  const submitted = new Map(clean.map(entry => [entry.name, entry.value]));
  for (const key of Object.keys(env)) {
    if (!NAME.test(key)) continue;
    if (submitted.has(key)) {
      if (submitted.get(key)) env[key] = submitted.get(key);
      else delete env[key];
    } else if (!(keepOthers && LOGIN_KEY.test(key))) {
      delete env[key];
    }
  }
  for (const [name, value] of submitted) if (value) env[name] = value;
  const previous = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const next = render(previous, Object.keys(env).filter(key => NAME.test(key) && env[key]).sort().map(name => ({ name, value: env[name] })));
  if (next) fs.writeFileSync(file, next, { mode: 0o600 });
  else if (fs.existsSync(file)) fs.rmSync(file);
  if (next) fs.chmodSync(file, 0o600);
  return listRunValues(env, keepOthers ? entriesPbi(clean) : "");
}

function entriesPbi(entries) {
  const found = entries.map(entry => entry.name.match(/^QA_(?:USER_ID|PASSWORD)_(\d{1,15})$/)?.[1]).find(Boolean);
  return found ?? "";
}
