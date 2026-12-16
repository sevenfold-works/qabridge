import { coverage, mergeGroups, newGroup, splitGroup } from "./scenarios.js";

const el = key => document.getElementById(key);
const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;
// Show one consistent check number even when the PBI has its own list numbering.
const checkLabel = text => text.replace(/^(?:\d+[.)]|[-*•])\s+/, "");
const write = (key, value) => { el(key).textContent = value; };
function item(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function showOrganizer({ organization: plan, screens, recording = false }, changed, exit) {
  const { groups, checks, screenIds } = plan;
  const dialog = el("edit-group");
  const selected = () => groups.find(group => group.id === plan.selected);
  const destinations = screenIds.map((id, i) => ({ id, text: screens[i] }));
  write("back", recording ? "← Cancel changes" : "← Back to screens");
  write("use-plan", recording ? "Update proposed test" : "Save checklist");

  function showCoverage() {
    const issues = coverage(plan);
    write("coverage", issues.length ? issues.join(" · ") : `${checks.length === 1 ? "1 check" : `All ${checks.length} checks`} assigned`);
    el("coverage").classList.toggle("problem", Boolean(issues.length));
    el("use-plan").disabled = Boolean(issues.length);
    write("metrics", `${plan.mode === "one" ? "1 test" : count(groups.length, "scenario")} · ${count(screens.length, "screen")}`);
  }

  function draw() {
    const one = plan.mode === "one";
    const group = selected();
    const index = groups.indexOf(group);
    const full = { name: "Full journey", checks: checks.map(c => c.id), screens: screenIds };
    const active = one ? full : group;
    for (const mode of ["one", "many"]) el(mode).setAttribute("aria-pressed", plan.mode === mode);
    for (const key of ["add-group", "rename", "group-tools", "assign", "route", "starting"]) el(key).hidden = one;
    if (recording) {
      el("route").hidden = el("starting").hidden = el("add-group").hidden = true;
    }
    el("route").parentElement.hidden = recording;
    el("shared").hidden = recording;
    el("review-hint").hidden = one || !plan.needsReview;
    write("group-count", one ? "One test" : count(groups.length, "scenario"));
    write("group-hint", one ? "Your separate scenarios are kept if you switch back." : "Choose a scenario to review its checks.");
    el("groups").replaceChildren();
    for (const [i, entry] of (one ? [full] : groups).entries()) {
      const button = document.createElement("button");
      const number = item("span", i + 1);
      number.className = "ordinal";
      const label = item("div", entry.name);
      label.append(item("small", count(entry.checks.length, "check")));
      button.append(number, label);
      button.setAttribute("aria-pressed", active === entry);
      button.onclick = () => {
        if (active === entry) return;
        plan.selected = entry.id;
        update();
        el("groups").children[i].focus({ preventScroll: true });
      };
      el("groups").append(button);
    }
    write("position", one ? "All checks in one test" : `Scenario ${index + 1} of ${groups.length}`);
    write("group-name", active.name);
    el("up").disabled = index === 0;
    el("down").disabled = index === groups.length - 1;
    el("split").disabled = group.checks.length < 2 || groups.length >= 100;
    el("add-group").disabled = groups.length >= 100;
    el("merge").disabled = groups.length < 2;
    el("assigned").replaceChildren();
    const included = new Set(active.checks);
    for (const [i, check] of checks.entries()) {
      if (!included.has(check.id)) continue;
      const row = document.createElement("div");
      const number = item("span", i + 1);
      number.className = "ordinal";
      row.append(number, item("div", checkLabel(check.text)));
      el("assigned").append(row);
    }
    if (!included.size) write("assigned", "Choose Change checks to assign a requirement.");
    el("setup").value = group.setup;
    const path = destinations.filter(screen => active.screens.includes(screen.id));
    write("path", recording ? "Each test starts at the portal and repeats the recorded setup." :
      path.map(s => s.text).join("  →  ") || "Choose Change screens to add a screen.");
    const shared = path.filter(s => groups.some(g => g !== group && g.screens.includes(s.id)));
    write("shared", !one && shared.length ? `${count(shared.length, "screen")} shared with other scenarios.` : "");
    showCoverage();
  }

  function update() {
    changed();
    draw();
  }

  function move(offset) {
    const group = selected();
    const index = groups.indexOf(group);
    groups.splice(index, 1);
    groups.splice(index + offset, 0, group);
    update();
  }

  const operations = {
    "add-group": ["Add scenario", "Choose its checks and starting point after adding it."],
    rename: ["Rename scenario", ""],
    split: ["Split scenario", "Move checks to the new scenario. Keep at least one in each. Both start with the same screens and setup."],
    merge: ["Merge scenarios", "Keep both sets of checks and screens once. The selected scenario’s starting point will replace the other one."],
    assign: ["Change checks", "A check can belong to more than one scenario."],
    route: ["Change screens", "Include setup screens too. Their order follows the screen checklist."],
  };
  function edit(action) {
    const group = selected();
    const [title, help] = operations[action];
    const named = !["assign", "route"].includes(action);
    const field = el("name");
    const target = el("target");
    el("edit-error").hidden = true;
    write("edit-title", title);
    write("edit-help", help);
    write("apply-edit", !named ? "Apply changes" : action === "rename" ? "Save name" : title);
    el("name-field").hidden = !named;
    write("name-label", action === "merge" ? "Combined scenario name" : "Scenario name");
    field.value = action === "rename" ? group.name : "";
    el("target-field").hidden = action !== "merge";
    if (action === "merge") {
      target.replaceChildren();
      for (const [i, other] of groups.entries()) {
        if (other !== group) target.add(new Option(`${i + 1}. ${other.name}`, other.id));
      }
      target.onchange = () => {
        field.value = `${group.name} + ${groups.find(g => g.id === target.value).name}`.slice(0, 100);
      };
      target.onchange();
    }
    const options = el("choices");
    options.replaceChildren();
    const assigned = new Set(groups.flatMap(g => g.checks));
    const choices = action === "route" ? destinations : checks;
    if (!named || action === "split") {
      for (const [i, entry] of choices.entries()) {
        if (action === "split" && !group.checks.includes(entry.id)) continue;
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = entry.id;
        input.checked = action === "route" ? group.screens.includes(entry.id) : action === "assign" && group.checks.includes(entry.id);
        const missing = action === "assign" && !assigned.has(entry.id) ? "Unassigned · " : "";
        label.append(input, `${missing}${i + 1}. ${action === "route" ? entry.text : checkLabel(entry.text)}`);
        options.append(label);
      }
    }
    el("group-form").onsubmit = event => {
      event.preventDefault();
      const name = field.value.trim();
      const keys = Array.from(options.querySelectorAll(":checked"), node => node.value);
      function fail(message) {
        write("edit-error", message);
        el("edit-error").hidden = false;
      }
      if (named && !name) return fail("Enter a scenario name.");
      if (action === "add-group") {
        const created = newGroup(name, screenIds);
        groups.push(created);
        plan.selected = created.id;
      } else if (action === "rename") group.name = name;
      else if (action === "assign") group.checks = keys;
      else if (action === "route") group.screens = keys;
      else if (action === "merge") mergeGroups(plan, group, groups.find(g => g.id === target.value), name);
      else if (!splitGroup(plan, group, name, keys)) return fail("Leave at least one check in each scenario.");
      dialog.close();
      update();
      if (action === "add-group") edit("assign");
    };
    dialog.showModal();
    if (named) field.select();
  }

  for (const key of Object.keys(operations)) el(key).onclick = () => edit(key);
  for (const mode of ["one", "many"]) el(mode).onclick = () => {
    plan.mode = mode;
    update();
  };
  el("cancel-edit").onclick = () => dialog.close();
  el("up").onclick = () => move(-1);
  el("down").onclick = () => move(1);
  el("setup").oninput = () => {
    selected().setup = el("setup").value;
    changed();
    showCoverage();
  };
  el("back").onclick = () => exit(false);
  el("use-plan").onclick = () => exit(true);
  draw();
}
