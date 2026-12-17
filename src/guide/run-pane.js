const el = id => document.getElementById(id);
function write(id, value) {
  if (el(id).textContent !== value) el(id).textContent = value;
}
const states = { "not run": "Not run", running: "Running", paused: "Paused", stopping: "Stopping",
  stopped: "Stopped", passed: "Passed", failed: "Failed", manual: "Manual" };

function badge(state) {
  const label = document.createElement("small");
  label.textContent = states[state];
  label.className = `outcome ${state.replace(" ", "-")}`;
  return label;
}

export function showRuns(cases, history, request, leave) {
  const all = cases.flatMap((test, i) => test.automated ? [i] : []);
  const faultAvailable = cases.some(test => test.rows.some(row =>
    ["text", "option"].includes(row.operation?.type) && row.operation.value === "Corrections"));
  const list = el("run-list");
  const picker = el("history");
  const omit = el("omit");
  const checks = [];
  let run;
  let selected;
  let inspected;
  let timer;
  let generation = 0;
  let retries = 0;
  const active = () => run && !run.finished;
  const failures = () => all.filter(i => run?.scenarios[i].state === "failed");

  function error(message = "") {
    write("run-error", message);
    el("run-error").hidden = !message;
  }

  function selection() {
    const same = run && selected.length === run.selected.length && selected.every(i => run.selected.includes(i));
    write("start-run", same ? "Run again" : selected.length === all.length
      ? all.length === 1 ? "Run test" : "Run all" : `Run selected (${selected.length})`);
    el("start-run").disabled = !selected.length;
    el("select-all").hidden = all.length < 2;
    el("select-all").disabled = Boolean(active() || selected.length === all.length);
    checks.forEach((input, i) => {
      input.checked = selected.includes(i);
      input.disabled = Boolean(active() || !cases[i].automated);
    });
  }

  function detail(i, j) {
    const row = cases[i].rows[j];
    const result = run?.scenarios[i].steps[j];
    const state = result?.state ?? (row.kind === "Manual" ? "manual" : "not run");
    const failed = state === "failed";
    const panel = el("step-detail");
    panel.classList.toggle("failure", failed);
    write("step-outcome", `Step ${j + 1} · ${states[state]}`);
    write("expected-label", row.kind === "Action" ? "Action" : row.check ? `Expected · Check ${row.check}` : "Expected");
    write("run-expected", row.message);
    write("actual", result?.actual || (state === "manual" ? "A person needs to check this."
      : state === "stopped" ? "The run stopped before this step finished."
      : run ? "This step didn’t run." : "Ready to run."));
    const simulated = run?.omitCorrections && row.operation?.value === "Corrections";
    const advice = failed ? simulated
      ? "This run deliberately hid Corrections. Leave the practice failure off and rerun the failed scenario."
      : "Compare this page and the test setup with the PBI. A failed step alone doesn’t prove a product defect."
      : state === "manual" ? "Compare the practice page with the original requirement. This is not an automated pass."
      : state === "not run" && run ? "Check the scenario selection and any earlier failed or stopped step." : "";
    el("next-label").hidden = el("advice").hidden = !advice;
    write("advice", advice);
    for (const [k, button] of Array.from(el("run-steps").children).entries()) {
      button.setAttribute("aria-pressed", k === j);
    }
  }

  function inspect(i) {
    inspected = i;
    const scenario = run?.scenarios[i];
    const rows = cases[i].rows;
    write("which-test", cases[i].name);
    const steps = el("run-steps");
    steps.replaceChildren();
    for (const [j, row] of rows.entries()) {
      const button = document.createElement("button");
      button.append(`${j + 1}. ${row.message}`, badge(scenario?.steps[j].state ?? (row.kind === "Manual" ? "manual" : "not run")));
      button.onclick = () => detail(i, j);
      steps.append(button);
    }
    const failed = scenario?.steps.findIndex(step => step.state === "failed" || step.state === "stopped") ?? -1;
    const manual = rows.findIndex(row => row.kind === "Manual");
    const focus = failed >= 0 ? failed : manual >= 0 ? manual : run ? rows.length - 1 : 0;
    detail(i, focus);
    requestAnimationFrame(() => {
      if (inspected === i) steps.scrollTop = Math.max(0, steps.children[focus].offsetTop - steps.clientHeight / 2);
    });
    highlight();
  }

  function highlight() {
    for (const [i, entry] of Array.from(list.children).entries()) {
      const button = entry.querySelector("button");
      button.disabled = Boolean(active());
      const state = run?.scenarios[i].state ?? (cases[i].automated ? "not run" : "manual");
      const current = active() && run.current?.[0] === i;
      button.setAttribute("aria-pressed", active() ? Boolean(current) : inspected === i);
      const description = current ? `Step ${run.current[1] + 1} · ${cases[i].rows[run.current[1]].message}`
        : cases[i].manual ? `${cases[i].manual} manual` : "";
      const status = badge(current && run.state === "paused" ? "paused" : state);
      if (description) status.append(` · ${description}`);
      button.querySelector("small").replaceWith(status);
    }
  }

  function summary() {
    const steps = cases.flatMap((c, i) => c.rows.flatMap((row, j) =>
      row.kind === "Automated" ? [run?.scenarios[i].steps[j].state ?? "not run"] : []));
    const manual = cases.reduce((total, c) => total + c.manual, 0);
    const count = state => steps.filter(s => s === state).length;
    const passed = count("passed");
    const failed = count("failed");
    const total = selected.reduce((sum, i) => sum + cases[i].automated, 0);
    const titles = { running: "Running practice tests", paused: "Paused", stopping: "Stopping…",
      stopped: "Run stopped", failed: `${failures().length} scenario${failures().length === 1 ? "" : "s"} failed`,
      passed: "Selected automated checks passed" };
    write("verdict", run ? titles[run.state] : "Ready to run");
    write("run-summary", active() ? `${passed + failed} of ${total} selected checks completed · ${failed} failed · ${manual} manual`
      : run ? `${passed} passed · ${failed} failed · ${count("not run")} not run${count("stopped") ? ` · ${count("stopped")} stopped` : ""} · ${manual} manual`
      : `${steps.length} automated checks · ${manual} manual`);
    el("simulated").hidden = !run?.omitCorrections;
    el("run-meter").hidden = !active();
    el("run-meter").max = total || 1;
    el("run-meter").value = passed + failed;
  }

  function display(next, page) {
    run = next;
    const live = Boolean(active());
    picker.disabled = live || !history.length;
    el("leave-run").disabled = live;
    el("start-run").hidden = el("inspection").hidden = live;
    el("live").hidden = el("pause-run").hidden = el("stop-run").hidden = !live;
    el("fault-choice").hidden = live || !faultAvailable;
    el("rerun-failed").hidden = live || !failures().length;
    write("selection-note", live ? "The highlighted scenario is running. Pause takes effect between steps."
      : "Tick scenarios to run. Select a name to inspect the steps.");
    summary();
    selection();
    highlight();
    if (live) {
      write("pause-run", run.state === "paused" ? "Resume" : "Pause");
      el("pause-run").disabled = el("stop-run").disabled = run.state === "stopping";
      write("run-url", page?.url ?? "");
      write("run-heading", page?.heading ?? "Opening the Staff portal…");
      write("run-content", page?.summary ?? "");
      const [i, j] = run.current ?? [];
      write("live-step", i === undefined ? "Starting Chromium…" : `${cases[i].name} · Step ${j + 1}: ${cases[i].rows[j].message}`);
    } else {
      error(run?.error);
      const stopped = run?.scenarios.findIndex(s => s.state === "stopped") ?? -1;
      inspect(failures()[0] ?? (stopped >= 0 ? stopped : selected[0]));
    }
  }

  function load(record) {
    selected = [...(record?.selected ?? all)];
    omit.checked = false;
    picker.replaceChildren();
    if (!history.length) picker.add(new Option("No runs yet", ""));
    for (const [i, item] of history.entries()) {
      const time = new Date(item.started).toLocaleString();
      picker.add(new Option(`${i === 0 ? "Latest · " : ""}${time} · ${states[item.state]}`, item.id));
    }
    if (record) picker.value = record.id;
    display(record);
  }

  // Ignore a late poll if the tester pressed Pause or Stop while it was in flight.
  async function send(action, options = {}) {
    clearTimeout(timer);
    const token = ++generation;
    if (action !== "poll") el("run").inert = true;
    try {
      const result = await request(action, { runId: run?.id, ...options });
      if (token !== generation) return;
      retries = 0;
      error();
      if (result.run.finished) {
        history.unshift(result.run);
        load(result.run);
      } else {
        display(result.run, result.page);
        timer = setTimeout(() => send("poll"), 150);
      }
    } catch (reason) {
      error(reason.message);
      if (active()) {
        if (++retries < 4) timer = setTimeout(() => send("poll"), 1000);
        else {
          error("Lost the run status. Stop the run or reopen Run & results to check history.");
          el("leave-run").disabled = false;
        }
      }
    } finally {
      if (token === generation) el("run").inert = false;
    }
  }

  list.replaceChildren();
  for (const [i, test] of cases.entries()) {
    const entry = document.createElement("div");
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("aria-label", `Run ${test.name}`);
    checks.push(input);
    input.onchange = () => {
      selected = all.filter(n => checks[n].checked);
      selection();
    };
    const button = document.createElement("button");
    button.append(test.name, badge("not run"));
    button.onclick = () => inspect(i);
    entry.append(input, button);
    list.append(entry);
  }
  picker.onchange = () => load(history.find(record => record.id === picker.value));
  el("select-all").onclick = () => { selected = [...all]; selection(); };
  el("start-run").onclick = () => send("start", { selected, omitCorrections: omit.checked });
  el("rerun-failed").onclick = () => {
    selected = failures();
    send("start", { selected, omitCorrections: omit.checked });
  };
  el("pause-run").onclick = () => send(run.state === "paused" ? "resume" : "pause");
  el("stop-run").onclick = () => send("stop");
  el("leave-run").onclick = () => {
    clearTimeout(timer);
    generation++;
    leave();
  };
  load(history[0]);
}
