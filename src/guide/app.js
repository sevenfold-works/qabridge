import { suggestScreens } from "./suggest.js";
import { changeScreen, checkLines, coverage, createOrganization, refreshChecks, suggestSplit } from "./scenarios.js";
import { showOrganizer } from "./organizer.js";
import { example, isPractice } from "./portal.js";
import { beginVisit } from "./visit.js";
import { showReview } from "./review-pane.js";
import { showRuns } from "./run-pane.js";
import { showRecording } from "./record-pane.js";
import { recordingTarget } from "./record-target.js";
import { bankLabels } from "./parabank.js";

const el = id => document.getElementById(id);
const number = el("number");
const text = el("text");
const rows = el("screens");
const picker = el("open");
let draft = fresh();
let dirty = false;
let version = 0;
let delay;
let writing;
let checklist = false;
let labels;

function fresh() {
  return { id: "", text: "", screens: [], manual: false, reviewed: false, revision: null };
}

async function request(method, arg) {
  const { value, error } = await window.guide(method, arg);
  if (error) throw new Error(error);
  return value;
}

function status(message, saved = false) {
  el("status").textContent = message;
  el("status").classList.toggle("saved", saved);
}

function error(message = "") {
  el("error").textContent = message;
  el("error").hidden = !message;
}

function validNumber() {
  return /^\d{1,15}$/.test(number.value);
}

function exists() {
  return number.value !== draft.id && number.value !== "" && Array.from(picker.options).some(o => o.value === number.value);
}

function noteChanges() {
  version++;
  dirty = true;
  error();
  clearTimeout(delay);
  el("existing").hidden = !exists();
  if (!validNumber()) {
    status("Enter a PBI number to save");
    if (number.value) error("Use digits only for the PBI number.");
  } else if (exists()) {
    status("Choose a new number to save");
  } else if (!text.value.trim()) {
    status("Paste a work item to save");
  } else if (document.activeElement === number && !number.readOnly) {
    status("Press Enter to use this number");
  } else {
    status("Saving…");
    delay = setTimeout(save, 350);
  }
}

// Serialize saves. A slow write may finish after a newer edit, but must never mark it saved.
async function save() {
  clearTimeout(delay);
  if (writing) return writing;
  if (!dirty || !validNumber() || exists() || !text.value.trim()) return;
  number.readOnly = true;
  writing = (async () => {
    while (dirty && text.value.trim()) {
      const savingVersion = version;
      const id = number.value;
      draft.id = id;
      draft.text = text.value;
      draft.revision = await request("save", draft);
      if (!Array.from(picker.options).some(o => o.value === id)) picker.add(new Option(`PBI ${id}`, id), 1);
      dirty = savingVersion !== version;
    }
    if (!dirty) {
      status(`PBI ${draft.id} · Saved locally`, true);
      if (recordingTarget(draft.text)) showRecordedTest(draft);
    }
  })().catch(reason => {
    status("Not saved");
    error(reason.message);
  }).finally(() => {
    writing = null;
    number.readOnly = Boolean(draft.revision);
  });
  return writing;
}

function showChecklist() {
  const target = recordingTarget(text.value);
  const open = Boolean(text.value.trim() && (!target || checklist));
  el("checklist").hidden = !open;
  el("toggle-checklist").hidden = !target;
  el("toggle-checklist").setAttribute("aria-expanded", String(open));
  el("toggle-checklist").textContent = open ? "← Back to recording" : "Advanced · Use a screen checklist";
  el("record-choice").hidden = Boolean(target && open);
  document.querySelector("h1").textContent = open ? "Screen planner" : "Record & interpret";
}

el("toggle-checklist").onclick = () => {
  checklist = !checklist;
  showChecklist();
};

function showCount() {
  const n = draft.screens.length;
  el("count").textContent = n ? `${n} screen${n === 1 ? "" : "s"}` : "No screens yet";
  el("empty").hidden = n !== 0;
  rows.hidden = !n;
  const hasText = Boolean(text.value.trim());
  const target = recordingTarget(text.value);
  const bank = target === "parabank";
  showChecklist();
  el("record-site").textContent = bank ? "ParaBank · Live demo" : target ? "Staff portal · Offline practice" : "";
  el("record-site").hidden = !target;
  el("record-target").textContent = !hasText ? "Paste a PBI with its application URL, or try the Staff portal example."
    : bank ? "Explore parabank.parasoft.com/parabank/ in a separate window. Your actions can change demo accounts. Typed values and unapproved labels stay out of the recording."
    : target ? "Explore in a separate window. Pause or stop here when you’re ready. No screen confirmations needed."
    : "Recording supports the Staff portal example and ParaBank only. For other sites use the checklist.";
  el("after-record").hidden = hasText && !target;
  el("next-review").textContent = bank
    ? "Compare visits with the PBI and save a manual case. The demo won’t run automatically."
    : "Compare recorded visits with the PBI. In the Staff portal, approve the checks and run them without AI.";
  labels = bank ? bankLabels({ text: text.value, acceptance: draft.acceptance }) : null;
  const extra = labels ? [...labels.names, ...labels.headings] : [];
  el("label-permission").hidden = !extra.length;
  el("extra-labels").textContent = extra.join(" · ");
  el("allow-labels").checked = false;
  el("practice-fault").hidden = target !== "practice";
  el("bank-permission").hidden = !bank;
  el("bank-authorized").checked = false;
  el("start-record").hidden = !target;
  el("start-record").disabled = bank;
  el("start-record").textContent = bank ? "Start ParaBank recording" : "Start recording";
  el("saved-journey").hidden = true;
  el("start-record").classList.add("primary");
  if (target && draft.revision && !dirty) showRecordedTest(draft);
  el("empty-title").textContent = hasText ? "Which screen will you visit?" : "Your screen list starts here";
  el("empty-help").textContent = hasText
    ? "Add a page name or address to start the checklist."
    : "Paste a PBI or try a sample to see how it works.";
  el("sample").hidden = hasText || Boolean(draft.revision);
  el("add").disabled = n >= 100;
  el("changed").hidden = !draft.stale || draft.reviewed;
  el("summary").textContent = draft.reviewed ? "Saved for the next visit." : "No website has been opened.";
  const plan = draft.organization;
  const many = plan?.mode === "many";
  const suggest = !plan && suggestSplit(text.value);
  el("offer").hidden = !hasText;
  el("offer").classList.toggle("notice", Boolean(plan || suggest));
  if (many) {
    const count = plan.groups.length;
    const hint = plan.needsReview || coverage(plan).length ? "Review before saving." : "The terminal still builds one test.";
    el("offer-hint").textContent = `${count} scenario${count === 1 ? "" : "s"} planned. ${hint}`;
    el("organize").textContent = draft.reviewed ? "Edit scenarios" : "Review scenarios";
  } else {
    el("offer-hint").textContent = suggest ? "Several checks? Group them or keep one test." : "Optional · One test";
    el("organize").textContent = "Organize scenarios";
  }
}

function render() {
  const { reviewed, generated, split, screens } = draft;
  const editing = Boolean(draft.organization?.editing);
  el("planner").hidden = editing;
  el("organizer").hidden = !editing;
  if (editing) {
    checklist = true;
    document.querySelector("h1").textContent = "How would you like to test this PBI?";
    showOrganizer(draft, noteChanges, finishOrganization);
    return;
  }
  number.readOnly = Boolean(draft.revision || writing);
  text.readOnly = Boolean(reviewed || split || generated);
  el("locked").hidden = !split && !generated;
  el("heading").textContent = reviewed ? "Screen checklist" : "Plan screens";
  el("hint").textContent = reviewed ? "Visit these screens in order. This plan is not a test result."
    : "Check the suggested screens, then edit their names and order.";
  el("add").hidden = reviewed;
  el("finish").textContent = reviewed ? "Edit checklist" : "Save checklist →";
  el("ready").hidden = !reviewed;
  if (reviewed) {
    const practice = isPractice(text.value);
    const ready = draft.practice?.every(entry => entry?.controls);
    el("practice").hidden = false;
    el("prepare").hidden = !ready;
    el("prepare").classList.add("primary");
    el("resume-run").hidden = true;
    el("practice").classList.toggle("primary", !ready);
    el("practice").textContent = ready ? "Revisit screens" : "Confirm screens";
    el("finish").classList.toggle("primary", false);
    el("ready").querySelector("h3").textContent = ready
      ? "Screens confirmed"
      : practice ? "Ready to confirm screens" : generated ? "Checklist saved · confirm screens next" : "Ready to confirm screens";
    el("instructions").textContent = ready
      ? "Prepare or review the test for these screens."
      : practice
      ? "Opens a practice window beside this guide. Keep it open and confirm each screen from here."
      : "Opens one real browser window beside this guide. Keep it open, navigate there for each screen, and confirm here. Sites cannot be embedded inside QABridge.";
    el("command").hidden = true;
    el("command").textContent = `node src/cli.js ${number.value}`;
    if (ready && !dirty) showSavedRun(draft);
  } else el("finish").classList.add("primary");
  rows.replaceChildren();
  screens.forEach((name, i) => {
    const row = el("row").content.firstElementChild.cloneNode(true);
    row.querySelector(".ordinal").textContent = i + 1;
    const input = row.querySelector("input");
    input.setAttribute("aria-label", `Screen ${i + 1}`);
    input.value = input.title = name;
    input.readOnly = reviewed;
    input.oninput = () => {
      draft.screens[i] = input.title = input.value;
      if (draft.practice) draft.practice[i] = null;
      if (draft.organization) draft.organization.needsReview = true;
      draft.manual = true;
      noteChanges();
      showCount();
    };
    row.querySelector(".tools").hidden = reviewed;
    for (const button of row.querySelectorAll("button")) {
      const action = button.dataset.action;
      const remove = action === "remove";
      const next = i + (action === "up" ? -1 : 1);
      const label = remove ? `Remove screen ${i + 1}` : `Move screen ${i + 1} ${action}`;
      button.title = label;
      button.setAttribute("aria-label", label);
      button.disabled = !remove && (next < 0 || next >= screens.length);
      button.onclick = () => {
        changeScreen(draft.organization, i, remove ? null : next);
        if (draft.practice) {
          const [entry] = draft.practice.splice(i, 1);
          if (!remove) draft.practice.splice(next, 0, entry);
        }
        const [value] = screens.splice(i, 1);
        if (!remove) screens.splice(next, 0, value);
        listChanged(remove ? Math.min(i, screens.length - 1) : next);
      };
    }
    rows.append(row);
  });
  showCount();
}

function listChanged(index) {
  draft.manual = true;
  noteChanges();
  render();
  (rows.children[index]?.querySelector("input") ?? el("add")).focus();
}

number.oninput = () => {
  noteChanges();
  if (!text.value && !draft.screens.length) dirty = false;
};
// Do not create a folder for a partial number when the tester pastes the work item first.
number.onblur = () => {
  if (!number.readOnly && dirty) noteChanges();
};
number.onkeydown = event => {
  if (event.key === "Enter") text.focus();
};
text.oninput = () => {
  draft.practice = undefined;
  if (draft.organization) draft.organization.needsReview = true;
  if (draft.manual) draft.stale = true;
  else draft.screens = suggestScreens(text.value);
  noteChanges();
  render();
};
el("add").onclick = () => {
  changeScreen(draft.organization);
  draft.practice?.push(null);
  listChanged(draft.screens.push("") - 1);
};
el("sample").onclick = () => {
  text.value = example;
  text.oninput();
  if (!number.value) number.focus();
};

function ask(dialog) {
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise(resolve => dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true }));
}

el("refresh").onclick = async () => {
  const options = el("options");
  options.replaceChildren();
  const existing = new Set(draft.screens.map(name => name.trim().toLowerCase()));
  const suggestions = suggestScreens(text.value).filter(name => !existing.has(name.toLowerCase()));
  if (!suggestions.length) {
    draft.stale = false;
    noteChanges();
    showCount();
    el("hint").textContent = "No new suggestions. You can still add any missing screen.";
    return;
  }
  for (const name of suggestions) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = name;
    input.checked = true;
    label.append(input, name);
    options.append(label);
  }
  if (await ask(el("suggestions")) !== "add") return;
  const chosen = Array.from(options.querySelectorAll(":checked"), input => input.value);
  if (draft.screens.length + chosen.length > 100) return error("Select fewer screens. A checklist can hold 100 screens.");
  draft.stale = false;
  const index = draft.screens.length;
  for (const name of chosen) {
    changeScreen(draft.organization);
    draft.practice?.push(null);
  }
  draft.screens.push(...chosen);
  listChanged(index);
};

function validChecklist() {
  if (!validNumber() || exists()) {
    error(exists() ? "Open the existing PBI or use another number." : "Enter a numeric PBI number.");
    number.focus();
    return;
  }
  if (!text.value.trim()) {
    error("Paste the work item before saving the checklist.");
    text.focus();
    return;
  }
  const blank = draft.screens.findIndex(name => !name.trim());
  if (blank >= 0 || !draft.screens.length) {
    error("Add at least one screen and give each screen a name.");
    (rows.children[blank]?.querySelector("input") ?? el("add")).focus();
    return;
  }
  return true;
}

el("organize").onclick = () => {
  if (!validChecklist()) return;
  const lines = checkLines(text.value, draft.acceptance);
  if (!draft.organization) draft.organization = createOrganization(lines, draft.screens);
  else {
    refreshChecks(draft.organization, lines);
    draft.organization.editing = true;
    draft.organization.mode = "many";
  }
  draft.manual = true;
  draft.reviewed = false;
  noteChanges();
  render();
  document.querySelector("h1").focus();
};

function finishOrganization(finish) {
  const plan = draft.organization;
  plan.editing = false;
  if (finish && plan.mode === "many") plan.needsReview = false;
  render();
  document.querySelector("h1").focus();
  if (finish) el("finish").click();
  else noteChanges();
}

el("finish").onclick = async () => {
  if (!validChecklist()) return;
  const finish = !draft.reviewed;
  const plan = draft.organization;
  if (finish && plan?.mode === "many" && (plan.needsReview || coverage(plan).length)) {
    el("organize").click();
    return;
  }
  draft.reviewed = finish;
  draft.stale = false;
  noteChanges();
  render();
  el("finish").disabled = true;
  el("practice").disabled = true;
  await save();
  el("practice").disabled = false;
  el("finish").disabled = false;
  if (dirty && finish) {
    draft.reviewed = false;
    render();
  }
};

el("practice").onclick = () => {
  const title = document.querySelector("h1");
  document.querySelector(".files").hidden = true;
  el("planner").hidden = true;
  el("visit").hidden = false;
  title.textContent = "Confirm screens";
  title.focus();
  beginVisit(draft, request, noteChanges, review => {
    el("visit").hidden = true;
    document.querySelector(".files").hidden = false;
    render();
    title.focus();
    if (review) prepareReview();
  });
};

async function showSavedRun(item) {
  const { id, revision } = item;
  try {
    const data = await request("review", { id, revision, action: "load" });
    if (draft !== item || draft.revision !== revision || dirty || !data.approved || !data.preview.code) return;
    el("ready").querySelector("h3").textContent = "Approved test";
    el("instructions").textContent = "Run the saved test or revisit a previous result.";
    el("resume-run").hidden = false;
    el("prepare").classList.remove("primary");
  } catch {
    // Review stays available to explain any problem with the saved reply.
  }
}

async function prepareReview(resume = false) {
  const title = document.querySelector("h1");
  const files = document.querySelector(".files");
  const planner = el("planner");
  files.inert = planner.inert = true;
  try {
    await save();
    if (dirty) return;
    const { id, revision } = draft;
    const review = (action, reply) => request("review", { id, revision, action, reply });
    const data = await review("load");
    const openRun = async result => {
      const run = (action, options) => request("run", { ...options, action, id, revision, version: result.version });
      const history = await run("history");
      el("review").hidden = true;
      el("run").hidden = false;
      title.textContent = "Run & results";
      showRuns(result.preview.cases, history, run, () => {
        el("run").hidden = true;
        el("review").hidden = false;
        title.textContent = "Review the test";
        title.focus();
      });
      title.focus();
    };
    showReview(draft.text, data, review, openRun, () => {
      files.hidden = planner.hidden = false;
      el("review").hidden = true;
      status(`PBI ${id} · Saved locally`, true);
      render();
      title.focus();
    });
    files.hidden = planner.hidden = true;
    el("review").hidden = false;
    title.textContent = "Review the test";
    title.focus();
    status(`PBI ${id} · ${isPractice(draft.text) ? "Practice" : "Confirm → Review"}`);
    if (resume && data.approved && data.preview.code) await openRun(data);
  } catch (reason) {
    error(reason.message);
  } finally {
    files.inert = planner.inert = false;
  }
}
el("prepare").onclick = () => prepareReview();
el("resume-run").onclick = () => prepareReview(true);

async function showRecordedTest(item) {
  const { id, revision } = item;
  try {
    const result = await request("record", { action: "load", id, revision });
    if (item !== draft || revision !== draft.revision || dirty || !result) return;
    el("saved-journey").hidden = false;
    el("start-record").classList.remove("primary");
    el("saved-title").textContent = result.target === "parabank" ? "Saved manual case" : "Saved recording";
    el("saved-summary").textContent = `${result.visits.length} recorded steps · ${result.checks.length} checks. No need to confirm screens again.`;
    el("saved-record").textContent = result.approved
      ? result.target === "parabank" ? "Open saved ParaBank case →" : "Open approved recording →"
      : "Review changed recording";
  } catch (reason) {
    if (item === draft && !dirty) error(reason.message);
  }
}

async function beginRecording(action) {
  if (!validNumber() || exists()) {
    error("Enter an unused PBI number or open the existing PBI.");
    return number.focus();
  }
  const planner = el("planner");
  const files = document.querySelector(".files");
  planner.inert = files.inert = true;
  try {
    await save();
    if (dirty || !draft.revision) return;
    const authorized = el("bank-authorized").checked;
    const approvedLabels = el("allow-labels").checked ? labels : null;
    el("allow-labels").checked = false;
    el("bank-authorized").checked = false;
    if (recordingTarget(draft.text) === "parabank") el("start-record").disabled = true;
    const initial = await request("record", {
      action, id: draft.id, revision: draft.revision, authorized, labels: approvedLabels,
      omitCorrections: el("broken-portal").checked,
    });
    if (!initial) throw new Error("Reopen the PBI to check the saved recording.");
    planner.hidden = files.hidden = true;
    el("broken-portal").checked = false;
    status(`PBI ${draft.id} · ${initial.target === "parabank" ? "ParaBank demo" : "Staff portal trial"}`);
    showRecording(draft, initial, request, () => {
      files.hidden = false;
      status(`PBI ${draft.id} · Saved locally`, true);
      render();
    });
  } catch (reason) {
    error(reason.message);
  } finally {
    planner.inert = files.inert = false;
  }
}
el("start-record").onclick = () => beginRecording("start");
el("bank-authorized").onchange = () => { el("start-record").disabled = !el("bank-authorized").checked; };
el("saved-record").onclick = () => beginRecording("load");

async function switchPbi(id) {
  const controls = [document.querySelector("header"), document.querySelector("main")];
  for (const control of controls) control.inert = true;
  try {
    await save();
    if (dirty && await ask(el("discard")) !== "leave") return;
    const next = id ? await request("open", id) : fresh();
    dirty = false;
    draft = next;
    checklist = false;
    number.value = draft.id;
    text.value = draft.text;
    el("existing").hidden = true;
    status(id ? `PBI ${id} · Opened` : "Local draft", Boolean(id));
    error();
    render();
  } catch (reason) {
    error(reason.message);
  } finally {
    for (const control of controls) control.inert = false;
    if (!id && !dirty) number.focus();
  }
}

picker.onchange = () => {
  const id = picker.value;
  picker.value = "";
  if (id) switchPbi(id);
};
el("load").onclick = () => switchPbi(number.value);
el("new").onclick = () => switchPbi("");
window.addEventListener("beforeunload", event => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = true;
  }
});
try {
  for (const id of await request("list")) picker.add(new Option(`PBI ${id}`, id));
} catch (reason) {
  error(reason.message);
}
render();
