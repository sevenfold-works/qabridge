const el = id => document.getElementById(id);
const write = (id, text) => { el(id).textContent = text; };
function node(tag, text, style) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (style) element.className = style;
  return element;
}

function displayCases(preview) {
  el("cases").replaceChildren();
  for (const test of preview.cases) {
    const details = document.createElement("details");
    const summary = node("summary", test.name);
    summary.append(node("small", test.issues.length
      ? `${test.issues.length} to resolve` : `${test.automated} automated · ${test.manual} manual`,
    test.issues.length ? "problem" : ""));
    details.append(summary, node("p", test.setup));
    for (const issue of test.issues) details.append(node("p", issue, "problem"));
    const list = document.createElement("ol");
    for (const row of test.rows) {
      const line = document.createElement("li");
      line.append(node("span", row.kind, row.kind.toLowerCase()), node("div", row.message));
      if (row.check) line.append(node("small", `Check ${row.check}`));
      list.append(line);
    }
    details.append(list);
    details.open = Boolean(test.issues.length || (!preview.gaps && !el("cases").childElementCount));
    el("cases").append(details);
  }
}

export function showReview(text, data, request, openRun, leave) {
  const reply = el("reply");
  const tabs = el("formats").querySelectorAll("button");
  const prompt = el("prompt");
  const practice = Boolean(data.prompt?.includes("local practice portal") || data.prompt?.includes("Staff portal"));
  write("review-mode", practice
    ? "Local practice · Nothing is sent to Copilot automatically"
    : "Live site · Nothing is sent to Copilot automatically");
  let result = data;
  let editing = !data.preview;
  let unsaved = false;
  function error(message = "") {
    write("review-error", message);
    el("review-error").hidden = !message;
  }
  function view(id) {
    const { preview, approved, edited, path } = result;
    const sharing = id === "prompt";
    for (const key of ["prompt", "cases", "original", "source"]) el(key).hidden = key !== id;
    for (const tab of tabs) tab.setAttribute("aria-pressed", tab.dataset.view === id);
    el("formats").hidden = !preview;
    el("copy-prompt").hidden = !sharing;
    el("approve").hidden = sharing || !preview || approved || edited;
    el("approve").disabled = Boolean(preview?.gaps || editing);
    el("open-run").hidden = sharing || !approved || editing || !preview?.code;
    el("review-scroll").scrollTop = 0;
    write("review-title", sharing ? "What Copilot would receive" : "Review the test case");
    if (sharing) {
      write("review-count", "Preview only");
      write("review-status", "Nothing has been copied or sent by this preview.");
    } else {
      const automated = preview.cases.reduce((n, c) => n + c.automated, 0);
      const manual = preview.cases.reduce((n, c) => n + c.manual, 0);
      write("review-count", `${automated} automated · ${manual} manual · ${preview.gaps} to resolve`);
      write("review-status", approved ? `Approved · Saved in ${path}.`
        : edited ? `Files in ${path} differ from this preview. Your edits were kept.`
        : preview.gaps ? "Correct the flagged items and review the reply again."
        : "Proposed checks, not test results.");
    }
  }

  function draw() {
    const { preview } = result;
    reply.hidden = !editing;
    el("sample-reply").hidden = !data.sample || !editing || Boolean(reply.value.trim());
    write("preview-reply", editing ? "Review reply" : "Edit reply");
    write("reply-note", editing ? "Only reviewed replies without gaps are saved locally."
      : preview.gaps ? "This draft has gaps. Edit the reply to fix them." : "Reply saved locally. You can reopen it later.");
    if (preview) {
      displayCases(preview);
      write("source", preview.code || (preview.gaps ? "Resolve the flagged items to generate code." : "Manual checks only. No code to run."));
    }
    view(preview ? "cases" : "prompt");
  }
  async function submit(action) {
    error();
    el("review").inert = true;
    try {
      result = await request(action, reply.value);
      unsaved = Boolean(result.preview.gaps);
      editing = false;
      draw();
    } catch (reason) {
      error(reason.message);
    } finally {
      el("review").inert = false;
    }
  }
  prompt.textContent = data.prompt;
  write("original", text);
  reply.value = data.reply ?? "";
  reply.oninput = () => {
    unsaved = Boolean(reply.value.trim());
    el("sample-reply").hidden = !data.sample || unsaved;
    el("approve").disabled = true;
    if (result.preview) {
      result = {};
      draw();
    }
    error();
  };
  for (const tab of tabs) tab.onclick = () => view(tab.dataset.view);
  el("view-prompt").onclick = () => view("prompt");
  el("copy-prompt").onclick = async () => {
    try {
      await navigator.clipboard.writeText(prompt.textContent);
      write("review-status", "Copied. Paste into your approved work Copilot.");
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(prompt);
      write("review-status", "Copy the selected instructions with Ctrl+C or ⌘C.");
    }
  };
  el("sample-reply").onclick = () => {
    reply.value = data.sample;
    submit("preview");
  };
  el("preview-reply").onclick = () => {
    if (editing) return submit("preview");
    editing = true;
    draw();
    reply.focus();
  };
  el("approve").onclick = () => submit("approve");
  el("open-run").onclick = async () => {
    el("review").inert = true;
    try {
      await openRun(result);
    } catch (reason) {
      error(reason.message);
    } finally {
      el("review").inert = false;
    }
  };
  el("leave-review").onclick = () => {
    if (unsaved && !window.confirm("Leave without saving this incomplete reply?")) return;
    leave();
  };
  error();
  draw();
}
