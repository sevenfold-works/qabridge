import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { readPbi } from "../folder.js";
import { FILES, parsePbiNumber, pbiPath, specFileName } from "../paths.js";
import { suggestScreens } from "./suggest.js";
import { validOrganization } from "./scenarios.js";
import { isPractice, validPractice } from "./portal.js";
import { buildReview, exampleReply, instructions, reviewPlan } from "./review.js";
import { importSuggestions, interpret, journeyFrom } from "./interpret.js";
import { recordingTarget } from "./record-target.js";
import { bankJourney, bankReview } from "./parabank.js";
import { redact } from "../credentials.js";

export class DraftError extends Error {}

function hash(value) {
  return createHash("sha256").update(value).digest("hex");
}

function validScreens(screens) {
  return Array.isArray(screens) && screens.length <= 100 &&
    screens.every((name) => typeof name === "string" && name.length <= 200 && !/[\r\n]/.test(name));
}

function readPlan(folder) {
  const file = path.join(folder, FILES.plan);
  if (!fs.existsSync(file)) return null;
  try {
    const plan = JSON.parse(fs.readFileSync(file, "utf8"));
    if (plan.version === 1 && validScreens(plan.screens) && typeof plan.reviewed === "boolean" &&
        validOrganization(plan.organization, plan.screens, plan.reviewed) &&
        validPractice(plan.practice, plan.screens) &&
        (!plan.reviewed || (plan.screens.length && plan.screens.every(name => name.trim())))) return plan;
  } catch {
    // Preserve an unreadable plan instead of replacing it on the next save.
  }
  throw new DraftError("Cannot read the saved checklist. Check screen-plan.json before editing this PBI.");
}

// Only a reviewed plan for this exact work item can guide a CLI visit.
export function reviewedScreens(folder, text) {
  try {
    const plan = readPlan(folder);
    return plan?.reviewed && plan.source === hash(text) ? plan.screens : null;
  } catch {
    return null;
  }
}

function replaceFile(folder, name, body) {
  const temp = path.join(folder, `.guide-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temp, body, { flag: "wx", mode: 0o600 });
    fs.renameSync(temp, path.join(folder, name));
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

export function guideStore(cwd, secrets = []) {
  const root = path.join(cwd, "pbi");
  function locate(id) {
    if (typeof id !== "string" || !parsePbiNumber(id) || id.length > 15) {
      throw new DraftError("Use a PBI number with 1 to 15 digits.");
    }
    const folder = pbiPath(id, cwd);
    for (const dir of [root, folder]) {
      const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
      if (stat && !stat.isDirectory()) throw new DraftError("Choose a regular PBI folder in this project.");
    }
    return folder;
  }

  function list() {
    if (!fs.existsSync(root)) return [];
    return fs.readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && /^pbi-\d{1,15}$/.test(entry.name))
      .map(entry => entry.name.slice(4))
      .sort((a, b) => Number(b) - Number(a));
  }

  function open(id) {
    const folder = locate(id);
    const files = fs.existsSync(folder) ? fs.readdirSync(folder, { withFileTypes: true }) : [];
    if (files.some(file => file.isSymbolicLink())) throw new DraftError("The guide needs a folder without linked files.");
    const input = readPbi(folder);
    const split = input.description !== null || input.acceptance !== null;
    if (input.combined !== null && split) throw new DraftError("This folder contains both PBI formats. Keep just one before opening it.");
    const generated = [FILES.screens, FILES.clicks, FILES.handoff, FILES.reply, FILES.caseFile, FILES.result, specFileName(folder)]
      .some(name => files.some(file => file.name === name));
    const plan = readPlan(folder);
    const text = input.text.trim().replace(/\r\n?/g, "\n");
    const changed = plan && plan.source !== hash(input.text);
    const stale = Boolean(plan && (plan.stale || changed));
    const organization = plan?.organization;
    return {
      id, text, split, generated, stale, acceptance: input.acceptance,
      organization: organization && changed ? { ...organization, needsReview: true, editing: false } : organization,
      practice: changed ? undefined : plan?.practice,
      screens: plan?.screens ?? suggestScreens(text),
      manual: Boolean(plan?.manual || stale || organization),
      reviewed: Boolean(plan?.reviewed && !stale),
      revision: input.combined !== null || split || plan || generated
        ? hash(JSON.stringify([input, plan, generated])) : null,
    };
  }

  function save({ id, text, screens, manual, reviewed, revision, stale, organization, practice }) {
    const folder = locate(id);
    const before = open(id);
    if (revision !== before.revision) {
      throw new DraftError("This PBI already exists or changed elsewhere. Reopen it before saving.");
    }
    if (typeof text !== "string" || !text.trim() || text.length > 100000 || !validScreens(screens)) {
      throw new DraftError("Enter a work item and use at most 100 screens, with 200 characters per name.");
    }
    if (reviewed && (!screens.length || screens.some(name => !name.trim()))) {
      throw new DraftError("Give each screen a name before finishing the checklist.");
    }
    if (!validOrganization(organization, screens, reviewed)) {
      throw new DraftError("Check the scenario names, assignments and starting points before continuing.");
    }
    if (!validPractice(practice, screens)) throw new DraftError("The practice screens changed. Reopen this PBI.");
    if ((before.split || before.generated) && text.trim() !== before.text) {
      throw new DraftError("This PBI has existing files. Use a new number to change the requirements.");
    }
    fs.mkdirSync(folder, { recursive: true });
    if (text.trim() !== before.text) replaceFile(folder, FILES.pbi, text);
    const source = hash(readPbi(folder).text);
    const plan = {
      version: 1, source, screens, manual: Boolean(manual), organization, practice,
      reviewed: Boolean(reviewed), stale: Boolean(!reviewed && stale),
    };
    replaceFile(folder, FILES.plan, JSON.stringify(plan, null, 2) + "\n");
    // Real-site confirmations also feed the terminal workflow's screens.json.
    if (!isPractice(text) && Array.isArray(practice) && practice.length && practice.every(entry => entry?.controls)) {
      const screensJson = {
        screens: practice.map(entry => ({ url: entry.url, controls: entry.controls })),
      };
      replaceFile(folder, FILES.screens, JSON.stringify(screensJson, null, 2) + "\n");
    }
    return open(id).revision;
  }
  function review({ id, revision, action, reply }) {
    const draft = open(id);
    if (revision !== draft.revision) throw new DraftError("The PBI changed. Reopen it before reviewing.");
    const plan = reviewPlan(draft);
    const prompt = instructions(plan);
    if (redact(prompt, secrets) !== prompt) {
      throw new DraftError("Remove configured credentials from the work item or screen labels before sharing.");
    }
    const folder = path.join(locate(id), "practice-reviews");
    const key = hash(prompt);
    const file = `${key}.json`;
    const draftFile = path.join(folder, file);
    const load = action === "load";
    if (!load && action !== "preview" && action !== "approve") throw new DraftError("Choose a review action.");
    const result = load ? { prompt, sample: exampleReply(plan) } : {};
    if (load) {
      const info = fs.lstatSync(draftFile, { throwIfNoEntry: false });
      if (!info) return result;
      if (!info.isFile()) throw new DraftError("The saved practice reply must be a regular file.");
      reply = fs.readFileSync(draftFile, "utf8");
      result.reply = reply;
    }
    if (typeof reply !== "string" || redact(reply, secrets) !== reply) {
      throw new DraftError("Paste a reply without credentials.");
    }
    const preview = buildReview(plan, reply);
    result.preview = preview;
    if (preview.gaps) {
      if (action === "approve") throw new DraftError("Resolve the missing or invalid steps before saving.");
      return result;
    }
    return versioned({ folder, key, file, reply, result, action });
  }

  // Save each approved version separately. Never replace CLI outputs or an edited practice test.
  function versioned({ folder, key, file, reply, result, action }) {
    const { preview } = result;
    const load = action === "load";
    const version = hash(JSON.stringify([key, preview.markdown, preview.code])).slice(0, 16);
    const destination = path.join(folder, version);
    const files = [["case.md", preview.markdown]];
    if (preview.code) files.push(["practice.spec.ts", preview.code]);
    const existing = fs.lstatSync(destination, { throwIfNoEntry: false });
    if (existing) {
      result.approved = existing.isDirectory() && files.every(([name, body]) => {
        const saved = path.join(destination, name);
        return fs.lstatSync(saved, { throwIfNoEntry: false })?.isFile() && fs.readFileSync(saved, "utf8") === body;
      });
      result.edited = !result.approved;
    }
    if (!load) {
      fs.mkdirSync(folder, { recursive: true });
      replaceFile(folder, file, reply);
      if (action === "approve" && !existing) {
        fs.mkdirSync(destination);
        for (const [name, body] of files) fs.writeFileSync(path.join(destination, name), body, { flag: "wx", mode: 0o600 });
        result.approved = true;
      }
    }
    if (result.approved || result.edited) {
      result.path = path.relative(cwd, destination);
      result.version = version;
    }
    return result;
  }

  let captured;
  function recorded({ id, revision, action, edits = {}, raw, version }, events, useLabels = false) {
    if (action === "discard") {
      captured = undefined;
      return;
    }
    const draft = open(id);
    if (!draft.revision || revision !== draft.revision) throw new DraftError("The work item changed. Reopen it and record again.");
    const folder = path.join(locate(id), "practice-reviews");
    const source = hash(draft.text);
    const file = `recording-${source}.json`;
    const saved = path.join(folder, file);
    const live = recordingTarget(draft.text) === "parabank";
    if (live && action === "import") {
      throw new DraftError("ParaBank recordings are for local manual review only.");
    }
    if (events) captured = { id, revision, journey: live ? bankJourney(events, useLabels) : journeyFrom(events) };
    let journey;
    const revise = live && action === "revise";
    if (action === "load" || revise) {
      const info = fs.lstatSync(saved, { throwIfNoEntry: false });
      if (!info) return null;
      if (!info.isFile() || info.size > 1_000_000) throw new DraftError("Check the saved recording before continuing.");
      ({ journey, edits } = JSON.parse(fs.readFileSync(saved, "utf8")));
      if ((journey.target === "parabank") !== live) return null;
    } else {
      if (!["preview", "approve", "import"].includes(action) || !captured ||
          captured.id !== id || captured.revision !== revision) throw new DraftError("Start a new recording.");
      journey = captured.journey;
      if (action === "import") {
        const proposal = importSuggestions(raw, interpret(draft, journey));
        edits = { ...edits, ...proposal };
      }
    }
    let result;
    if (live) {
      const { links = {} } = edits;
      if (Object.keys(edits).some(k => k !== "links") || !links || typeof links !== "object" ||
          Array.isArray(links) || Object.values(links).some(id => !journey.visits.some(v => v.id === id))) {
        throw new DraftError("Only references to recorded visits are allowed for manual review.");
      }
      result = { ...bankReview(draft, journey, links), edits };
      if (Object.keys(links).some(n => !result.checks.some(c => String(c.number) === n))) {
        throw new DraftError("Choose a check from this recording.");
      }
    } else result = { ...interpret(draft, journey, edits), edits };
    const reply = JSON.stringify({ journey, edits });
    if (Buffer.byteLength(reply) > 1_000_000) throw new DraftError("Use a shorter practice recording.");
    if ([reply, result.prompt].some(value => redact(value, secrets) !== value)) {
      throw new DraftError("Remove configured credentials before preparing a recorded test.");
    }
    const key = hash(JSON.stringify([source, reply]));
    if (revise) {
      const current = versioned({ folder, key, file, reply, result, action: "load" });
      if (!current.approved || current.version !== version) throw new DraftError("Reopen the saved case before editing.");
      // Work on a copy. Original case.md and the saved pointer stay untouched
      // until the reviewer explicitly saves the new version.
      if (!journey.format) {
        journey.format = 2;
        for (const visit of journey.visits) {
          if (visit.heading === "Heading not recorded") visit.unknown = true;
        }
      }
      captured = { id, revision, journey, previous: reply };
      return recorded({ id, revision, action: "preview", edits });
    }
    if (action !== "approve" && action !== "load") {
      captured.preview = key;
      return result;
    }
    if (action === "approve") {
      if (key !== captured.preview) throw new DraftError("Review these changes before approving.");
      if (live && result.preview.gaps) throw new DraftError("No ParaBank visits were recorded.");
      if (captured.previous && fs.readFileSync(saved, "utf8") !== captured.previous) {
        throw new DraftError("The saved case changed. Reopen it before editing.");
      }
      if (!live && (result.preview.gaps || !result.preview.code)) {
        throw new DraftError("Resolve recording gaps and include an automated check before approval.");
      }
    }
    return versioned({ folder, key, file, reply, result, action });
  }

  function approvedRun({ id, revision, version, recording }) {
    const result = (recording ? recorded : review)({ id, revision, action: "load" });
    if (!result?.approved || version !== result.version || !result.preview.code || result.preview.gaps) {
      throw new DraftError("Reopen the review. Only the current, unchanged approved test can run.");
    }
    const folder = path.join(locate(id), "practice-reviews", result.version);
    return { folder, cases: result.preview.cases, practice: Boolean(recording) || isPractice(open(id).text) };
  }
  return { list, open, save, review, recorded, approvedRun };
}
