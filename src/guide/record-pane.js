import { showOrganizer } from "./organizer.js";
import { createOrganization, newGroup } from "./scenarios.js";
import { showRuns } from "./run-pane.js";

const el = id => document.getElementById(id);
const write = (id, text) => { el(id).textContent = text; };
function node(tag, text, style = "") {
  const item = document.createElement(tag);
  item.className = style;
  item.textContent = text;
  return item;
}

export function showRecording({ id, revision, text }, initial, request, leave) {
  const panel = el("record-work");
  const title = document.querySelector("h1");
  const bank = initial.target === "parabank";
  write("record-help", bank
    ? "Only approved ParaBank pages are recorded. Use demo data only. You control sign-in and all submissions. Typed values are excluded. Stop here when finished."
    : "Explore in the Staff portal window. Use browser Back after each visit. Stop here when you finish.");
  el("record-code-view").hidden = el("record-groups").hidden = bank;
  const record = (action, options = {}) => request("record", { action, id, revision, ...options });
  let model;
  let timer;
  let busy = false;
  const report = error => write("record-error", error?.message ?? "");
  async function perform(task) {
    if (busy) return;
    busy = panel.inert = true;
    report();
    try {
      await task();
    } catch (error) {
      if (model) draw(model);
      report(error);
    } finally {
      busy = panel.inert = false;
    }
  }
  function live({ paused, count, elapsedMs }) {
    title.textContent = bank ? "Explore ParaBank" : "Explore the Staff portal";
    el("record-live").hidden = false;
    el("record-live").classList.toggle("paused", paused);
    write("record-state", paused ? "Paused" : "Recording");
    write("record-time", `${Math.floor(elapsedMs / 1000)} seconds · ${count} events · ${bank ? "Live demo · Local recording" : "Local only"}`);
    write("pause-record", paused ? "Resume" : "Pause");
    el("pause-record").onclick = () => perform(async () => live(await record(paused ? "resume" : "pause")));
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (model) return;
      if (busy) return live({ paused, count, elapsedMs });
      try {
        const status = await record("status");
        if (!busy && !model && !panel.hidden) live(status);
      } catch (error) { if (!model) report(error); }
    }, 1000);
  }
  const preview = changes => perform(async () => {
    draw(await record("preview", { edits: { ...model.edits, ...changes } }));
  });
  function differences(check) {
    return check.differences ?? check.notes.filter(note => /expected /.test(note) && !note.includes("Heading not recorded"));
  }
  function manualEvidence(row, check, locked) {
    const conflicts = differences(check);
    const status = conflicts.length ? "Different from the PBI" :
      !check.events.length ? "Action not recorded" : check.notes.length ? "Result unclear" : "Evidence recorded";
    row.append(node("p", `${status}${check.events.length ? ` · Events: ${check.events.join(", ")}` : ""}`,
      conflicts.length ? "problem" : check.notes.length ? "uncertain" : "evidence"));
    for (const note of check.notes) {
      if (!note.startsWith("No matching recorded action")) row.append(node("p", note, conflicts.includes(note) ? "problem" : ""));
    }
    if (locked) {
      if (check.linked) row.append(node("p", `Reviewer reference: event ${check.linked}`));
      return;
    }
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Reviewer reference for check ${check.number}`);
    select.add(new Option("Optional · Reference a visit", ""));
    for (const v of model.visits) select.add(new Option(`${v.id} · ${v.heading} · Tab ${v.tab}`, v.id));
    select.value = check.linked ?? "";
    select.onchange = () => {
      const links = { ...model.edits.links };
      if (select.value) links[check.number] = Number(select.value);
      else delete links[check.number];
      preview({ links });
    };
    row.append(select);
  }
  function checkRow(check, locked) {
    const row = node("div", "");
    row.append(node("strong", `Required · ${check.number}`), node("p", check.text));
    if (bank) {
      manualEvidence(row, check, locked);
      return row;
    }
    const expected = check.expected.map(op => op.value).join(" · ");
    row.append(node("p", check.manual ? "Manual check" : `${model.approved ? "Approved" : "Proposed"}: ${expected}`));
    if (check.returns || locked) {
      row.append(node("p", `Observed events: ${check.events.join(", ") || "none"}`));
    } else {
      const select = document.createElement("select");
      select.setAttribute("aria-label", `Observed visit for check ${check.number}`);
      if (!check.events.length) select.add(new Option("Choose a recorded visit", ""));
      for (const visit of model.visits) select.add(new Option(`${visit.id} · ${visit.heading}`, visit.id));
      select.value = check.events[0] ?? "";
      select.onchange = () => preview({ links: { ...model.edits.links, [check.number]: Number(select.value) } });
      row.append(select);
    }
    for (const note of check.notes) row.append(node("p", note, "problem"));
    if (!locked && expected && check.events.length) {
      const label = node("label", "");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = check.manual;
      box.onchange = () => {
        const manual = new Set(model.edits.manual);
        if (box.checked) manual.add(check.number);
        else manual.delete(check.number);
        preview({ manual: [...manual] });
      };
      label.append(box, "Keep this check manual");
      row.append(label);
    }
    return row;
  }
  function draw(data) {
    model = data;
    clearTimeout(timer);
    const { checks, visits, groups, gaps, preview: test, approved, edited } = data;
    const locked = Boolean(approved || edited);
    title.textContent = bank ? "ParaBank · Manual review" : approved ? "Approved test" : "Review the recording";
    el("record-live").hidden = true;
    el("record-review").hidden = false;
    write("record-heading", bank ? "Requirements to verify" : approved ? "Approved checks" : "Proposed checks");
    write("record-status", approved ? `Saved in ${data.path}` :
      bank ? "You can reference a visit for a check. This adds a note, not a pass. Saving won’t repeat any actions." :
      "Compare each requirement with its visit. A difference can be an expected test failure. Manual checks stay separate.");
    el("coverage-summary").hidden = !bank;
    if (bank) {
      const conflicts = checks.filter(c => differences(c).length).length;
      const unclear = checks.filter(c => !differences(c).length && (!c.events.length || c.notes.length)).length;
      write("coverage-summary", `${checks.length - conflicts - unclear} with evidence · ${unclear} missing or unclear · ${conflicts} with differences. These are not test results.` +
        (data.remaining ? ` Review ${data.remaining} other line(s) in the original PBI.` : ""));
    }
    el("capture-notes").hidden = !bank || !gaps.length;
    write("capture-count", `Recording limitations (${gaps.length})`);
    el("capture-list").replaceChildren(...gaps.map(gap => node("p", gap)));
    const manual = checks.filter(c => c.manual).length;
    write("record-summary", bank ? `${visits.length} recorded steps · ${checks.length} recognized checks · Manual only` :
      `${visits.length} visits · ${checks.length - manual} automated requirements · ${manual} manual`);
    el("record-visits").replaceChildren(...visits.map(v => {
      const item = node("li", "");
      const info = node("div", bank ? `Tab ${v.tab} · ${v.heading}` : v.heading);
      info.append(node("p", v.action.type === "click" ? `Clicked ${v.action.value || `${v.action.role} (label withheld)`}` : v.action.type), node("p", v.summary));
      item.append(node("span", v.id, "ordinal"), info);
      return item;
    }));
    el("record-issues").replaceChildren(...[...(bank ? [] : gaps), ...test.cases.flatMap(c => c.issues), ...(data.edits.questions ?? [])]
      .map(issue => node("div", issue)));
    el("record-checks").replaceChildren(...checks.map(c => checkRow(c, locked)));
    write("record-original", text);
    write("record-prompt", data.prompt);
    write("record-names", groups.map(g => g.name).join(" · "));
    write("record-case", test.markdown);
    write("record-code", test.code || "A complete recording and an automated check are needed.");
    write("approve-record", bank ? "Save manual case" : "Approve and save");
    write("record-decision", edited ? "Your saved files changed. They were kept. Record again before running." :
      bank ? approved ? "Saved for manual review." : "Saves observations and recognized checks locally. No automated run." :
      approved ? "Approved · Ready to run" : "Approval saves this version. It does not run it.");
    write("leave-record", locked ? "← Back to PBI" : "← Discard and go back");
    el("record-share").hidden = bank || locked;
    el("revise-record").hidden = !bank || !approved;
    el("record-edit").hidden = el("approve-record").hidden = locked;
    el("record-split").hidden = locked || data.suggested.length < 2;
    el("approve-record").disabled = Boolean(test.gaps || (!bank && !test.code));
    el("run-record").hidden = bank || !approved;
    el("record-consent").checked = false;
    el("record-copy").disabled = true;
  }
  el("record-edit").onclick = () => {
    const screens = [...new Set(model.visits.map(v => v.heading))];
    const plan = createOrganization(model.checks.map(c => c.text), screens);
    plan.groups = model.groups.map(g => ({
      ...newGroup(g.name, plan.screenIds, "Start at the Staff portal."),
      checks: g.checks.map(n => plan.checks[n - 1].id),
    }));
    plan.selected = plan.groups[0].id;
    panel.hidden = true;
    el("organizer").hidden = false;
    title.textContent = "Organize recorded scenarios";
    showOrganizer({ organization: plan, screens, recording: true }, () => {}, apply => {
      el("organizer").hidden = true;
      panel.hidden = false;
      title.textContent = "Review the recording";
      if (!apply) return;
      const groups = plan.mode === "one" ? undefined : plan.groups.map(g => ({
        name: g.name, checks: plan.checks.flatMap((c, i) => g.checks.includes(c.id) ? [i + 1] : []),
      }));
      preview({ groups });
    });
  };
  el("record-split").onclick = () => preview({ groups: model.suggested });
  el("record-consent").onchange = () => { el("record-copy").disabled = !el("record-consent").checked; };
  el("record-copy").onclick = () => perform(async () => {
    if (!el("record-consent").checked) return;
    await navigator.clipboard.writeText(model.prompt);
    write("record-copy", "Copied");
  });
  el("record-import").onclick = () => perform(async () => {
    draw(await record("import", { raw: el("record-reply").value, edits: model.edits }));
    el("record-share").open = false;
  });
  el("revise-record").onclick = () => perform(async () => {
    const draft = await record("revise", { version: model.version });
    if (!draft) throw new Error("Reopen the saved case before editing.");
    draw(draft);
    el("record-checks").querySelector("select")?.focus();
  });
  el("approve-record").onclick = () => perform(async () => draw(await record("approve", { edits: model.edits })));
  el("stop-record").onclick = () => perform(async () => {
    clearTimeout(timer);
    write("record-state", "Interpreting…");
    draw(await record("stop"));
  });
  el("run-record").onclick = () => perform(async () => {
    const run = (action, options) => request("run", { ...options, action, id, revision, version: model.version, recording: true });
    const history = await run("history");
    panel.hidden = true;
    el("run").hidden = false;
    title.textContent = "Run & results";
    showRuns(model.preview.cases, history, run, () => {
      el("run").hidden = true;
      panel.hidden = false;
      title.textContent = "Approved test";
    });
  });
  el("leave-record").onclick = el("discard-record").onclick = () => perform(async () => {
    clearTimeout(timer);
    await record("discard");
    panel.hidden = true;
    el("record-review").hidden = el("record-live").hidden = true;
    for (const id of ["record-visits", "record-checks", "record-original", "record-prompt", "record-code", "record-case", "record-issues", "record-names", "capture-list", "coverage-summary"]) write(id, "");
    el("record-reply").value = "";
    model = null;
    leave();
  });
  panel.hidden = false;
  report();
  write("record-copy", "Copy instructions");
  el("record-share").open = false;
  el("case-preview").open = !bank;
  el("capture-notes").open = false;
  if (initial.preview) draw(initial);
  else live(initial);
}
