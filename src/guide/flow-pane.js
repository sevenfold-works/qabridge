const el = id => document.getElementById(id);
const show = (id, visible = true) => { el(id).hidden = !visible; };
let busy = false;
let editing = false;
let timer;
let current = null;

async function call(action, arg = {}) {
  const { value, error } = await window.guide("flow", { action, ...arg });
  if (error) throw new Error(error);
  return value;
}

async function perform(task) {
  if (busy) return;
  busy = el("flow").inert = true;
  el("flow-error").textContent = "";
  try {
    await task();
  } catch (error) {
    el("flow-error").textContent = error.message;
    el("flow-error").scrollIntoView({ block: "nearest" });
  } finally {
    busy = el("flow").inert = false;
  }
}

const seconds = ms => `${Math.round(ms / 1000)} s`;

let chosen = new Set();

async function loadRecordings(select) {
  const items = await call("list");
  if (select) chosen.add(select);
  chosen = new Set([...chosen].filter(name => items.some(item => item.name === name)));
  if (!chosen.size && items[0]) chosen.add(items[0].name);
  if (!items.length) {
    const none = document.createElement("p");
    none.className = "note";
    none.textContent = "No recordings yet.";
    el("rec-list").replaceChildren(none);
    return;
  }
  el("rec-list").replaceChildren(...items.map(item => {
    const row = document.createElement("div");
    row.className = "rec-row";
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = item.name;
    box.checked = chosen.has(item.name);
    box.onchange = () => { if (box.checked) chosen.add(item.name); else chosen.delete(item.name); };
    const text = document.createElement("span");
    const when = `${item.name.slice(4, 8)}-${item.name.slice(8, 10)}-${item.name.slice(10, 12)} ${item.name.slice(13, 15)}:${item.name.slice(15, 17)}`;
    text.textContent = `${when} · ${new URL(item.start).host}${item.note ? ` · ${item.note}` : ""}`;
    const detail = document.createElement("small");
    detail.textContent = `${item.screens} screens · ${item.steps} steps over ${seconds(item.durationMs)} · starts at ${item.start}`;
    text.append(detail);
    if (item.usedBy.length) {
      const used = document.createElement("small");
      used.textContent = `Used by PBI ${item.usedBy.join(", ")}`;
      text.append(used);
    }
    label.append(box, text);
    // Two clicks each: the first asks, the second does it.
    const act = (name, ask, action) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-button";
      button.textContent = name;
      let timer;
      button.onclick = () => {
        if (button.dataset.sure !== "yes") {
          button.dataset.sure = "yes";
          button.textContent = ask;
          timer = setTimeout(() => { button.dataset.sure = ""; button.textContent = name; }, 5000);
          return;
        }
        clearTimeout(timer);
        perform(async () => {
          chosen.delete(item.name);
          await call(action, { names: [item.name] });
          await loadRecordings();
        });
      };
      return button;
    };
    const buttons = document.createElement("div");
    buttons.className = "rec-actions";
    buttons.append(
      act("Archive", "Sure? Moves it aside", "archive"),
      act("Delete", "Delete forever?", "delete"),
    );
    const remove = buttons;
    row.append(label, remove);
    return row;
  }));
}

const recordings = () => {
  const list = [...chosen];
  if (!list.length) throw new Error("Record your exploration first, or tick a recording.");
  return list;
};

function live(status) {
  show("rec-live", status.recording);
  el("rec-start").disabled = status.recording;
  el("rec-live").classList.toggle("paused", status.paused);
  el("rec-state").textContent = status.paused ? "Paused" : "Recording";
  el("rec-pause").textContent = status.paused ? "Resume" : "Pause";
  el("rec-count").textContent = `${seconds(status.elapsedMs)} · ${status.steps} steps · ${status.screens} screens`;
  clearTimeout(timer);
  if (status.recording) {
    timer = setTimeout(async () => {
      try { if (!busy) live(await call("status")); else live(status); } catch { /* next poll */ }
    }, 1000);
  } else if (status.saved !== undefined) {
    loadRecordings(status.saved).catch(() => {});
    if (!status.saved) el("flow-error").textContent = "Nothing was recorded. Open a page in the recording window and try again.";
  }
}

el("rec-start").onclick = () => perform(async () => live(await call("start", { url: el("start-url").value, note: el("rec-note").value })));
el("rec-pause").onclick = () => perform(async () => live(await call(el("rec-pause").textContent === "Pause" ? "pause" : "resume")));
el("rec-stop").onclick = () => perform(async () => live(await call("stop")));
el("rec-discard").onclick = () => perform(async () => live({ ...(await call("discard")), saved: undefined }));

function draw(state) {
  current = state;
  const handoff = Boolean(state.handoff);
  show("handoff-ready", handoff);
  if (handoff) {
    show("step-handoff");
    el("handoff-path").textContent = `Saved as ${state.handoffPath}.`;
    el("handoff-text").textContent = state.handoff;
    el("suggested-pbi").textContent = state.suggested || "";
    el("handoff-consent").checked = false;
    el("handoff-copy").disabled = true;
    el("handoff-copy").textContent = "Copy handoff";
    if (state.reply && !el("flow-reply").value) el("flow-reply").value = state.reply;
  }
  show("step-review", Boolean(state.plan));
  el("review-doc-path").textContent = state.reviewPath ? `Saved as ${state.reviewPath}.` : "";
  drawSteps(state.plan ?? []);
  if (state.clickDelayMs !== undefined && state.clickDelayMs !== null) el("click-delay").value = state.clickDelayMs;
  show("review-output", Boolean(state.case));
  el("flow-case").textContent = state.case ?? "";
  el("flow-csv-path").textContent = state.csvPath ? `Azure DevOps import file: ${state.csvPath}` : "";
  el("flow-spec").textContent = state.spec ?? "No script. Read Gaps in the test case, correct the reply and build again.";
  el("flow-spec-path").textContent = state.specPath ? `Saved as ${state.specPath}.` : "";
  el("flow-approve").hidden = !state.spec || state.approved;
  show("step-run", state.approved);
  show("step-pad", Boolean(state.approved && state.pad));
  el("flow-pad").textContent = state.pad ?? "";
  el("flow-pad-path").textContent = state.padPath ? `Saved as ${state.padPath}.` : "";
  const shared = state.padShared || [];
  el("flow-pad-shared").textContent = shared.length
    ? `Shared ${shared.map(item => `${item.name} at ${item.path}${item.reused ? " (reuse this; it was already generated)" : ""}`).join(". ")}. Paste each shared file into a PAD subflow with that name before you paste the main flow.`
    : "";
  el("pad-copy").textContent = "Copy PAD flow";
  el("run-verdict").textContent = state.result ? state.result.split("\n").find(l => l.startsWith("Result:")) ?? "" : "";
  el("run-verdict").className = /passed/.test(el("run-verdict").textContent) ? "passed" : /failed/.test(el("run-verdict").textContent) ? "failed" : "";
}

// The tester's list. Numbers count kept steps only, matching the test case.
function actionText(step) {
  const ops = Array.isArray(step.do) ? step.do : [];
  return ops
    .filter(op => ["open", "hover", "click", "dblclick", "drag", "press", "dialog", "fill", "choose", "back", "forward", "wait"].includes(op.op))
    .map(op => {
      if (op.op === "open") return `Open ${op.url}`;
      if (op.op === "wait") return `Wait ${op.ms} ms`;
      if (op.op === "back" || op.op === "forward") return op.op === "back" ? "Go back" : "Go forward";
      if (op.op === "press") return `Press ${op.key}`;
      if (op.op === "dialog") return `${op.action} dialog`;
      if (op.op === "drag") return `drag ${op.name || ""} to ${op.toName || ""}`.trim();
      if (op.op === "fill" || op.op === "choose") return `${op.op} ${op.role || "field"} ${op.name || ""}`.trim();
      return `${op.op} ${op.role || ""} ${op.name || ""}`.trim();
    })
    .join(", ");
}

function stepItem(step) {
  const li = document.createElement("li");
  li.dataset.id = step.id;
  const keep = document.createElement("input");
  keep.type = "checkbox";
  keep.checked = step.keep;
  keep.setAttribute("aria-label", "Keep this step");
  const num = document.createElement("span");
  num.className = "num";
  const text = document.createElement("input");
  text.type = "text";
  text.maxLength = 300;
  text.value = step.text;
  text.setAttribute("aria-label", "Step");
  const move = (label, delta) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "icon";
    button.textContent = label;
    button.setAttribute("aria-label", delta < 0 ? "Move up" : "Move down");
    button.onclick = () => {
      const other = delta < 0 ? li.previousElementSibling : li.nextElementSibling;
      if (!other) return;
      if (delta < 0) other.before(li); else other.after(li);
      changed();
      button.focus();
    };
    return button;
  };
  const row = document.createElement("div");
  row.className = "row";
  const insert = (label, aria, fill) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "icon";
    button.textContent = label;
    button.setAttribute("aria-label", aria);
    button.onclick = () => {
      const next = stepItem({ id: "", text: fill, keep: true, source: "tester", check: step.check === true && label === "⧉" });
      li.after(next);
      changed();
      next.querySelector("input[type=text]").focus();
    };
    return button;
  };
  const handle = document.createElement("span");
  handle.className = "handle";
  handle.textContent = "⠿";
  handle.title = "Drag to move";
  handle.addEventListener("mousedown", event => {
    if (event.button !== 0) return;
    event.preventDefault();
    li.classList.add("dragging");
    const moveTo = clientY => {
      const rows = [...el("flow-steps").children].filter(row => row !== li);
      const next = rows.find(row => clientY < row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2);
      if (next) next.before(li);
      else el("flow-steps").append(li);
    };
    const onMove = move => moveTo(move.clientY);
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      li.classList.remove("dragging");
      changed();
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  });
  row.append(handle, keep, num, text, move("↑", -1), move("↓", 1), insert("+", "Add a step below", ""), insert("⧉", "Copy this step below", step.text));
  if (step.source === "tester") {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "icon";
    remove.textContent = "✕";
    remove.setAttribute("aria-label", "Remove this step");
    remove.onclick = () => { li.remove(); changed(); };
    row.append(remove);
  }
  const meta = document.createElement("small");
  meta.textContent = [
    step.source === "copilot" ? (step.id.startsWith("A") ? "Added by Copilot" : "From Copilot") : step.source === "tester" ? "Added by you" : "",
    step.reason ? `Copilot: ${step.reason}` : "",
    step.note ?? "",
    step.url ? `On ${step.heading || step.url}` : "",
    actionText(step),
  ].filter(Boolean).join(" · ");
  const problem = document.createElement("small");
  problem.className = "issue";
  li.append(row, meta);
  // What the recording showed after this step. Ticking it makes it an expected result you approve.
  const lands = step.lands;
  if (lands?.heading) {
    const seen = document.createElement("label");
    seen.className = "seen";
    const tick = document.createElement("input");
    tick.type = "checkbox";
    tick.className = "check";
    tick.checked = step.check === true && !lands.newTab;
    tick.disabled = Boolean(lands.newTab);
    const words = document.createElement("span");
    words.textContent = lands.newTab
      ? `Seen when recorded: heading "${lands.heading}" in a new tab. The test opens that tab and checks any section your PBI names there.`
      : `Seen when recorded: heading "${lands.heading}". Tick to check it as an expected result.`;
    seen.append(tick, words);
    li.append(seen);
  }
  li.append(problem);
  return li;
}

function renumber() {
  let n = 0;
  for (const li of el("flow-steps").children) {
    const kept = li.querySelector(".row input[type=checkbox]").checked;
    li.classList.toggle("dropped", !kept);
    li.querySelector(".num").textContent = kept ? `${++n}.` : "–";
  }
}

function changed() {
  renumber();
  for (const issue of el("flow-steps").querySelectorAll(".issue")) issue.textContent = "";
  if (current?.case) {
    show("review-output", false);
    el("build-summary").textContent = "Steps changed. Build the test case again.";
    el("build-problem").textContent = "";
  }
}

function drawSteps(plan) {
  el("flow-steps").replaceChildren(...plan.map(stepItem));
  renumber();
}

function editedSteps() {
  return [...el("flow-steps").children].map(li => ({
    id: li.dataset.id,
    text: li.querySelector("input[type=text]").value,
    keep: li.querySelector(".row input[type=checkbox]").checked,
    check: Boolean(li.querySelector(".check")?.checked),
  }));
}

function markIssues(issues) {
  const kept = [...el("flow-steps").children].filter(li => li.querySelector(".row input[type=checkbox]").checked);
  for (const { number, message } of issues) {
    const issue = kept[number - 1]?.querySelector(".issue");
    if (issue) issue.textContent = message;
  }
}

el("flow-steps").addEventListener("change", changed);
el("flow-steps").addEventListener("input", event => { if (event.target.type === "text") changed(); });
el("step-add").onclick = () => {
  const li = stepItem({ id: "", text: "", keep: true, source: "tester" });
  el("flow-steps").append(li);
  changed();
  li.querySelector("input[type=text]").focus();
};
el("step-all").onclick = () => {
  for (const box of el("flow-steps").querySelectorAll(".row input[type=checkbox]")) box.checked = true;
  changed();
};
el("step-none").onclick = () => {
  for (const box of el("flow-steps").querySelectorAll(".row input[type=checkbox]")) box.checked = false;
  changed();
};

// Looking up a saved PBI must not lock the page while the tester keeps typing.
let opened = "";
el("flow-number").onchange = async () => {
  const id = el("flow-number").value.trim();
  if (id === opened) return;
  el("flow-error").textContent = "";
  if (!/^\d{1,15}$/.test(id)) {
    el("flow-error").textContent = "Use digits only for the PBI number.";
    return;
  }
  let state;
  try {
    state = await call("open", { id });
  } catch (error) {
    el("flow-error").textContent = error.message;
    return;
  }
  if (el("flow-number").value.trim() !== id) return;
  opened = id;
  editing = false;
  show("flow-editing", false);
  el("flow-text").readOnly = state.saved;
  show("flow-saved", state.saved);
  if (state.saved) el("flow-text").value = state.text;
  else el("flow-text").readOnly = false;
  for (const step of ["step-handoff", "step-review", "step-run", "step-pad"]) show(step, false);
  el("flow-reply").value = "";
  el("show-steps").hidden = true;
  if (el("step-progress").open) el("step-progress").close();
  draw(state);
};

el("flow-edit").onclick = () => {
  editing = true;
  el("flow-text").readOnly = false;
  show("flow-saved", false);
  show("flow-editing", true);
  el("flow-text").focus();
};

el("flow-continue").onclick = () => perform(async () => {
  const list = recordings();
  const id = el("flow-number").value.trim();
  if (id !== opened) await el("flow-number").onchange();
  const choices = await call("screens", { id, text: el("flow-text").value, recordings: list, replace: editing });
  el("flow-text").readOnly = !editing;
  el("flow-screens").replaceChildren(...choices.map(choice => {
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = choice.url;
    box.checked = choice.keep;
    const text = document.createElement("span");
    text.textContent = choice.heading || choice.url;
    const detail = document.createElement("small");
    detail.textContent = `${choice.url} · ${choice.controls} controls${choice.acted ? " · you acted here" : ""}`;
    text.append(detail);
    label.append(box, text);
    return label;
  }));
  show("step-handoff");
  el("step-handoff").scrollIntoView({ block: "start" });
});

el("flow-handoff").onclick = () => perform(async () => {
  const keep = [...el("flow-screens").querySelectorAll("input:checked")].map(box => box.value);
  const state = await call("handoff", { id: el("flow-number").value.trim(), text: el("flow-text").value, recordings: recordings(), keep, replace: editing });
  editing = false;
  show("flow-editing", false);
  show("flow-saved", true);
  el("flow-text").readOnly = true;
  el("flow-reply").value = "";
  draw(state);
  loadRecordings().catch(() => {});
  if (state.moved) el("handoff-path").textContent += ` Earlier files were moved to ${state.moved}.`;
});

el("handoff-consent").onchange = () => { el("handoff-copy").disabled = !el("handoff-consent").checked; };
el("handoff-copy").onclick = () => perform(async () => {
  if (!el("handoff-consent").checked) return;
  await navigator.clipboard.writeText(current.handoff);
  el("handoff-copy").textContent = "Copied";
});

el("flow-read").onclick = () => perform(async () => {
  const state = await call("reply", { id: el("flow-number").value.trim(), raw: el("flow-reply").value });
  draw(state);
  el("build-summary").textContent = "";
  el("build-problem").textContent = "";
  el("step-review").scrollIntoView({ block: "start" });
});

el("review-export").onclick = () => perform(async () => {
  draw(await call("exportDoc", { id: el("flow-number").value.trim() }));
});
el("review-upload").onchange = () => perform(async () => {
  const file = el("review-upload").files?.[0];
  el("review-upload").value = "";
  if (!file) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  draw(await call("importDoc", { id: el("flow-number").value.trim(), name: file.name, raw: btoa(bin), base64: true }));
});

el("flow-build").onclick = () => perform(async () => {
  const state = await call("build", { id: el("flow-number").value.trim(), steps: editedSteps(), clickDelayMs: Number(el("click-delay").value) });
  draw(state);
  const s = state.summary;
  el("build-summary").textContent = s ? `${s.steps} steps · ${s.actions} actions · ${s.assertions} automated checks · ${s.issues.length} unresolved` : "";
  el("build-problem").textContent = state.problem ?? "";
  markIssues(s?.issues ?? []);
  el("build-summary").scrollIntoView({ block: "start" });
});

el("flow-approve").onclick = () => perform(async () => {
  draw(await call("approve", { id: el("flow-number").value.trim(), hash: current.hash }));
  el("step-run").scrollIntoView({ block: "start" });
});
el("pad-copy").onclick = () => perform(async () => {
  if (!current?.pad) throw new Error("Build and approve the test case first.");
  await navigator.clipboard.writeText(current.pad);
  el("pad-copy").textContent = "Copied";
});

const markFor = { pass: "✓", fail: "✕", now: "●", wait: "○" };
const wordFor = { pass: "passed", fail: "failed", now: "running", wait: "not run yet" };

function paintSteps(view) {
  const steps = view.steps || [];
  el("step-progress-list").replaceChildren(...steps.map(step => {
    const li = document.createElement("li");
    li.className = step.state;
    const mark = document.createElement("span");
    mark.className = "mark";
    mark.setAttribute("aria-hidden", "true");
    mark.textContent = markFor[step.state] || "○";
    const text = document.createElement("span");
    text.textContent = `${step.n}. ${step.text}`;
    li.setAttribute("aria-label", `Step ${step.n}, ${wordFor[step.state] || "not run yet"}. ${step.text}`);
    li.append(mark, text);
    return li;
  }));
  const failed = steps.some(step => step.state === "fail");
  const runningNow = steps.some(step => step.state === "now");
  el("step-progress-note").textContent = !view.done
    ? (!view.live ? "Build the test case again to watch each step. This run shows the result at the end."
      : runningNow ? "A green check is a finished step. The dot is the step running now."
      : "Every kept step finished. Waiting for the run to close.")
    : view.outcome === "passed" ? "Every kept step finished."
    : failed ? "The run stopped on the red step. Earlier steps finished."
    : view.outcome === "failed" && view.live ? "The run failed after the last step."
    : view.outcome === "failed" ? "The run failed. Build the test case again to see which step stopped."
    : "The test did not run.";
  el("show-steps").hidden = steps.length === 0;
}

el("show-steps").onclick = () => {
  if (!el("step-progress").open) el("step-progress").showModal();
};

el("flow-run").onclick = () => perform(async () => {
  el("run-verdict").textContent = "Running…";
  el("run-verdict").className = "";
  el("run-log").textContent = "";
  show("run-log-view", false);
  let view = await call("run", { id: el("flow-number").value.trim(), headed: el("run-headed").checked });
  paintSteps(view);
  if ((view.steps || []).length && !el("step-progress").open) el("step-progress").showModal();
  while (!view.done) {
    await new Promise(resolve => setTimeout(resolve, 400));
    view = await call("progress");
    paintSteps(view);
  }
  if (view.id) draw(view);
  if (!view.outcome) el("run-verdict").textContent = view.notes || "The test did not run.";
  el("run-log").textContent = [view.notes, view.output].filter(Boolean).join("\n\n");
  show("run-log-view", Boolean(el("run-log").textContent));
});

const secretName = name => /PASSWORD|SECRET|TOKEN|KEY/.test(name);
const currentPbi = () => (/^\d{1,15}$/.test(el("flow-number").value.trim()) ? el("flow-number").value.trim() : "");

function valueRow(entry) {
  const row = document.createElement("div");
  row.className = "run-value";
  const name = document.createElement("input");
  name.type = "text";
  name.className = "run-name";
  name.value = entry.name;
  name.readOnly = entry.locked === true;
  name.spellCheck = false;
  name.autocomplete = "off";
  name.maxLength = 42;
  name.setAttribute("aria-label", "Value name");
  const value = document.createElement("input");
  value.className = "run-value-input";
  value.value = entry.value;
  value.spellCheck = false;
  value.autocomplete = "new-password";
  value.maxLength = 500;
  value.setAttribute("aria-label", `Value for ${entry.name || "a new name"}`);
  const typed = () => {
    value.type = el("run-values-show").checked || !secretName(name.value.trim()) ? "text" : "password";
    value.setAttribute("aria-label", `Value for ${name.value.trim() || "a new name"}`);
  };
  name.addEventListener("input", typed);
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "text-button";
  remove.textContent = "Remove";
  remove.hidden = entry.locked === true;
  remove.onclick = () => row.remove();
  row.append(name, value, remove);
  typed();
  return row;
}

async function openRunValues() {
  const pbi = currentPbi();
  const { value, error } = await window.guide("vars", { action: "list", pbi });
  if (error) throw new Error(error);
  el("run-values-note").textContent = pbi
    ? `For PBI ${pbi}. Saved as QA_USER_ID_${pbi} and QA_PASSWORD_${pbi}, so other PBIs keep their own sign-in. Leave these blank to use the shared values.`
    : "Enter a PBI number first to keep that work item's sign-in separate. These shared values are used when a PBI has none of its own.";
  el("run-values-error").textContent = "";
  el("run-values-show").checked = false;
  el("run-value-list").replaceChildren(...value.entries.map(valueRow));
  el("run-values").showModal();
  el("run-value-list").querySelector(".run-value-input")?.focus();
}

el("run-value-add").onclick = () => {
  const row = valueRow({ name: "QA_", value: "" });
  el("run-value-list").append(row);
  row.querySelector(".run-name").focus();
};
el("run-values-show").onchange = () => {
  for (const row of el("run-value-list").children) row.querySelector(".run-name").dispatchEvent(new Event("input"));
};
el("run-values-cancel").onclick = () => el("run-values").close();
el("run-values-save").onclick = () => perform(async () => {
  const entries = [...el("run-value-list").children].map(row => ({
    name: row.querySelector(".run-name").value.trim(),
    value: row.querySelector(".run-value-input").value,
  }));
  const { value, error } = await window.guide("vars", { action: "save", pbi: currentPbi(), entries });
  if (error) {
    el("run-values-error").textContent = error;
    return;
  }
  el("run-values").close();
  if (/Set QA_USER_ID/.test(el("run-verdict").textContent)) {
    el("run-verdict").textContent = "Run values saved. Run the test again.";
    el("run-verdict").className = "";
  }
  el("run-value-list").replaceChildren(...value.entries.map(valueRow));
});
async function startNextPbi() {
  const status = await call("status");
  if (status.recording) throw new Error("Stop the recording before starting the next PBI.");
  opened = "";
  editing = false;
  current = null;
  el("flow-number").value = "";
  el("flow-text").value = "";
  el("flow-text").readOnly = false;
  el("flow-reply").value = "";
  show("flow-saved", false);
  show("flow-editing", false);
  show("step-handoff", false);
  show("step-review", false);
  show("step-run", false);
  show("step-pad", false);
  el("flow-screens").replaceChildren();
  el("build-summary").textContent = "";
  el("build-problem").textContent = "";
  el("step-pbi").scrollIntoView({ block: "start" });
}

async function goToNextPbi() {
  await perform(startNextPbi);
  if (!el("flow-error").textContent) el("flow-number").focus();
}

el("next-pbi").onclick = () => goToNextPbi();
el("next-pbi-run").onclick = () => goToNextPbi();
el("next-pbi-pad").onclick = () => goToNextPbi();
el("open-run-values").onclick = () => perform(openRunValues);
el("open-run-values-run").onclick = () => perform(openRunValues);

el("open-planner").onclick = () => document.body.classList.remove("flow-mode");
el("close-planner").onclick = () => document.body.classList.add("flow-mode");

function bindTabs() {
  for (const tabs of document.querySelectorAll(".tabs")) {
    const list = tabs.querySelector("[role=tablist]");
    const buttons = [...list.querySelectorAll("[role=tab]")];
    const showTab = (button, open) => {
      for (const tab of buttons) {
        const selected = open && tab === button;
        tab.setAttribute("aria-selected", selected ? "true" : "false");
        el(tab.getAttribute("aria-controls")).hidden = !selected;
      }
    };
    list.addEventListener("click", event => {
      const button = event.target.closest("[role=tab]");
      if (!button || !list.contains(button)) return;
      showTab(button, button.getAttribute("aria-selected") !== "true");
    });
    list.addEventListener("keydown", event => {
      const index = buttons.indexOf(document.activeElement);
      if (index < 0) return;
      let next = index;
      if (event.key === "ArrowRight") next = (index + 1) % buttons.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + buttons.length) % buttons.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = buttons.length - 1;
      else return;
      event.preventDefault();
      buttons[next].focus();
      showTab(buttons[next], true);
    });
  }
}
bindTabs();

loadRecordings().catch(error => { el("flow-error").textContent = error.message; });
// A reloaded page must pick up a recording that is still open.
call("status").then(status => { if (status.recording) live(status); }).catch(() => {});
