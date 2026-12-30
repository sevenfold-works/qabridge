import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildCase, ReplyError } from "../case.js";
import { redact } from "../credentials.js";
import { readPbi } from "../folder.js";
import { writeHandoff } from "../handoff.js";
import { commonDir, csvFileName, FILES, parsePbiNumber, pbiId, pbiPath, robinFileName, specFileName } from "../paths.js";
import { writePadFlow } from "../pad.js";
import { cleanBlocks, listSharedBlocks, markedPbiText, readSuggestedPbi, suggestedPbiText, writeSuggestedPbi } from "../suggested-pbi.js";
import { stepMarks } from "../progress.js";
import { saveRun } from "../run.js";
import { ScreenError } from "../screens.js";
import { createSession } from "./session.js";
import { applyEdits, composeReply, draftSteps, draftText, mergeRecordings, planFrom, statedValues } from "./steps.js";
import { applyReview, parseReview, textFromUpload, writeReviewFiles } from "../review-doc.js";

export class FlowError extends Error {}

const RECORDING = "recording.json";
const APPROVED = "approved.json";
const STEPS = "steps.json";
const hash = text => createHash("sha256").update(text).digest("hex");
const read = file => (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null);
const normalize = text => String(text ?? "").replace(/\r\n?/g, "\n").trim();

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
}

// Preselect screens that belong to the work item. The tester confirms the list.
export function screenChoices(recording, text) {
  const lower = text.toLowerCase();
  const origins = new Set((text.match(/https?:\/\/[^\s<>"')]+/g) ?? []).flatMap(u => {
    try { return [new URL(u).origin]; } catch { return []; }
  }));
  const acted = new Set();
  const where = new Map();
  for (const e of recording.events) {
    const tab = `${e.rec ?? 0}:${e.tab}`;
    if (e.type === "screen") where.set(tab, e.url);
    if (["click", "fill", "select", "hover", "press", "dblclick", "drag", "dialog"].includes(e.type)) acted.add(e.url || where.get(tab));
  }
  const choices = recording.screens.map(screen => {
    const url = new URL(screen.url);
    const heading = screen.controls.find(c => c.role === "heading" && !c.hidden)?.name ?? "";
    const file = url.pathname.split("/").filter(Boolean).pop()?.toLowerCase() ?? "";
    const named = screen.controls.some(c => c.name.length >= 4 && lower.includes(c.name.toLowerCase()));
    const keep = origins.size ? origins.has(url.origin) : (named || (file.length > 2 && lower.includes(file)));
    return { url: screen.url, heading, controls: screen.controls.length, acted: acted.has(screen.url), keep };
  });
  if (!choices.some(c => c.keep)) for (const c of choices) c.keep = c.acted;
  return choices;
}

export function flowService({ browser, cwd, env = process.env, secrets = [], arrange = async () => {} }) {
  const session = createSession(browser);
  const root = path.join(cwd, "recordings");
  let latest = null;
  let running = null;
  const clean = value => JSON.parse(JSON.stringify(value, (_, v) => (typeof v === "string" ? redact(v, secrets) : v)));

  function folderFor(id) {
    if (!parsePbiNumber(id) || id.length > 15) throw new FlowError("Use a PBI number with 1 to 15 digits.");
    return pbiPath(id, cwd);
  }

  function recordingFile(name) {
    if (!/^rec-\d{8}-\d{6}$/.test(String(name))) throw new FlowError("Choose a recording.");
    return path.join(root, name, RECORDING);
  }

  function loadRecording(name) {
    const raw = read(recordingFile(name));
    if (!raw) throw new FlowError("That recording is missing. Record again or choose another.");
    return JSON.parse(raw);
  }

  // Which PBIs were built from each recording, so a removal can warn about them.
  function usage() {
    const used = new Map();
    const pbis = path.join(cwd, "pbi");
    if (!fs.existsSync(pbis)) return used;
    for (const dir of fs.readdirSync(pbis)) {
      try {
        const { sources } = JSON.parse(read(path.join(pbis, dir, RECORDING)) ?? "{}");
        for (const name of Array.isArray(sources) ? sources : []) used.set(name, [...(used.get(name) ?? []), dir.replace(/^pbi-/, "")]);
      } catch { /* a folder without a usable recording.json */ }
    }
    return used;
  }

  function list() {
    if (!fs.existsSync(root)) return [];
    const used = usage();
    return fs.readdirSync(root).filter(name => /^rec-\d{8}-\d{6}$/.test(name) && fs.existsSync(path.join(root, name, RECORDING)))
      .sort().reverse().slice(0, 30).map(name => {
        const r = loadRecording(name);
        return { name, start: r.start ?? r.screens[0]?.url ?? "", note: r.note ?? "", screens: r.screens.length, steps: r.events.length, durationMs: r.durationMs, usedBy: used.get(name) ?? [] };
      });
  }

  // Archive moves a recording aside so it can be put back by hand. Delete erases it.
  function take(names, forever) {
    const picked = [...new Set(Array.isArray(names) ? names : [names])].filter(Boolean);
    if (!picked.length || picked.length > 30) throw new FlowError("Choose a recording.");
    if (session.status().recording) throw new FlowError("Stop the current recording first.");
    const target = path.join(root, "archive");
    for (const name of picked) {
      recordingFile(name);
      const from = path.join(root, name);
      if (!fs.existsSync(from)) continue;
      if (forever) {
        fs.rmSync(from, { recursive: true, force: true });
        continue;
      }
      fs.mkdirSync(target, { recursive: true });
      let to = path.join(target, name);
      if (fs.existsSync(to)) to = `${to}-${stamp()}`;
      fs.renameSync(from, to);
    }
    return list();
  }

  // Oldest first, so steps follow the order the recordings were made.
  function loadSources(names) {
    const list = [...new Set(Array.isArray(names) ? names : [names])].filter(Boolean).sort();
    if (!list.length) throw new FlowError("Choose at least one recording.");
    if (list.length > 10) throw new FlowError("Choose at most 10 recordings.");
    return { names: list, recordings: list.map(loadRecording) };
  }

  function saveRecording(result, start, note) {
    if (!result?.screens.length) return null;
    const name = `rec-${stamp()}`;
    fs.mkdirSync(path.join(root, name), { recursive: true });
    const body = clean({ version: 1, start: start || result.screens[0].url, note, ...result });
    fs.writeFileSync(path.join(root, name, RECORDING), `${JSON.stringify(body, null, 2)}\n`, { mode: 0o600 });
    return name;
  }

  function state(id) {
    const folder = folderFor(id);
    const exists = fs.existsSync(folder);
    const input = exists ? readPbi(folder) : { text: "" };
    const spec = path.join(folder, specFileName(folder));
    const robin = path.join(folder, robinFileName(folder));
    const caseText = read(path.join(folder, FILES.caseFile));
    const specText = read(spec);
    const approval = JSON.parse(read(path.join(folder, APPROVED)) ?? "null");
    const handoff = read(path.join(folder, FILES.handoff));
    const ours = fs.existsSync(path.join(folder, RECORDING));
    if (ours && specText && fs.existsSync(path.join(folder, STEPS))) {
      const stepsTime = fs.statSync(path.join(folder, STEPS)).mtimeMs;
      const robinTime = fs.existsSync(robin) ? fs.statSync(robin).mtimeMs : 0;
      if (stepsTime > robinTime) {
        try { writePadFlow(folder, secrets); } catch { /* the tester can build again */ }
      }
    }
    const robinText = read(robin);
    const sharedDir = commonDir(folder);
    const robinCalls = name => robinText && new RegExp(`CALL ${name.slice(0, -6)}(?:\\s|$)`).test(robinText);
    const listRobin = (dir, reusedOk) => !robinText || !fs.existsSync(dir) ? [] : fs.readdirSync(dir)
      .filter(name => name.endsWith(".robin") && robinCalls(name))
      .map(name => ({
        name: name.slice(0, -6),
        path: path.relative(cwd, path.join(dir, name)),
        reused: reusedOk && /already generated/.test(robinText) && robinText.includes(`Uses ${name} (already generated)`),
      }));
    const padShared = [...listRobin(sharedDir, true), ...listRobin(folder, false)];
    return {
      plan: ours ? currentPlan(folder) : null,
      id, text: normalize(input.text), saved: Boolean(normalize(input.text)),
      handoff: ours ? handoff : null,
      handoffPath: ours && handoff ? path.relative(cwd, path.join(folder, FILES.handoff)) : null,
      reply: ours ? read(path.join(folder, FILES.reply)) : null,
      suggested: ours ? readSuggestedPbi(folder) : null,
      case: ours ? caseText : null,
      csvPath: ours && caseText && fs.existsSync(path.join(folder, csvFileName(folder))) ? path.relative(cwd, path.join(folder, csvFileName(folder))) : null,
      spec: ours ? specText : null,
      specPath: ours && specText ? path.relative(cwd, spec) : null,
      pad: ours ? robinText : null,
      padPath: ours && robinText ? path.relative(cwd, robin) : null,
      padShared: ours ? padShared : [],
      hash: ours && caseText && specText ? bundleHash(caseText, specText, read(path.join(folder, STEPS))) : null,
      approved: Boolean(ours && approval && caseText && specText && approval.hash === bundleHash(caseText, specText, read(path.join(folder, STEPS)))),
      result: ours ? read(path.join(folder, FILES.result)) : null,
      clickDelayMs: ours ? delayOf(read(path.join(folder, STEPS))) : 500,
      reviewPath: ours && fs.existsSync(path.join(folder, "review.docx")) ? path.relative(cwd, path.join(folder, "review.docx")) : null,
    };
  }

  // Plans saved before landing pages were recorded get them from the recordings they came from.
  function withLands(plan, folder) {
    if (!plan || plan.some(step => step.lands !== undefined)) return plan;
    try {
      const { sources, keep } = JSON.parse(read(path.join(folder, RECORDING)));
      const drafts = draftSteps(sources.map(loadRecording), new Set(keep), pbiId(folder));
      return plan.map(step => {
        const draft = step.source === "recording" ? drafts.find(item => item.id === step.id && item.text === step.text) : null;
        return draft?.lands ? { ...step, lands: draft.lands } : step;
      });
    } catch {
      return plan;
    }
  }

  // Folders made before draft steps have no saved plan; their reply's steps stand in.
  function currentPlan(folder) {
    const saved = read(path.join(folder, STEPS));
    if (saved) {
      const plan = withLands(JSON.parse(saved).steps, folder);
      try {
        return statedValues(plan, JSON.parse(read(path.join(folder, FILES.reply)) || "null"));
      } catch {
        return plan;
      }
    }
    const reply = read(path.join(folder, FILES.reply));
    if (!reply) return null;
    try {
      const drafts = JSON.parse(read(path.join(folder, RECORDING))).draft ?? [];
      return planFrom(drafts, JSON.parse(reply));
    } catch {
      return null;
    }
  }

  function savePbi(folder, text) {
    const pasted = normalize(text);
    if (!pasted || pasted.length > 100000) throw new FlowError("Paste the work item, including its acceptance criteria.");
    const saved = fs.existsSync(folder) ? normalize(readPbi(folder).text) : "";
    if (saved && saved !== pasted) throw new FlowError("This PBI number already has different text on this computer. Use the saved text or another number.");
    if (!saved) {
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, FILES.pbi), `${pasted}\n`);
    }
  }

  // Earlier outputs are moved aside, never deleted.
  function archive(folder, withPbi = false) {
    const names = [...(withPbi ? [FILES.pbi] : []), FILES.screens, FILES.clicks, FILES.handoff, FILES.reply, FILES.suggested, FILES.caseFile, csvFileName(folder), FILES.result, specFileName(folder), robinFileName(folder), RECORDING, APPROVED, STEPS, "review.html", "review.docx"]
      .filter(name => fs.existsSync(path.join(folder, name)));
    if (!names.length) return null;
    const target = path.join(folder, `previous-${stamp()}`);
    fs.mkdirSync(target);
    for (const name of names) fs.renameSync(path.join(folder, name), path.join(target, name));
    return path.basename(target);
  }

  function keptSteps(folder) {
    return (currentPlan(folder) || []).filter(step => step.keep && step.text).map(step => step.text);
  }

  function readPassed(file) {
    try {
      return fs.readFileSync(file, "utf8").split(/\r?\n/).map(Number).filter(n => Number.isInteger(n) && n > 0);
    } catch {
      return [];
    }
  }

  function progressView() {
    if (!running) return { steps: [], done: true, outcome: null, live: false };
    const steps = stepMarks(running.texts, readPassed(running.file), {
      done: running.done, outcome: running.outcome, live: running.live,
    });
    const view = {
      steps, done: running.done, live: running.live,
      outcome: running.outcome, ok: running.ok, notes: running.notes, output: running.output,
    };
    return running.done ? { ...view, ...state(running.id) } : view;
  }

  // The guide can only answer one call at a time, so the run continues in the background
  // and the page reads run-progress.txt. That file holds step numbers, never step text.
  function beginRun(folder, id, headed) {
    if (!state(id).approved) throw new FlowError("Approve the current test case and script before running.");
    if (running && !running.done) return progressView();
    fs.rmSync(path.join(folder, FILES.result), { force: true });
    const file = path.join(folder, "run-progress.txt");
    fs.rmSync(file, { force: true });
    const spec = read(path.join(folder, specFileName(folder))) || "";
    const notes = [];
    let output = "";
    const sink = { write: chunk => { output = (output + chunk).slice(-20000); } };
    running = {
      id, file, texts: keptSteps(folder), live: /\bnoteStep\(/.test(spec) || /"do"\s*:/.test(read(path.join(folder, STEPS)) || ""),
      done: false, outcome: null, ok: null, notes: "", output: "",
    };
    saveRun(folder, { spawn, env: { ...env, QABRIDGE_PROGRESS: file }, log: line => notes.push(line), stdout: sink, headed }).then(result => {
      running.done = true;
      running.ok = result.ok;
      running.outcome = result.outcome ?? null;
      running.notes = notes.join("\n");
      running.output = redact(output, secrets);
      fs.appendFileSync(path.join(folder, "run-history.txt"), `${new Date().toISOString()} ${result.outcome ?? result.reason}\n`);
    }).catch(error => {
      running.done = true;
      running.ok = false;
      running.outcome = "failed";
      running.notes = error.message;
      running.output = "";
    });
    return progressView();
  }

  async function command(input = {}) {
    const { action } = input;
    if (action === "list") return list();
    if (action === "progress") return progressView();
    if (action === "archive" || action === "delete") return take(input.names, action === "delete");
    if (action === "start") {
      // A recording already open (for example after the guide page was reloaded) is shown, not an error.
      if (session.status().recording) return { ...session.status(), resumed: true };
      latest = null;
      let start = input.url?.trim() || null;
      if (start && !/^[a-z][a-z0-9+.-]*:/i.test(start)) start = `https://${start}`;
      if (start && !/^https?:\/\/[^\s/]+/i.test(start)) throw new FlowError("Use an http or https starting address, or leave it empty.");
      const note = String(input.note ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
      let page;
      try {
        page = await session.start({ url: start }, result => { latest = saveRecording(result, start, note); });
      } catch (error) {
        await session.discard().catch(() => {});
        throw new FlowError(`Could not open the recording window. ${/Use an http/.test(error.message) ? error.message : "Close any leftover recording windows and try again."}`);
      }
      await arrange(page);
      await page.bringToFront();
      return session.status();
    }
    if (action === "pause" || action === "resume") await session[action]();
    if (action === "stop") await session.stop();
    if (action === "discard") {
      await session.discard();
      latest = null;
    }
    if (["status", "pause", "resume", "stop", "discard"].includes(action)) return { ...session.status(), saved: latest };
    if (action === "open") return state(input.id);
    const folder = folderFor(input.id);
    if (action === "screens") {
      const { recordings } = loadSources(input.recordings);
      if (input.replace === true) {
        const pasted = normalize(input.text);
        if (!pasted || pasted.length > 100000) throw new FlowError("Paste the work item, including its acceptance criteria.");
        return screenChoices(mergeRecordings(recordings), pasted);
      }
      savePbi(folder, input.text);
      return screenChoices(mergeRecordings(recordings), normalize(readPbi(folder).text));
    }
    if (action === "handoff") {
      // Editing the work item: the old text and everything built from it are moved aside first.
      const pasted = normalize(input.text);
      const before = fs.existsSync(folder) ? normalize(readPbi(folder).text) : "";
      let replaced = null;
      if (input.replace === true && before && pasted && pasted !== before && pasted.length <= 100000) replaced = archive(folder, true);
      savePbi(folder, input.text);
      const { names, recordings } = loadSources(input.recordings);
      const merged = mergeRecordings(recordings);
      const keep = new Set((input.keep ?? []).filter(url => merged.screens.some(s => s.url === url)));
      const screens = merged.screens.filter(s => keep.has(s.url));
      if (!screens.length) throw new FlowError("Keep at least one screen.");
      const draft = draftSteps(recordings, keep, input.id);
      if (!draft.some(step => !/^Open /.test(step.text))) throw new FlowError("No steps were recorded on the chosen screens. Choose more screens or another recording.");
      // The first step's page goes first; the script opens it before any step.
      screens.sort((a, b) => (b.url === draft[0].url) - (a.url === draft[0].url));
      const moved = archive(folder) ?? replaced;
      fs.writeFileSync(path.join(folder, RECORDING), `${JSON.stringify({ sources: names, keep: [...keep], draft }, null, 2)}\n`);
      fs.writeFileSync(path.join(folder, FILES.screens), `${JSON.stringify({ screens }, null, 2)}\n`);
      const suggested = suggestedPbiText(draft, readPbi(folder).text);
      writeSuggestedPbi(folder, suggested);
      writeHandoff(folder, secrets, "", { draft: draftText(draft, names), suggested, shared: listSharedBlocks(folder) });
      return { ...state(input.id), moved };
    }
    if (action === "reply") {
      if (!fs.existsSync(path.join(folder, RECORDING))) throw new FlowError("Create the handoff first.");
      const raw = String(input.raw ?? "");
      const start = raw.indexOf("{");
      const end = raw.lastIndexOf("}");
      if (raw.length > 200000 || start < 0 || end < start) throw new FlowError("Paste the JSON object from the Copilot reply.");
      const body = raw.slice(start, end + 1);
      let reply;
      try { reply = JSON.parse(body); } catch { throw new FlowError("The reply is not valid JSON. Copy the whole JSON object."); }
      if (!reply || typeof reply !== "object" || Array.isArray(reply)) throw new FlowError("Paste the JSON object from the Copilot reply.");
      // Outputs from the earlier reply no longer match. Handoff time already archived older ones.
      for (const name of [FILES.result, APPROVED, FILES.caseFile, csvFileName(folder), specFileName(folder), robinFileName(folder)]) {
        fs.rmSync(path.join(folder, name), { force: true });
      }
      fs.writeFileSync(path.join(folder, FILES.reply), `${body}\n`);
      const drafts = JSON.parse(read(path.join(folder, RECORDING))).draft ?? [];
      const steps = clean(planFrom(drafts, reply));
      fs.writeFileSync(path.join(folder, STEPS), `${JSON.stringify({ steps }, null, 2)}\n`);
      writeSuggestedPbi(folder, markedPbiText(steps, cleanBlocks(reply.blocks, steps), reply));
      writeReviewFiles(folder, input.id, steps);
      return state(input.id);
    }
    if (action === "exportDoc") {
      const plan = currentPlan(folder);
      if (!plan) throw new FlowError("Read the Copilot reply first.");
      writeReviewFiles(folder, input.id, plan);
      return state(input.id);
    }
    if (action === "importDoc") {
      const plan = currentPlan(folder);
      if (!plan) throw new FlowError("Read the Copilot reply first.");
      let parsed;
      try {
        const raw = input.base64 ? Buffer.from(String(input.raw || ""), "base64") : input.raw;
        parsed = parseReview(textFromUpload(input.name, raw));
      }
      catch (error) { throw new FlowError(error.message); }
      const steps = clean(applyReview(plan, parsed));
      if (!steps.some(step => step.keep && step.text)) throw new FlowError("Keep at least one step.");
      fs.writeFileSync(path.join(folder, STEPS), `${JSON.stringify({ steps }, null, 2)}\n`);
      for (const name of [FILES.result, APPROVED, FILES.caseFile, csvFileName(folder), specFileName(folder), robinFileName(folder)]) {
        fs.rmSync(path.join(folder, name), { force: true });
      }
      writeReviewFiles(folder, input.id, steps);
      return state(input.id);
    }
    if (action === "build") {
      const plan = currentPlan(folder);
      if (!plan) throw new FlowError("Paste the Copilot reply first.");
      let steps;
      try { steps = clean(applyEdits(plan, input.steps)); } catch (error) { throw new FlowError(error.message); }
      if (!steps.some(step => step.keep && step.text)) throw new FlowError("Keep at least one step.");
      fs.writeFileSync(path.join(folder, STEPS), `${JSON.stringify({ steps }, null, 2)}\n`);
      for (const name of [FILES.result, APPROVED]) fs.rmSync(path.join(folder, name), { force: true });
      try {
        const reply = JSON.parse(read(path.join(folder, FILES.reply)));
        const built = buildCase(folder, secrets, composeReply(reply, steps));
        if (built.wroteTest && Array.isArray(built.plays)) {
          let count = 0;
          const withDo = steps.map(step => {
            if (!step.keep || !step.text) return { ...step, do: undefined };
            count += 1;
            const todo = built.plays.filter(op => op.n === count).map(({ n, ...op }) => op);
            return { ...step, do: todo };
          });
          const after = built.plays.filter(op => !op.n).map(({ n, ...op }) => op);
          fs.writeFileSync(path.join(folder, STEPS), `${JSON.stringify({ steps: withDo, clickDelayMs: delayOf(JSON.stringify({ clickDelayMs: input.clickDelayMs })), ...(after.length ? { after } : {}) }, null, 2)}\n`);
          writeSuggestedPbi(folder, markedPbiText(steps, cleanBlocks(reply.blocks, steps), reply));
          writePadFlow(folder, secrets);
        } else {
          fs.rmSync(path.join(folder, robinFileName(folder)), { force: true });
        }
        writeReviewFiles(folder, input.id, steps);
        return { ...state(input.id), summary: built.summary, problem: built.problem ?? null };
      } catch (error) {
        if (error instanceof ReplyError || error instanceof ScreenError) throw new FlowError(error.message);
        throw error;
      }
    }
    if (action === "approve") {
      const current = state(input.id);
      if (!current.case || !current.spec) throw new FlowError("There is no test script to approve yet.");
      if (input.hash !== bundleHash(current.case, current.spec, read(path.join(folder, STEPS)))) throw new FlowError("The files changed. Review them again before approving.");
      fs.writeFileSync(path.join(folder, APPROVED), `${JSON.stringify({ hash: input.hash, at: new Date().toISOString() }, null, 2)}\n`);
      return state(input.id);
    }
    if (action === "run") return beginRun(folder, input.id, input.headed === true);
    throw new FlowError("Unknown step.");
  }

  return { command, close: () => session.discard() };
}

function delayOf(stepsText) {
  try {
    const raw = JSON.parse(stepsText || "null")?.clickDelayMs;
    if (raw === undefined || raw === null || raw === "") return 500;
    const ms = Number(raw);
    if (!Number.isFinite(ms) || ms < 0) return 500;
    return Math.min(10000, Math.round(ms));
  } catch {
    return 500;
  }
}
const bundleHash = (caseText, specText, stepsText) => hash(`${caseText ?? ""}\n${specText ?? ""}\n${stepsText ?? ""}`);
export const reviewHash = (caseText, specText, stepsText = "") => bundleHash(caseText, specText, stepsText);
